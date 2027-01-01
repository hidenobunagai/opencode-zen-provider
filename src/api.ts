import {
  BASE_RETRY_DELAY_MS,
  BASE_URL,
  MAX_RETRY_AFTER_MS,
  MAX_RETRY_DELAY_MS,
  REQUEST_TIMEOUT_MS,
  SSE_CHUNK_TIMEOUT_MS,
} from "./constants";
import type { ZenRouteKind } from "./model-catalog";
import { debugLog } from "./output-channel";
import type { ZenChatCompletionResponse, ZenChatRequest, ZenStreamResponse } from "./types";

/**
 * Determine whether an HTTP status code is safe to retry.
 * Retries on 429 (rate limit), 502, 503, 504 (server errors).
 * Never retries on 400, 401, 403, 404, 422 (client errors).
 */
function isRetryableHttpError(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

/**
 * Read the Retry-After header as a delay in milliseconds, if present.
 *
 * RFC 9110 section 10.2.3 allows two forms: delta-seconds
 * (`Retry-After: 120`) and an HTTP-date
 * (`Retry-After: Wed, 21 Oct 2015 07:28:00 GMT`). Gateways and CDNs in
 * front of the Zen API may send either form, so both are honored: a date
 * is converted to the delay from now, while a date in the past (or an
 * unparseable value) yields undefined so the caller falls back to
 * exponential backoff instead of retrying immediately.
 */
function getRetryAfterMs(response: Response, nowMs: number = Date.now()): number | undefined {
  const raw = response.headers.get("retry-after");
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    return seconds > 0 ? seconds * 1000 : undefined;
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const delayMs = dateMs - nowMs;
    if (delayMs > 0) {
      return delayMs;
    }
  }
  return undefined;
}

/**
 * Calculate delay with exponential backoff and full jitter.
 * This prevents thundering herd when multiple clients retry simultaneously.
 */
function calculateRetryDelay(attempt: number, retryAfter?: number): number {
  if (retryAfter !== undefined && retryAfter > 0) {
    // Add jitter to server-provided retry-after (±25%)
    // Do not cap server-provided retry-after with MAX_RETRY_DELAY_MS
    const jitter = retryAfter * 0.25 * (Math.random() * 2 - 1);
    return Math.max(Math.round(retryAfter + jitter), 0);
  }

  const exponentialDelay = BASE_RETRY_DELAY_MS * Math.pow(2, attempt);
  const cappedDelay = Math.min(exponentialDelay, MAX_RETRY_DELAY_MS);
  // Full jitter: random delay between 0 and cappedDelay
  return Math.round(Math.random() * cappedDelay);
}

function createAbortError(signal: AbortSignal): Error {
  if (signal.reason instanceof Error) {
    return signal.reason;
  }

  const error = new Error("The operation was aborted");
  error.name = "AbortError";
  return error;
}

function sleepWithAbort(delay: number, signal?: AbortSignal | null): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError(signal));
  }

  return new Promise((resolve, reject) => {
    function onAbort() {
      clearTimeout(timeoutId);
      if (signal) {
        signal.removeEventListener("abort", onAbort);
        reject(createAbortError(signal));
      }
    }

    const timeoutId = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, delay);
    signal?.addEventListener("abort", onAbort, { once: true });

    if (signal?.aborted) {
      onAbort();
    }
  });
}

/**
 * Release the body of a response this retry loop is about to discard.
 *
 * A retryable response (429/502/503/504) is never read by the caller:
 * the loop either retries or, after the last attempt, throws. Leaving
 * its body unconsumed keeps the underlying connection busy — the fetch
 * implementation cannot reuse it for the next attempt and the socket
 * stays held until the body is garbage-collected or times out.
 * Cancelling the body frees the connection immediately, the same
 * reason streamChatCompletion cancels its reader on an early exit.
 * The one response that is NOT discarded here is the Retry-After
 * overflow case, which is returned to the caller to read.
 */
async function discardResponseBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // A failed cancel must not mask the retry: the connection is
    // abandoned either way and the next attempt still proceeds.
  }
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  retries = 3,
): Promise<Response> {
  let lastError: Error | undefined;
  for (let i = 0; i < retries; i++) {
    try {
      const response = await fetch(url, init);
      if (response.ok || !isRetryableHttpError(response.status)) {
        return response;
      }

      const retryAfter = getRetryAfterMs(response);
      if (retryAfter !== undefined && retryAfter > MAX_RETRY_AFTER_MS) {
        return response;
      }

      await discardResponseBody(response);
      lastError = new Error(`HTTP ${response.status} ${response.statusText}`);
      if (i < retries - 1) {
        const delay = calculateRetryDelay(i, retryAfter);
        debugLog(
          "fetchWithRetry",
          `Attempt ${i + 1} failed with ${response.status}, retrying after ${delay}ms`,
        );
        await sleepWithAbort(delay, init.signal);
      }
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (lastError.name === "AbortError") {
        throw lastError;
      }
      if (init.signal?.aborted) {
        throw createAbortError(init.signal);
      }
      if (i < retries - 1) {
        const delay = calculateRetryDelay(i);
        debugLog(
          "fetchWithRetry",
          `Attempt ${i + 1} failed with network error, retrying after ${delay}ms`,
        );
        await sleepWithAbort(delay, init.signal);
      }
    }
  }
  throw lastError ?? new Error("Network request failed after retries");
}

function buildChatCompletionHeaders(apiKey: string, userAgent?: string): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
    ...(userAgent ? { "User-Agent": userAgent } : {}),
  };
}

/**
 * Resolve the API endpoint URL from route kind and model ID.
 */
export function resolveApiEndpoint(routeKind: ZenRouteKind | undefined, modelId?: string): string {
  switch (routeKind) {
    case "responses":
      return `${BASE_URL}/responses`;
    case "messages":
      return `${BASE_URL}/messages`;
    case "model_specific":
      return `${BASE_URL}/models/${modelId ?? ""}`;
    default:
      return `${BASE_URL}/chat/completions`;
  }
}

/**
 * Fetch with retries under a REQUEST_TIMEOUT_MS deadline for receiving
 * the response headers.
 *
 * fetchWithRetry on its own has no deadline: a gateway that accepts the
 * connection and then never responds (or trickles so slowly that no
 * single retry attempt fails) leaves the caller waiting until manual
 * cancellation. This wrapper combines the caller's signal with a
 * timeout controller, exactly as createChatCompletionResponse always
 * did for the chat-completions routes, and clears the timer as soon as
 * fetchWithRetry returns — which is when the headers arrive. Body reads
 * after that point carry their own guards (readResponseBodyWithTimeout
 * for non-streaming reads, the per-chunk inactivity timeout for
 * streams), so the timer must not stay armed while a stream is read.
 * Exported for the Anthropic /messages path in streaming/anthropic.ts,
 * which previously called fetchWithRetry directly with no deadline.
 */
export async function fetchWithRequestTimeout(
  url: string,
  init: RequestInit,
  retries = 3,
): Promise<Response> {
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(), REQUEST_TIMEOUT_MS);
  const combinedSignal = init.signal
    ? AbortSignal.any([init.signal, timeoutController.signal])
    : timeoutController.signal;

  try {
    return await fetchWithRetry(url, { ...init, signal: combinedSignal }, retries);
  } finally {
    clearTimeout(timeoutId);
  }
}

async function createChatCompletionResponse(
  apiKey: string,
  requestBody: ZenChatRequest,
  endpoint: string,
  signal?: AbortSignal,
  userAgent?: string,
): Promise<Response> {
  return fetchWithRequestTimeout(
    endpoint,
    {
      method: "POST",
      headers: buildChatCompletionHeaders(apiKey, userAgent),
      body: JSON.stringify(requestBody),
      signal,
    },
    5,
  );
}

/**
 * Read a non-streaming response body with a timeout.
 *
 * createChatCompletionResponse clears its REQUEST_TIMEOUT_MS timer as
 * soon as fetchWithRetry returns, which is when the response headers
 * arrive — so the body reads below (response.json() for a completion,
 * response.text() for an error) previously ran with no timeout at all.
 * A gateway that sends headers and then stalls the body hung the
 * non-streaming path forever; the vision image-analysis fallback
 * (ZenMcpClient.analyzeImage) uses that path, so it could hang
 * indefinitely too. The streaming paths already guard every read with
 * an inactivity timeout (0.1.89 / 0.1.95); this is the same guard for
 * the remaining unguarded reads. On timeout the body is cancelled so
 * the underlying connection is released instead of being left with a
 * read nobody will ever finish, swallowing cancel failures so they
 * cannot mask the timeout error.
 */
export async function readResponseBodyWithTimeout<T>(
  response: Response,
  read: () => Promise<T>,
): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read(),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error(`Response body timed out after ${REQUEST_TIMEOUT_MS / 1000}s`)),
          REQUEST_TIMEOUT_MS,
        );
      }),
    ]);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Response body timed out")) {
      try {
        await response.body?.cancel();
      } catch {
        // A failed cancel must not mask the timeout error.
      }
    }
    throw error;
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}

async function throwChatCompletionError(response: Response): Promise<never> {
  const rawBody = await readResponseBodyWithTimeout(response, () => response.text());
  let detail = "";

  // Parse response body for structured error info
  try {
    const body = JSON.parse(rawBody) as {
      error?: { message?: string; code?: string; type?: string };
    };
    if (body.error?.message) {
      detail = body.error.message;
    }
  } catch {
    // Non-JSON body — use first 500 chars of raw text
    if (rawBody.trim().length > 0) {
      detail = rawBody.trim().slice(0, 500);
    }
  }

  if (response.status === 401 || response.status === 403) {
    const guide =
      'Run "OpenCode Zen: Manage OpenCode Zen API Key" from the Command Palette to update your API key.';
    throw new Error(
      `OpenCode Zen API authentication failed (${response.status}). Your API key may be invalid or expired.\n${guide}\n${detail}`,
    );
  }

  if (response.status === 429) {
    const retryAfter = response.headers.get("retry-after");
    const retryInfo = retryAfter ? `Retry after ${retryAfter}. ` : "";
    throw new Error(
      `OpenCode Zen rate limit reached (429). ${retryInfo}The request will be retried automatically.\n${detail}`,
    );
  }

  if (response.status === 400) {
    if (
      detail.toLowerCase().includes("token") &&
      (detail.toLowerCase().includes("limit") || detail.toLowerCase().includes("exceed"))
    ) {
      throw new Error(
        `OpenCode Zen token limit exceeded. Try reducing conversation history, splitting the request, or switching to a model with a larger context window.\n${detail}`,
      );
    }
    throw new Error(
      `OpenCode Zen API error (400): The request was invalid.\n${detail || rawBody.trim().slice(0, 500)}`,
    );
  }

  if (response.status >= 500 && response.status < 600) {
    throw new Error(
      `OpenCode Zen server error (${response.status}). The service may be experiencing issues.\n${detail}`,
    );
  }

  throw new Error(
    `OpenCode Zen API error (${response.status} ${response.statusText})\n${detail || rawBody.trim().slice(0, 500)}`,
  );
}

export async function requestChatCompletion(
  apiKey: string,
  requestBody: ZenChatRequest,
  endpoint: string,
  signal?: AbortSignal,
  userAgent?: string,
): Promise<ZenChatCompletionResponse> {
  const response = await createChatCompletionResponse(
    apiKey,
    requestBody,
    endpoint,
    signal,
    userAgent,
  );
  if (!response.ok) {
    await throwChatCompletionError(response);
  }
  return (await readResponseBodyWithTimeout(response, () =>
    response.json(),
  )) as ZenChatCompletionResponse;
}

/**
 * Parse one SSE line into a stream chunk, or return undefined when the
 * line carries no chunk.
 *
 * The SSE spec (and the Anthropic streaming path in this extension,
 * which already parses this way) makes the space after `data:` optional:
 * a field is `data:` followed by an optional single space. Gateways and
 * CDNs in front of the Zen API may emit either form, so requiring
 * `"data: "` — the previous behavior — silently dropped every chunk a
 * no-space gateway sent and the response appeared empty. Non-data lines
 * (event names, comments, blank separators) and the `[DONE]` sentinel
 * also return undefined; only a data payload that fails JSON parsing is
 * reported through `onMalformed`.
 */
function parseSseLine(
  line: string,
  onMalformed: (data: string) => void,
): ZenStreamResponse | undefined {
  const trimmed = line.trim();
  if (!trimmed.startsWith("data:")) return undefined;
  const data = trimmed.slice("data:".length).trim();
  if (!data || data === "[DONE]") return undefined;
  try {
    return JSON.parse(data) as ZenStreamResponse;
  } catch {
    onMalformed(data);
    return undefined;
  }
}

export async function* streamChatCompletion(
  apiKey: string,
  requestBody: ZenChatRequest,
  endpoint: string,
  signal?: AbortSignal,
  userAgent?: string,
): AsyncGenerator<ZenStreamResponse, void, unknown> {
  const response = await createChatCompletionResponse(
    apiKey,
    requestBody,
    endpoint,
    signal,
    userAgent,
  );

  if (!response.ok) {
    await throwChatCompletionError(response);
  }

  if (!response.body) {
    throw new Error("No response body from OpenCode Zen API");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let malformedSseCount = 0;
  const MALFORMED_SSE_WARN_THRESHOLD = 10;

  try {
    while (true) {
      // Race reader.read() against a timeout to prevent indefinite hang.
      // The timer is cleared as soon as the read settles to avoid leaks.
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      try {
        const readResult = await Promise.race([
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
        if (readResult.done) break;
        const { value } = readResult;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const parsed = parseSseLine(line, (data) => {
            malformedSseCount++;
            debugLog("streamChatCompletion", `Malformed SSE line: ${data.slice(0, 200)}`);
          });
          if (parsed) yield parsed;
        }
      } finally {
        if (timeoutId !== undefined) clearTimeout(timeoutId);
      }
    }

    // Flush decoder internal state and process any remaining lines
    // through the same parser, so a final chunk without a trailing
    // newline is handled exactly like the chunks before it.
    const remaining = decoder.decode();
    buffer += remaining;
    const finalLines = buffer.split("\n");
    for (const line of finalLines) {
      const parsed = parseSseLine(line, (data) => {
        malformedSseCount++;
        debugLog("streamChatCompletion", `Malformed SSE line: ${data.slice(0, 200)}`);
      });
      if (parsed) yield parsed;
    }

    if (malformedSseCount >= MALFORMED_SSE_WARN_THRESHOLD) {
      debugLog(
        "streamChatCompletion",
        `Received ${malformedSseCount} malformed SSE lines (threshold: ${MALFORMED_SSE_WARN_THRESHOLD})`,
      );
    }
  } finally {
    // Cancel the reader before releasing the lock: on an early exit
    // (consumer break, cancellation, or the inactivity timeout above)
    // releasing the lock alone leaves the underlying fetch stream open
    // and the gateway keeps sending a response nobody is reading.
    // Cancelling an already-finished stream is a no-op.
    try {
      await reader.cancel();
    } catch {
      // A failed cancel must not mask the stream's own outcome.
    }
    reader.releaseLock();
  }
}
