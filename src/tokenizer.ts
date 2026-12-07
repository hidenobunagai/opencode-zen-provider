import * as vscode from "vscode";
import { IMAGE_TOKEN_ESTIMATE } from "./constants";
import {
  extractImageData,
  getDataPartTextValue,
  getTextPartValue,
  getToolCallInfo,
  getToolResultEntries,
  type LegacyPart,
} from "./message-parts";

/**
 * CJK and full-width characters.  Modern tokenizers typically encode these at
 * roughly one token per character (or more), so they must not be estimated at
 * the Latin-text rate of ~2 chars per token — doing so undercounts
 * Japanese/Chinese/Korean input by about half and can let over-limit requests
 * slip through to the API.
 */
const CJK_CHAR_PATTERN =
  /[\u1100-\u11FF\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFF00-\uFF60\uFFE0-\uFFE6]/;

/**
 * Estimate tokens for a piece of text.
 * - CJK / full-width characters count as ~1 token each.
 * - All other characters count as ~1/2 token each (the historical behavior of
 *   this estimator for Latin-heavy text).
 */
export function estimateTokens(text: string, modelId?: string): number {
  void modelId;
  if (!text) return 0;
  let cjkCount = 0;
  let otherCount = 0;
  for (const ch of text) {
    if (CJK_CHAR_PATTERN.test(ch)) {
      cjkCount += 1;
    } else {
      otherCount += 1;
    }
  }
  return cjkCount + Math.ceil(otherCount / 2);
}

/**
 * Serialize tool-call arguments for token estimation. Unserializable
 * (e.g. circular) inputs fall back to String() so estimation never throws.
 */
function stringifyToolArguments(args: Record<string, unknown> | undefined): string {
  if (args === undefined) return "";
  try {
    return JSON.stringify(args) ?? "";
  } catch {
    return String(args);
  }
}

export function estimateMessagesTokens(
  messages: readonly { content: (vscode.LanguageModelInputPart | LegacyPart)[] }[],
  modelId?: string,
): number {
  let total = 0;
  void modelId;

  for (const message of messages) {
    // Tool results are resolved from the whole parts array by the helper,
    // so resolve them once per message instead of once per part.
    const toolResultEntries = getToolResultEntries(
      message.content as Array<vscode.LanguageModelInputPart | LegacyPart>,
    );
    const countedToolResultIds = new Set<string>();

    for (const part of message.content) {
      const textValue = getTextPartValue(part) ?? getDataPartTextValue(part);
      if (textValue !== undefined) {
        total += estimateTokens(textValue);
        continue;
      }

      // Image parts carry no text value either, but convertMessages
      // forwards them to the API as image_url parts and vision models
      // consume a substantial number of tokens per image. Count each
      // image at the flat estimate instead of zero, for the same reason
      // tool calls and results are counted below.
      if (extractImageData(part)) {
        total += IMAGE_TOKEN_ESTIMATE;
        continue;
      }

      // Tool calls and tool results carry no plain text value, so without
      // the branches below they counted as zero tokens. Tool-heavy
      // conversations (large file reads, command output) therefore slipped
      // past the provider's context-window check and only failed at the API.
      const toolCall = getToolCallInfo(part);
      if (toolCall) {
        total += estimateTokens(toolCall.name ?? "");
        total += estimateTokens(stringifyToolArguments(toolCall.args));
        continue;
      }

      const callId = (part as LegacyPart).callId;
      if (typeof callId === "string" && !countedToolResultIds.has(callId)) {
        const entry = toolResultEntries.find((e) => e.callId === callId);
        if (entry) {
          countedToolResultIds.add(callId);
          total += estimateTokens(entry.content);
        }
      }
    }
  }

  return total;
}
