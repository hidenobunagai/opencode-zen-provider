// streaming/anthropic.ts — Anthropic-format SSE streaming for /messages endpoint
import * as vscode from "vscode";
import { convertMessagesToAnthropic, convertToolsToAnthropic } from "../anthropic-conversion";
import { fetchWithRequestTimeout, readResponseBodyWithTimeout, resolveApiEndpoint } from "../api";
import {
  MAX_STREAM_RETRIES,
  REASONING_CONTENT_WORKAROUND_MODELS,
  SSE_CHUNK_TIMEOUT_MS,
} from "../constants";
import { buildProviderIdentityGuidance, sanitizeSystemPromptForModel } from "../guidance";
import type { ZenModelInfo } from "../model-catalog";
import { convertTools } from "../openai-conversion";
import { debugLog } from "../output-channel";
import { parseTextEmbeddedToolCalls, type ParsedTextToolCall } from "../tool-parser";
import {
  buildInvalidToolCallFallback,
  buildToolCallCanonicalKeyCached,
  extractChatRequestContext,
  getCompletedToolCallKeys,
  getMissingRequiredToolArguments,
  getToolSchemaMap,
  hasRequiredToolArguments,
  isToolCallInput,
  repairToolArguments,
} from "../tool-repair";
import type { AnthropicMessage, AnthropicSSEEvent, Json } from "../types";

export interface AnthropicRequestParams {
  modelId: string;
  messages: readonly vscode.LanguageModelChatMessage[];
  options: vscode.ProvideLanguageModelChatResponseOptions;
  requestOptions: vscode.ProvideLanguageModelChatResponseOptions;
  apiKey: string;
  requestedMaxTokens: number;
  temperatureVal: number;
  reasoningEffort?: string;
  progress: vscode.Progress<vscode.LanguageModelResponsePart>;
  token: vscode.CancellationToken;
  abortController: AbortController;
  fallbackModels: readonly ZenModelInfo[];
  userAgent: string;
}

interface SkippedToolCall {
  name: string;
  required: string[];
  missing: string[];
}

function calculateThinkingBudget(reasoningEffort: string, maxTokens: number): number | undefined {
  const ratios: Record<string, number> = {
    low: 0.2,
    medium: 0.4,
    high: 0.6,
    xhigh: 0.8,
  };
  const ratio = ratios[reasoningEffort];
  if (ratio === undefined) return undefined;
  const budget = Math.round(maxTokens * ratio);
  return Math.max(1024, Math.min(budget, maxTokens - 1024));
}

export async function handleAnthropicRequest(params: AnthropicRequestParams): Promise<void> {
  const {
    modelId,
    messages,
    options,
    requestOptions,
    apiKey,
    requestedMaxTokens,
    temperatureVal,
    reasoningEffort,
    progress,
    token,
    abortController,
    fallbackModels,
    userAgent,
  } = params;

  const isDeepSeek = modelId.startsWith("deepseek-");
  let toolConfig: { tools?: unknown[]; tool_choice?: unknown };
  if (isDeepSeek) {
    const openAiConfig = convertTools(requestOptions);
    toolConfig = {
      tools: openAiConfig.tools,
      tool_choice: openAiConfig.tool_choice,
    };
  } else {
    const anthropicConfig = convertToolsToAnthropic(requestOptions);
    toolConfig = {
      tools: anthropicConfig.tools,
      tool_choice: anthropicConfig.tool_choice,
    };
  }

  const { messages: apiMessages, system } = convertMessagesToAnthropic(messages, {
    maxToolResultChars: 20000,
    reasoningContentPlaceholderForToolUse: isDeepSeek ? " " : undefined,
  });
  const effectiveSystem = [
    sanitizeSystemPromptForModel(system, modelId),
    buildProviderIdentityGuidance(modelId, fallbackModels),
  ]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .join("\n\n");

  if (apiMessages.length === 0) {
    throw new Error("No messages to send to Anthropic API");
  }

  const isReasoningModel = REASONING_CONTENT_WORKAROUND_MODELS.has(modelId);
  const thinkingBudget = reasoningEffort
    ? calculateThinkingBudget(reasoningEffort, requestedMaxTokens)
    : undefined;
  const requestBody: {
    model: string;
    messages: AnthropicMessage[];
    system?: string | Array<{ type: "text"; text: string }>;
    max_tokens?: number;
    stream: boolean;
    temperature?: number;
    thinking?: { type: "enabled"; budget_tokens: number };
    tools?: unknown[];
    tool_choice?: unknown;
  } = {
    model: modelId,
    messages: apiMessages,
    stream: true,
  };
  // Reasoning/thinking models must NOT receive max_tokens — they consume
  // the entire budget on internal reasoning, leaving zero visible output.
  if (!isReasoningModel) {
    requestBody.max_tokens = Math.max(1, requestedMaxTokens);
  }

  if (thinkingBudget) {
    // Extended thinking mode: Anthropic forces temperature to 1 internally,
    // and budget_tokens must be less than max_tokens.
    requestBody.thinking = { type: "enabled", budget_tokens: thinkingBudget };
  } else if (typeof temperatureVal === "number" && temperatureVal > 0) {
    requestBody.temperature = temperatureVal;
  }

  if (effectiveSystem) requestBody.system = effectiveSystem;
  if (toolConfig.tools && toolConfig.tools.length > 0) {
    requestBody.tools = toolConfig.tools;
    if (toolConfig.tool_choice && toolConfig.tool_choice !== "auto") {
      requestBody.tool_choice = toolConfig.tool_choice;
    }
  }

  debugLog("Outgoing request messages", {
    system: requestBody.system,
    messages: requestBody.messages,
    tools: requestBody.tools,
    tool_choice: requestBody.tool_choice,
  });

  const endpoint = resolveApiEndpoint("messages");

  const toolSchemas = getToolSchemaMap(options);
  const requestContext = extractChatRequestContext(messages);

  /** Snapshot of emitted tool call keys to prevent re-emitting on retry */
  let snapshotEmittedKeys = getCompletedToolCallKeys(messages, requestContext, toolSchemas);

  // Reasoning/thinking models self-regulate output budget via the API.
  // Retrying is pointless: we can't increase max_tokens (we omit it),
  // and the model will repeat the same self-regulated stop.
  const maxRetries = isReasoningModel ? 1 : MAX_STREAM_RETRIES;

  // Every iteration returns or throws, so there is deliberately no
  // "all retries failed" statement after the loop: the last attempt rethrows
  // its own error, and each earlier attempt either continues or returns.
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    if (token.isCancellationRequested) throw new vscode.CancellationError();

    if (attempt > 0) {
      debugLog("handleAnthropicRequest", `Retry attempt ${attempt + 1}/${maxRetries}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    // Go through fetchWithRequestTimeout, not fetchWithRetry directly:
    // this path previously had no deadline before the stream started, so
    // a gateway that accepted the connection and never sent headers left
    // Copilot Chat hanging until manual cancellation — the chat
    // completions routes have always armed REQUEST_TIMEOUT_MS here.
    // The timer clears when the headers arrive; the per-chunk
    // inactivity timeout in processAnthropicStreamingResponse guards
    // the stream from that point on.
    const response = await fetchWithRequestTimeout(
      endpoint,
      {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "Content-Type": "application/json",
          "User-Agent": userAgent,
        },
        signal: abortController.signal,
        body: JSON.stringify(requestBody),
      },
      5,
    );

    if (!response.ok) {
      // The error body read gets the same timeout guard as the
      // non-streaming path (0.1.98): a gateway that sends error headers
      // and then stalls the body must not hang this read either.
      const errorText = await readResponseBodyWithTimeout(response, () => response.text());
      throw new Error(
        `OpenCode Zen Anthropic API error: ${response.status} ${response.statusText}\n${errorText}`,
      );
    }

    if (!response.body) {
      throw new Error("No response body from Anthropic API");
    }

    try {
      const result = await processAnthropicStreamingResponse(
        response.body,
        progress,
        token,
        messages,
        options,
        snapshotEmittedKeys,
      );

      if (result.needsRetry && attempt + 1 < maxRetries) {
        snapshotEmittedKeys = result.emittedKeys;
        continue;
      }

      if (result.didStop) {
        const fallbackText = buildInvalidToolCallFallback(result.skippedToolCalls);
        if (fallbackText) {
          progress.report(new vscode.LanguageModelTextPart(fallbackText));
        }
      }

      return; // Success
    } catch (err) {
      if (token.isCancellationRequested || (err instanceof Error && err.name === "AbortError")) {
        throw new vscode.CancellationError();
      }
      if (attempt + 1 < maxRetries) {
        debugLog(
          "handleAnthropicRequest",
          `Stream error (attempt ${attempt + 1}/${maxRetries}), retrying: ${err}`,
        );
        continue;
      }
      throw err;
    }
  }
}

interface StreamingResult {
  needsRetry: boolean;
  didStop: boolean;
  emittedKeys: Set<string>;
  skippedToolCalls: SkippedToolCall[];
}

async function processAnthropicStreamingResponse(
  body: ReadableStream<Uint8Array>,
  progress: vscode.Progress<vscode.LanguageModelResponsePart>,
  token: vscode.CancellationToken,
  messages: readonly vscode.LanguageModelChatMessage[],
  options: vscode.ProvideLanguageModelChatResponseOptions,
  snapshotEmittedKeys: Set<string>,
): Promise<StreamingResult> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const activeToolCalls = new Map<number, { id: string; name: string; inputJson: string }>();
  const activeOpenAiToolCalls = new Map<number, { id: string; name: string; inputJson: string }>();
  const toolSchemas = getToolSchemaMap(options);
  const requestContext = extractChatRequestContext(messages);
  const skippedToolCalls: SkippedToolCall[] = [];
  const emittedTextToolCallKeys = new Set(snapshotEmittedKeys);
  let pendingTextEmbeddedContent = "";
  let pendingText = "";
  let sawToolCall = false;
  let emittedToolCall = false;
  let reasoningContent = "";

  const flushPendingText = (): void => {
    if (!pendingText) return;
    progress.report(new vscode.LanguageModelTextPart(pendingText));
    pendingText = "";
  };

  const emitEmbeddedToolCall = (toolCall: ParsedTextToolCall, toolId?: string): void => {
    sawToolCall = true;
    const schema = toolSchemas.get(toolCall.name);
    const repairedArgs = repairToolArguments(
      toolCall.name,
      toolCall.args,
      requestContext,
      schema,
      pendingText,
    );
    const canonicalKey = buildToolCallCanonicalKeyCached(toolCall.name, repairedArgs);
    if (emittedTextToolCallKeys.has(canonicalKey)) return;

    if (hasRequiredToolArguments(repairedArgs, schema) && isToolCallInput(repairedArgs)) {
      flushPendingText();
      progress.report(
        new vscode.LanguageModelToolCallPart(
          toolId ?? `text_tool_${Math.random().toString(36).slice(2, 10)}`,
          toolCall.name,
          repairedArgs,
        ),
      );
      emittedToolCall = true;
      emittedTextToolCallKeys.add(canonicalKey);
      return;
    }

    skippedToolCalls.push({
      name: toolCall.name,
      required: schema?.required ?? [],
      missing: getMissingRequiredToolArguments(repairedArgs, schema),
    });
    debugLog("Skipped invalid Anthropic embedded tool call", toolCall);
  };

  const handleTextDelta = (text: string): void => {
    const { segments, incompleteText } = parseTextEmbeddedToolCalls(
      pendingTextEmbeddedContent + text,
    );
    pendingTextEmbeddedContent = incompleteText;

    for (const segment of segments) {
      if (segment.type === "text") {
        pendingText += segment.text;
        continue;
      }
      emitEmbeddedToolCall(segment.toolCall);
    }
  };

  try {
    while (!token.isCancellationRequested) {
      // Race reader.read() against a timeout to prevent indefinite hang,
      // mirroring streamChatCompletion in api.ts: the Anthropic path had
      // no inactivity guard, so a gateway that stopped sending mid-stream
      // left Copilot Chat spinning until the user cancelled manually.
      // The timer is cleared as soon as the read settles to avoid leaks.
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      let readResult: Awaited<ReturnType<typeof reader.read>>;
      try {
        readResult = await Promise.race([
          reader.read(),
          new Promise<never>((_, reject) => {
            timeoutId = setTimeout(
              () =>
                reject(
                  new Error(
                    `SSE stream timed out after ${SSE_CHUNK_TIMEOUT_MS / 1000}s of inactivity`,
                  ),
                ),
              SSE_CHUNK_TIMEOUT_MS,
            );
          }),
        ]);
      } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
      }
      const { done, value } = readResult;
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed === "{}" || trimmed.startsWith("event:")) continue;

        const jsonStr = trimmed.startsWith("data:") ? trimmed.slice(5).trim() : trimmed;
        if (!jsonStr || jsonStr === "{}" || jsonStr === "[DONE]") continue;
        if (!jsonStr.startsWith("{")) continue;

        let event: AnthropicSSEEvent;
        try {
          event = JSON.parse(jsonStr) as AnthropicSSEEvent;
        } catch {
          debugLog(
            "processAnthropicStreamingResponse",
            `Failed to parse event JSON: ${jsonStr.slice(0, 200)}`,
          );
          continue;
        }

        switch (event.type) {
          case "message_start":
            break;

          case "content_block_start": {
            const cb = (event as { content_block?: { type?: string; id?: string; name?: string } })
              .content_block;
            if (cb?.type === "tool_use") {
              sawToolCall = true;
              const idx = (event as { index: number }).index;
              const toolId = cb.id ?? `tu_${Math.random().toString(36).slice(2, 10)}`;
              const toolName = cb.name ?? "unknown_tool";
              activeToolCalls.set(idx, { id: toolId, name: toolName, inputJson: "" });
            }
            break;
          }

          case "content_block_delta": {
            const deltaEvt = event as {
              index: number;
              delta?: { type?: string; text?: string; partial_json?: string; thinking?: string };
            };
            if (deltaEvt.delta?.type === "text_delta") {
              const text = deltaEvt.delta.text ?? "";
              if (text) {
                handleTextDelta(text);
              }
            } else if (deltaEvt.delta?.type === "input_json_delta") {
              const partialJson = deltaEvt.delta.partial_json ?? "";
              const tc = activeToolCalls.get(deltaEvt.index);
              if (tc) tc.inputJson += partialJson;
            } else if (deltaEvt.delta?.type === "thinking_delta") {
              const thinking = deltaEvt.delta.thinking ?? "";
              if (thinking) {
                reasoningContent += thinking;
              }
            }
            break;
          }

          case "content_block_stop": {
            const idx = (event as { index: number }).index;
            const tc = activeToolCalls.get(idx);
            if (tc) {
              let input: Record<string, Json> | unknown = {};
              if (tc.inputJson.trim()) {
                try {
                  input = JSON.parse(tc.inputJson) as Record<string, Json>;
                } catch {
                  debugLog(
                    "processAnthropicStreamingResponse",
                    "Failed to parse tool call input JSON at block_stop",
                  );
                }
              }
              emitEmbeddedToolCall({ name: tc.name, args: input }, tc.id);
              activeToolCalls.delete(idx);
            }
            break;
          }

          case "message_delta":
          case "message_stop":
            break;

          default: {
            const openAiEvt = event as unknown as {
              object?: string;
              choices?: Array<{
                delta?: {
                  role?: string;
                  content?: string | null;
                  tool_calls?: Array<{
                    id?: string;
                    function?: { name?: string; arguments?: string };
                    index?: number;
                  }> | null;
                };
                finish_reason?: string | null;
              }>;
            };
            if (openAiEvt.object === "chat.completion.chunk" && openAiEvt.choices) {
              for (const choice of openAiEvt.choices) {
                const delta = choice.delta;
                if (delta?.content) {
                  handleTextDelta(delta.content);
                }
                if (delta?.tool_calls) {
                  sawToolCall = true;
                  for (const tc of delta.tool_calls) {
                    const idx = tc.index ?? 0;
                    const existing = activeOpenAiToolCalls.get(idx);
                    if (tc.id && tc.function?.name) {
                      activeOpenAiToolCalls.set(idx, {
                        id: tc.id,
                        name: tc.function.name,
                        inputJson: tc.function.arguments ?? "",
                      });
                    } else if (existing && tc.function?.arguments) {
                      existing.inputJson += tc.function.arguments;
                    }
                  }
                }
                if (choice.finish_reason === "tool_calls") {
                  for (const [, tc] of activeOpenAiToolCalls) {
                    let input: Record<string, Json> | unknown = {};
                    if (tc.inputJson.trim()) {
                      try {
                        input = JSON.parse(tc.inputJson) as Record<string, Json>;
                      } catch {
                        debugLog(
                          "processAnthropicStreamingResponse",
                          "Failed to parse DeepSeek tool call input",
                        );
                      }
                    }
                    emitEmbeddedToolCall({ name: tc.name, args: input }, tc.id);
                  }
                  activeOpenAiToolCalls.clear();
                }
              }
            }
            break;
          }
        }
      }
    }

    if (pendingTextEmbeddedContent) {
      pendingText += pendingTextEmbeddedContent;
    }

    if (pendingText && (!sawToolCall || emittedToolCall || pendingText.trim().length > 0)) {
      flushPendingText();
    }

    if (reasoningContent) {
      debugLog("processAnthropicStreamingResponse", {
        reasoning_length: reasoningContent.length,
        reasoning_preview: reasoningContent.slice(0, 200),
      });
    }

    const didStop = sawToolCall && !emittedToolCall;
    const needsRetry = didStop && activeToolCalls.size > 0;

    return {
      needsRetry,
      didStop,
      emittedKeys: emittedTextToolCallKeys,
      skippedToolCalls: didStop ? skippedToolCalls : [],
    };
  } catch (err) {
    if (token.isCancellationRequested || (err instanceof Error && err.name === "AbortError")) {
      throw new vscode.CancellationError();
    }
    throw err;
  } finally {
    // Cancel the reader before releasing the lock, mirroring
    // streamChatCompletion: on an early exit (cancellation or the
    // inactivity timeout above) releasing the lock alone leaves the
    // underlying fetch stream open and the gateway keeps sending a
    // response nobody is reading. Cancelling an already-finished
    // stream is a no-op.
    try {
      await reader.cancel();
    } catch {
      // A failed cancel must not mask the stream's own outcome.
    }
    reader.releaseLock();
  }
}
