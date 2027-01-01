# Change Log

## [0.1.100] - 2027-01-02

### Fixed

- **A stalled Anthropic /messages request no longer hangs before the stream starts, and neither does a stalled error body.** `handleAnthropicRequest` called `fetchWithRetry` directly with only the caller's cancellation signal, so a gateway that accepted the connection and never sent response headers left Copilot Chat spinning until manual cancellation — the chat-completions routes have always armed the 60-second `REQUEST_TIMEOUT_MS` deadline for this phase. That deadline now lives in a shared `fetchWithRequestTimeout` helper in `api.ts` (extracted from `createChatCompletionResponse`, which uses it unchanged), and the Anthropic path goes through it; the timer clears when the headers arrive, after which the existing per-chunk SSE inactivity timeout guards the stream. The error path also read `response.text()` with no timeout — the same gap 0.1.98 closed for the non-streaming routes — and now goes through the exported `readResponseBodyWithTimeout`, which cancels the body on timeout.

## [0.1.99] - 2027-01-01

### Added

- **`crux-alpha-free` joins the catalog because Zen now serves it.** Three consecutive reads of `GET /zen/v1/models` on 2027-01-01 list it (144 ids), while Pi's `pi-ai@1.12.0` `opencode` catalog does not know it, so its metadata comes from models.dev's `opencode` provider: Crux-Alpha Free (an OpenCode stealth reasoning model, free for a limited time) takes text and images on the chat-completions route with a 1,048,576-token context, 131,072 max output and tool calling. The catalog entry, its row in `docs/models.md`, the README free-tier list and the catalog count (now 93 models) are updated.
- **Its thinking ladder is recorded in `docs/effort-decisions.json`.** `crux-alpha-free` gets `low`, `medium`, `high`, `xhigh`, `max`: the gateway publishes `none`/`low`/`medium`/`high`/`xhigh`/`max` (`GET /zen/v1/models` and models.dev), and `none` is the switch that turns reasoning off, not a picker rung (the same decision as `hy4`). A stealth model has no vendor documentation, and the ladder is not measured: free-tier requests from the sync host are refused with `FreeUsageLimitError`.

### Removed

- **`glm-5.3-fast` and `kimi-k3.1-pro-fast` are retired because Zen no longer serves them.** Three consecutive reads of `GET /zen/v1/models` on 2027-01-01 (144 ids) no longer list either id, so their catalog entries, `docs/models.md` rows, decisions in `docs/effort-decisions.json` and README family mentions are removed, and both ids move to the "Currently unserved" list in `docs/models.md`. Pi's `pi-ai@1.12.0` `opencode` catalog (102 models) has no differences, and no unreleased commits ride along in this version since 0.1.98.

## [0.1.98] - 2026-12-28

### Fixed

- **A stalled non-streaming response body no longer hangs forever.** `createChatCompletionResponse` cleared its 60-second `REQUEST_TIMEOUT_MS` timer as soon as the response headers arrived, so the body reads that followed — `response.json()` in `requestChatCompletion` and `response.text()` in `throwChatCompletionError` — ran with no timeout at all. A gateway that sent headers and then stalled the body left the non-streaming path (including the vision image-analysis fallback, `ZenMcpClient.analyzeImage`) hanging until manual cancellation. Both reads now race the same 60-second timeout through a shared helper that cancels the body on timeout, so the connection is released instead of being left with a read nobody will finish; cancel failures are swallowed so they cannot mask the timeout error. The streaming paths already guard every read this way (0.1.89 / 0.1.95) and are unchanged.

## [0.1.97] - 2026-12-26

### Changed

- **`nemotron-3.5-super-vl-free` no longer advertises image input.** Pi's `pi-ai@1.12.0` `opencode` catalog (102 models) now lists the free tier as text-only, so `supportsVision` flips from true to false in the catalog and the Vision cell in `docs/models.md` changes from ✓ to ✗. Image attachments for this model now take the existing non-vision route (switch to a vision-capable fallback model or delegate to the image-analysis tool). Tools, thinking and the `minimal..xhigh` effort ladder are unchanged (its decision in `docs/effort-decisions.json` still stands), and no catalog entry is added or retired.
- **Unreleased commit shipped with this version.** `3313dfe` adds an OSV scanner timed-ignore (until 2027-01-22) for the dev-only domutils `getFeed` advisory GHSA-67qx-9g9r-35qr, reached only through @vscode/vsce; it is CI configuration only and changes no extension code.

## [0.1.96] - 2026-12-25

### Removed

- **`subq-savant-1.4-free` is retired because Zen no longer serves it.** Three consecutive reads of `GET /zen/v1/models` on 2026-12-25 (145 ids) no longer list it, so the catalog entry, its `docs/models.md` row, its decision in `docs/effort-decisions.json`, its mention in the README free-tier list and the catalog count (now 93 models) are updated, and the id moves to the "Currently unserved" list in `docs/models.md`. Pi's `pi-ai@1.11.0` `opencode` catalog (101 models) has no differences, and no unreleased commits ride along in this version since 0.1.95.

## [0.1.95] - 2026-12-23

### Changed

- **CI OSV supply-chain scan ignores five dev-only domutils advisories until 2027-01-22** (GHSA-42h4-gpjh-8xhf, GHSA-5pwf-qwq7-cwxj, GHSA-f3vc-4w2g-4762, GHSA-pvqx-4ghw-x6gp, GHSA-qx47-vpjg-465w). domutils 3.2.2 is reached only as a transitive packaging dependency through @vscode/vsce (cheerio), the fix exists only in domutils 4.1.0 outside the ^3 ranges its dependents declare, and the extension ships no runtime dependencies. These advisories are unrelated to this release's code change; they failed the 0.1.95 pull request's OSV step and are handled under the timed-ignore route.

### Fixed

- **A stalled Anthropic stream no longer hangs forever, and an abandoned one is now cancelled.** `processAnthropicStreamingResponse` awaited `reader.read()` with no inactivity timeout and released the reader lock without cancelling the stream - the two gaps `streamChatCompletion` (the OpenAI path) already closed in 0.1.89. A gateway that stopped sending mid-response on the `/messages` route (Claude and DeepSeek models) left Copilot Chat spinning until manual cancellation, and an early exit left the gateway sending a response nobody was reading. Each read now races the same 60-second `SSE_CHUNK_TIMEOUT_MS` guard used by the OpenAI path, and the reader is cancelled before its lock is released, swallowing cancel failures so they cannot mask the stream outcome.

## [0.1.94] - 2026-12-22

### Added

- **`claude-opus-5-6` and `claude-sonnet-5-6` join the catalog because Zen now serves them.** Three consecutive reads of `GET /zen/v1/models` on 2026-12-22 list both (146 ids), while Pi's `pi-ai@1.10.0` `opencode` catalog does not know them yet, so their metadata comes from models.dev's `opencode` provider: Claude Opus 5.6 (for long-running agentic coding and knowledge work) and Claude Sonnet 5.6 (for fast well-scoped coding, agent, and enterprise workloads). Both run on the Anthropic Messages endpoint with a 1,000,000-token context window, 128,000 max output, images and tool calling. The catalog entries (94 models), their rows in `docs/models.md` and the README Anthropic family line (`Opus 4.5–5.6, Sonnet 4.6–5.6`) are updated; no catalog entry is retired.
- **Their thinking ladders are recorded in `docs/effort-decisions.json`.** Both `claude-opus-5-6` and `claude-sonnet-5-6` get `low`, `medium`, `high`, `xhigh`, `max`, from Anthropic's effort documentation (`platform.claude.com/docs/en/build-with-claude/effort`, default `medium`, adaptive thinking always on), which agrees with the gateway's own published effort list (`GET /zen/v1/models` and models.dev). Not probed: the paid models need gateway credit.

### Changed

- **Formatting cleanup.** Includes a preceding style commit (`534caf3`) that formatted `docs/effort-decisions.json` with `oxfmt`; no other unreleased changes ride along since 0.1.93.

## [0.1.93] - 2026-12-21

### Added

- **`hy4`, `minimax-m3.1-flash` and `nemotron-3.5-super-vl` join the catalog because Zen now serves them.** `GET /zen/v1/models` on 2026-12-21 lists all three, while Pi's `pi-ai@1.10.0` `opencode` catalog does not know them yet, so their metadata comes from models.dev's `opencode` provider: Hy4 (Tencent's multimodal agent model, the paid sibling of `hy4-flash-free`, 1,048,576 context, 65,536 max output, images and tools), MiniMax M3.1 Flash (1,000,000 context, 524,288 max output, images and tools) and Nemotron 3.5 Super VL (NVIDIA's vision-language model, the paid sibling of `nemotron-3.5-super-vl-free`, 262,144 context and max output, images and tools). All three run on the chat-completions endpoint. The catalog entries (92 models), their rows in `docs/models.md` and the README MiniMax and Others family lines are updated. This release carries no other commits: there were no unreleased commits since 0.1.92.
- **Their thinking ladders are recorded in `docs/effort-decisions.json`.** `hy4` gets `high` only (Tencent TokenHub `reasoning_effort` supports `high` and `no_think`; `no_think` turns reasoning off, so it is not a picker rung, the same decision as `hy4-flash-free`, even though the gateway lists it as `none`); `minimax-m3.1-flash` gets `low`, `medium`, `high`, `xhigh`, `max` (MiniMax `reasoning_effort`, default `max`, reasoning cannot be switched off); `nemotron-3.5-super-vl` gets no ladder (NVIDIA documents only the `enable_thinking` switch, and the gateway publishes only a toggle for the paid id, so it is cataloged with `supportsThinking: false` like `minimax-m3`; the ladder of the free id does not carry over). Each agrees with the gateway's own published catalog and models.dev. Not probed: the paid models need gateway credit.

## [0.1.92] - 2026-12-20

### Added

- **`gemini-helium`, `glm-5.3-fast`, `kimi-k3.1-pro-fast` and `muse-ember-1.1` join the catalog because Zen now serves them.** `GET /zen/v1/models` on 2026-12-20 lists all four, while Pi's `pi-ai@1.10.0` `opencode` catalog does not know them yet, so their metadata comes from models.dev's `opencode` provider: Gemini Helium (Google's fast model on the gateway's Google route, 1,048,576 context, 65,536 max output, images and tools), GLM-5.3 Fast (chat completions, 1,000,000 context, 131,072 max output, text only), Kimi K3.1 Pro Fast (chat completions, 1,048,576 context and output, images) and Muse Ember 1.1 (Responses API, 1,048,576 context, 270,000 max output, images). The catalog (about 90 models), the rows in `docs/models.md` and the README family lines are updated; no catalog entry is retired. This is the whole content of this release: there were no unreleased commits since 0.1.91.
- **Their thinking ladders are recorded in `docs/effort-decisions.json`.** `gemini-helium` gets `minimal`, `low`, `medium`, `high`, `xhigh` (Gemini API thinking levels, default `high`); `glm-5.3-fast` gets `low`, `high`, `max` (Z.ai GLM-5.3 `reasoning_effort`, always on, default `max`); `kimi-k3.1-pro-fast` gets `low`, `high`, `max` (Moonshot `reasoning_effort`, default `max`, the same as `kimi-k3.1-pro`); `muse-ember-1.1` gets `minimal` through `max` (Meta Muse Ember `reasoning_effort`, the same as `muse-ember-1.0`). Each agrees with the gateway's own published catalog and models.dev. Not probed: the paid models need gateway credit.

## [0.1.91] - 2026-12-17

### Fixed

- **Retryable responses are no longer discarded with their bodies unconsumed.** `fetchWithRetry` dropped every 429/502/503/504 response it retried — and the final one it gave up on — without reading or cancelling its body, so the underlying connection could not be reused for the next attempt and the socket stayed held until the body was garbage-collected or timed out. The loop now cancels a discarded response's body before the retry delay (and before throwing after the last attempt), swallowing cancel failures so they cannot mask the retry. A response returned to the caller because its `Retry-After` exceeds the limit is left untouched, since the caller still reads it.

## [0.1.90] - 2026-12-16

### Added

- **`deepseek-v4.1-flash-fast` joins the catalog because Zen now serves it.** `GET /zen/v1/models` on 2026-12-16 lists it, while Pi's `pi-ai@1.10.0` `opencode` catalog does not know it yet, so its metadata comes from models.dev's `opencode` provider: DeepSeek V4.1 Flash 1214 Fast (the December 14 update of DeepSeek V4.1 Flash, same canonical model as `deepseek-v4.1-flash` and `deepseek-v4.1-flash-ultra-fast`) runs on the chat-completions endpoint with a 1,000,000-token context, 384,000 max output, images and tool calling. The catalog entry (86 models), its row in `docs/models.md` and the README DeepSeek family line are updated.
- **Its thinking ladder is recorded in `docs/effort-decisions.json`.** `deepseek-v4.1-flash-fast` gets `low`, `high`, `max`, from the gateway's own published catalog (`GET /zen/v1/models` lists the effort values `low`/`high`/`max` plus a reasoning toggle) and models.dev, which agree with the sibling DeepSeek V4.1 Flash ids sharing its canonical model. Not probed: the paid model needs gateway credit.

## [0.1.89] - 2026-12-12

### Fixed

- **SSE chunks sent as `data:` without a space are no longer silently dropped.** `streamChatCompletion` required lines to start with `"data: "`, but the SSE spec makes the space after the colon optional (and this extension's Anthropic streaming path already accepts both forms), so a gateway or CDN emitting `data:{...}` produced an apparently empty response. Both the main read loop and the final flush now share one `parseSseLine` helper that accepts either form, skips `[DONE]`, event and comment lines, and still counts malformed JSON payloads.
- **An abandoned SSE stream is now cancelled instead of left open.** When the consumer stopped early, a request was cancelled, or the inactivity timeout fired, the reader lock was released but the underlying fetch stream was never cancelled, so the gateway kept sending a response nobody was reading. The reader is now cancelled before the lock is released (a no-op for a stream that already finished).

### Removed

- **`seaglass-alpha-free` retired from the catalog because Zen no longer serves it.** `GET /zen/v1/models` no longer lists the id, so the catalog sync retires the entry together with its `docs/models.md` row, its recorded effort decision, and its place in the README free-tier list. This retirement is what the catalog sync check on the 0.1.89 pull request was failing on.

## [0.1.88] - 2026-12-12

### Added

- **`gpt-6.3-astra` joins the catalog because Zen now serves it.** Three consecutive reads of `GET /zen/v1/models` on 2026-12-12 list it (119 ids), while Pi's `pi-ai@1.9.1` `opencode` catalog does not know it yet, so its metadata comes from models.dev's `opencode` provider: GPT-6.3 Astra (OpenAI's flagship reasoning model for complex coding, visual design, research and professional work, with native audio understanding; this extension sends text and images) runs on the Responses API with a 1,050,000-token context, 128,000 max output, images and tool calling. The catalog entry, its row in `docs/models.md` and the README GPT family line are updated.
- **Its thinking ladder is recorded in `docs/effort-decisions.json`.** `gpt-6.3-astra` gets `low`, `medium`, `high`, `xhigh`, `max`, from OpenAI's GPT-6.3 Astra model page and reasoning guide, which agree with the gateway's own published effort list (`GET /zen/v1/models` and models.dev). Not probed: the paid model needs gateway credit.

### Changed

- **`flint-v1.1-free` now sets `supportsThinking: false` so the Thinking Effort picker stays off.** `pi-ai@1.9.1` now carries `flint-v1.1-free`, allowing `sync:pi` to apply the empty-ladder decision recorded in `docs/effort-decisions.json` in 0.1.87 (and updating its `docs/models.md` Thinking column to `✗`). The model still reasons and remains in `REASONING_CONTENT_WORKAROUND_STATIC_SET`; it simply exposes no effort parameter.
- **CI OSV supply-chain scan ignores three dev-only `css-what` advisories** (`GHSA-2xp8-p559-r942`, `GHSA-4x64-245j-54h4`, `GHSA-9j36-46c5-8qff`, committed after 0.1.87). `css-what` 6.2.2 is reached only as a transitive packaging dependency through `@vscode/vsce` (`cheerio` -> `cheerio-select` / `css-select`), the fix exists only in 8.1.0 outside the `^6` range, and the extension ships no runtime dependencies.

### Removed

- **`gpt-5-nano` is retired because Zen no longer serves it.** Three consecutive reads of `GET /zen/v1/models` on 2026-12-12 no longer list it, so its catalog entry and `docs/models.md` row are removed (catalog stays at 85 models).

## [0.1.87] - 2026-12-11

### Added

- **`flint-v1.1-free` joins the catalog because Zen now serves it.** `GET /zen/v1/models` on 2026-12-11 lists it, while Pi's `pi-ai@1.9.0` `opencode` catalog does not know it, so its metadata comes from the Zen list and models.dev's `opencode` provider. Flint 1.1 Free (Recursive's mixture-of-experts coding model, free for a limited time) takes text on the OpenAI-compatible chat-completions endpoint with a 262,144-token context, 262,144 max output and tool calling. It returns reasoning in `reasoning_content`, so it replaces `flint-40b-free` in the reasoning-content workaround set. The catalog entry, its row in `docs/models.md` and the README free-tier list are updated.
- **Its thinking ladder is recorded as empty in `docs/effort-decisions.json`.** Recursive's model card documents reasoning and tool use but no `reasoning_effort` parameter, and the gateway publishes no effort list for it (`effort_updates` false; models.dev `reasoning_options` is empty), so the picker stays off. It is not measured: the free tier refuses requests made outside OpenCode.

### Removed

- **`flint-40b-free` is retired because Zen no longer serves it.** `GET /zen/v1/models` on 2026-12-11 no longer lists it (models.dev marks it deprecated), so the catalog entry, its `docs/models.md` row, its decision in `docs/effort-decisions.json` and its place in the reasoning-content workaround set are removed. Pi's catalog had no differences, and no unreleased commits ride along in this version.

## [0.1.86] - 2026-12-10

### Changed

- **`subq-savant-1.4-free` now goes through the Responses API.** `pi-ai@1.9.0` (published the same day as 0.1.85, after its CI run began) moves the model's `opencode` transport from OpenAI-compatible chat completions to the OpenAI Responses API, so the catalog's `routeKind` becomes `responses` and its `docs/models.md` row reads "Responses". Its `low`, `high`, `max` ladder is unchanged. Everything else in Pi's 91-model catalog matches; no models were added or retired, and no unreleased commits ride along in this version.

## [0.1.85] - 2026-12-10

### Added

- **`qwen3.8-omni-flash` joins the catalog because Zen now serves it.** `GET /zen/v1/models` on 2026-12-10 lists it (112 ids), while Pi's `pi-ai@1.8.0` `opencode` catalog does not know it, so its metadata comes from models.dev's `opencode` provider. Qwen3.8 Omni Flash (Qwen's omni model for text, vision, audio and multimodal agent tasks; this extension sends text and images) is on OpenAI-compatible chat completions with a 1,000,000-token context, 131,072 max output and tool calling. Its row in `docs/models.md`, the README family list and the README model count (85) are updated.
- **Its thinking ladder is recorded in `docs/effort-decisions.json`.** `qwen3.8-omni-flash` gets `low`, `medium`, `xhigh` (default `xhigh`), from the QwenCloud OpenAI-chat reference, which says to choose one of those three, maps `minimal` to `low` and `high`/`max` to `xhigh`, and treats `none` as the switch that disables thinking. The gateway's own effort list (`GET /zen/v1/models` and models.dev) agrees apart from also listing `none`; the extension's effort enum has no `none` rung, so it is left out, as it is for the sibling `qwen3.8-flash` and `qwen3.8-max`. Not measured: the model is paid and needs gateway credit.

No unreleased commits ride along in this version; Pi's catalog had no differences and no catalog entries were retired.

## [0.1.84] - 2026-12-09

### Added

- **`muse-ember-1.1-free` joins the catalog because Zen now serves it.** `GET /zen/v1/models` on 2026-12-09 lists it (111 ids), while Pi's `pi-ai@1.8.0` `opencode` catalog does not know it, so its metadata comes from models.dev's `opencode` provider. Muse Ember 1.1 Free (Meta's efficient reasoning model for agent work, free for a limited time) takes text and images on the Responses API with a 1,048,576-token context, 270,000 max output and tool calling. The catalog entry, its row in `docs/models.md` and the README free-tier list are updated.
- **Its thinking ladder is recorded in `docs/effort-decisions.json`.** `muse-ember-1.1-free` gets `minimal`, `low`, `medium`, `high`, `xhigh`, `max` (default `max`), from Meta's Model API docs and the gateway's own published effort list (`GET /zen/v1/models`), matching `muse-ember-1.0`. It is not measured: the free tier refuses requests made outside OpenCode.

### Removed

- **`tinsel-alpha-free` is retired because Zen no longer serves it.** Repeated reads of `GET /zen/v1/models` on 2026-12-09 no longer list it, so the catalog entry, its `docs/models.md` row, its decision in `docs/effort-decisions.json` and the README free-tier mention are removed. Pi's catalog had no differences, and no unreleased commits ride along in this version.

## [0.1.83] - 2026-12-08

### Added

- **`amazon-ergo-1.0` and `deepseek-v4.1-flash-ultra-fast` join the catalog because Zen now serves them.** `GET /zen/v1/models` on 2026-12-08 lists both (111 ids, three consecutive reads), while Pi's `pi-ai@1.8.0` `opencode` catalog does not know either, so their metadata comes from models.dev's `opencode` provider. Amazon Ergo 1.0 (an open-weights agentic reasoning model) is text-only on OpenAI-compatible chat completions with a 1,048,576-token context, 131,072 max output and tool calling. DeepSeek V4.1 Flash Ultra Fast (a faster-serving variant of the October 17 DeepSeek V4.1 Flash, same canonical model) takes text and images on chat completions with a 1,000,000-token context, 384,000 max output and tool calling; like its sibling it streams `reasoning_content`, which the existing `deepseek-` prefix detection already covers. Their rows in `docs/models.md`, the README family list and the README model count (84) are updated.
- **Their thinking ladders are recorded in `docs/effort-decisions.json`.** `amazon-ergo-1.0` gets `low`, `medium`, `high`, `xhigh`, `max` and `deepseek-v4.1-flash-ultra-fast` gets `low`, `high`, `max`, both from the gateway's own published effort lists (`GET /zen/v1/models` and models.dev); the DeepSeek ladder matches `deepseek-v4.1-flash`. Neither is measured, because the paid models need gateway credit.

### Removed

- **`claude-sonnet-4-5` is retired because Zen no longer serves it.** Three consecutive reads of `GET /zen/v1/models` on 2026-12-08 no longer list it, so the catalog entry, its `docs/models.md` row, its empty-ladder decision in `docs/effort-decisions.json` and the README "Sonnet 4.5" mention (now Sonnet 4.6–5.5) are removed. Pi's catalog had no other differences, and no unreleased commits ride along in this version.

## [0.1.82] - 2026-12-07

### Fixed

- **Token estimation now counts image parts instead of treating them as zero tokens.** `estimateMessagesTokens` counted plain text, data text, tool calls and tool results, but an image part (`image/*` data part) matched none of those branches and contributed nothing, even though `convertMessages` forwards images to the API as `image_url` parts and vision models consume a substantial number of tokens per image. Screenshot-heavy conversations therefore passed the provider's context-window check with a large undercount and only failed at the API with a token-limit error. Each image part now counts at the new flat `IMAGE_TOKEN_ESTIMATE` (1,000 tokens): vision schemes typically charge a base amount plus a per-tile amount, so a typical screenshot lands in the high hundreds to low thousands, and a flat conservative value is used because the estimator has no image dimensions to tile from.

## [0.1.81] - 2026-12-06

### Added

- **`tinsel-alpha-free` joins the catalog because Zen now serves it.** `GET /zen/v1/models` on 2026-12-06 lists it (110 ids), while Pi's `pi-ai@1.8.0` `opencode` catalog does not know it, so its metadata comes from models.dev's `opencode` provider: Tinsel Alpha Free (an OpenCode stealth reasoning model, free for a limited time) takes text and images on the OpenAI Responses route (the gateway's `recommended_api`) with a 1,048,576-token context, 524,288 max output and tool calling. The catalog entry, its row in `docs/models.md`, the README free-tier list and the README model count (83) are updated. Pi's catalog had no other differences, and no unreleased commits ride along in this version.
- **Its thinking ladder is recorded in `docs/effort-decisions.json`.** `tinsel-alpha-free` gets the single rung `max`, the gateway's published mapping (models.dev and the effort list in `GET /zen/v1/models`); a stealth model has no vendor documentation. The ladder is not measured: a free-tier probe from the sync host was refused with `FreeUsageLimitError`.

## [0.1.80] - 2026-12-05

### Added

- **`subq-savant-1.4-free` joins the catalog because Zen now serves it.** `GET /zen/v1/models` on 2026-12-05 lists it (three consecutive reads, 109 ids), while Pi's `pi-ai@1.8.0` `opencode` catalog does not know it, so its metadata comes from models.dev's `opencode` provider: SubQ Savant 1.4 Free (Subquadratic's long-context reasoning model, beta and free) takes text and images on OpenAI-compatible chat completions with a 4,194,304-token context, 4,194,304 max output and tool calling. The catalog entry, its row in `docs/models.md`, the README free-tier list and the README model count (82) are updated. Pi's catalog had no other differences.
- **Its thinking ladder is recorded in `docs/effort-decisions.json`.** `subq-savant-1.4-free` gets `low,high,max` (default `high`). The vendor's API docs (docs.subq.ai) state that Savant always reasons and accepts `low`, `high` or `max` (`none` returns 400), and the gateway publishes the same ladder in `GET /zen/v1/models` and models.dev. The ladder is not measured: the free tier refuses requests made outside OpenCode.

## [0.1.79] - 2026-12-02

### Fixed

- **`Retry-After` headers in HTTP-date form are now honored.** `getRetryAfterMs` previously parsed only the delta-seconds form of the `Retry-After` response header, so an HTTP-date value (RFC 9110 section 10.2.3), which gateways and CDNs in front of the Zen API may send, was ignored and retries fell back to exponential backoff instead of the server-requested delay. Both forms are now honored: a date is converted to the delay from now, and a past date or an unparseable value yields no delay, so the caller still falls back to backoff rather than retrying immediately.

## [0.1.78] - 2026-12-02

### Fixed

- **CI OSV scan failures for newly disclosed dependency vulnerabilities are fixed.** `cross-spawn` is overridden to `^7.1.0` (resolved 7.1.2, fixing GHSA-ghv9-86vm-4v8m; `cross-spawn` is added to the bunfig minimum-release-age excludes like the other security-pinned packages), and the new `glob` advisory GHSA-qxr8-q827-836c is ignored with the same dev-only reasoning as the earlier glob advisory: glob 13.0.6 comes only from the vsce packaging tool, the extension ships no runtime dependencies, and the fix exists only in glob 14, outside the `^13` range vsce declares. The new `minimatch` advisory GHSA-c859-jr93-m5j4 is likewise ignored as dev-only (minimatch 10.2.6 comes from eslint, @vscode/vsce and typescript-eslint; the fix exists only in minimatch 11.0.8, a major its dependents do not accept).
- **Token estimation now counts tool calls and tool results.** `estimateMessagesTokens` previously counted only plain text and text data parts, so a tool call (name and arguments) and a tool result (often the largest part of a conversation, e.g. file reads and command output) contributed zero tokens. Tool-heavy conversations therefore passed the provider's context-window check with a large undercount and only failed at the API with a token-limit error. The estimator now counts the tool name plus its JSON-serialized arguments and each tool result's content (resolved once per callId, without double counting), and `provideTokenCount` delegates to the same estimator instead of its text-only count with a 2-per-part fallback.

## [0.1.77] - 2026-12-02

### Removed

- **`beam-free` and `kimi-k2.7-code` are retired because Zen stopped serving them.** Three consecutive reads of `GET /zen/v1/models` on 2026-12-02 returned 108 ids and neither was among them (81 pickable models now), so their catalog entries, their `docs/models.md` rows, the `kimi-k2.7-code` ladder in `docs/effort-decisions.json`, and their README mentions are removed, and the README model count drops to 81. Pi's `pi-ai@1.7.0` `opencode` catalog had no other differences.

## [0.1.76] - 2026-11-27

### Added

- **`seaglass-alpha-free` joins the catalog because Zen now serves it.** `GET /zen/v1/models` on 2026-11-27 lists it (three consecutive reads), while Pi's `pi-ai@1.6.1` `opencode` catalog does not know it, so its metadata comes from models.dev's `opencode` provider: Seaglass Alpha Free (an OpenCode stealth reasoning model, free for a limited time) is text-only on OpenAI-compatible chat completions with a 1,048,576-token context, 131,072 max output and tool calling. The catalog entry, its row in `docs/models.md`, and the README free-tier list are updated.
- **Its thinking ladder is recorded in `docs/effort-decisions.json`.** `seaglass-alpha-free` gets `minimal,low,medium,high,xhigh,max`, the gateway's published mapping (models.dev and the effort list in `GET /zen/v1/models`); a stealth model has no vendor documentation. The ladder is not measured: a free-tier probe from the sync host was refused with `FreeUsageLimitError`.

### Removed

- **`tidepool-alpha-free` is retired because Zen stopped serving it.** Three consecutive reads of `GET /zen/v1/models` on 2026-11-27 returned 110 ids and none of them was `tidepool-alpha-free`, so its catalog entry, its `docs/models.md` row, its `docs/effort-decisions.json` ladder, and its README mention are removed (the README model count stays at 83: one added, one retired). Pi's `pi-ai@1.6.1` `opencode` catalog had no other differences.

## [0.1.75] - 2026-11-26

### Changed

- **`claude-sonnet-4-6` max output increases from 64,000 to 128,000 tokens.** Pi's `pi-ai@1.6.1` `opencode` catalog updated `claude-sonnet-4-6`'s `maxOutput` to `128000` (with no other catalog differences and no new or retired models in `GET /zen/v1/models`). `src/model-catalog.ts` and `docs/models.md` are updated to match.

## [0.1.74] - 2026-11-25

### Added

- **`kimi-k3.1-pro` joins the catalog because Zen now serves it.** `GET /zen/v1/models` on 2026-11-25 lists it, while Pi's `pi-ai@1.6.0` `opencode` catalog does not know it yet (and had no other differences), so its metadata comes from models.dev's `opencode` provider: Kimi K3.1 Pro (Moonshot's multimodal model for coding, 3D creation and financial research) runs on OpenAI-compatible chat completions with a 1,048,576-token context, 1,048,576 max output, images and tool calling. Moonshot fixes `temperature=1.0` for it, so the entry carries `fixedTemperature: 1` like `kimi-k3`. The catalog entry, its row in `docs/models.md`, and the README Kimi family line are updated, and the README model count rises to 83.
- **Its thinking ladder is recorded in `docs/effort-decisions.json`.** `kimi-k3.1-pro` gets `low,high,max`: Moonshot's Reasoning Effort guide says it always reasons and accepts top-level `reasoning_effort` of `low`, `high` or `max` (default `max`), and models.dev publishes the same values. The ladder is not measured against the Zen gateway: a free-tier probe from the sync host is refused with `FreeUsageLimitError`.

## [0.1.73] - 2026-11-23

### Removed

- **`longcat-2.5-free` is retired because Zen stopped serving it.** Three consecutive reads of `GET /zen/v1/models` on 2026-11-23 returned 105 ids and none of them was `longcat-2.5-free` (82 pickable models now), so its catalog entry, its `docs/models.md` row, its `docs/effort-decisions.json` ladder, and its README mentions are removed, and the README model count drops to 82. Pi's `pi-ai@1.6.0` `opencode` catalog had no other differences.

## [0.1.72] - 2026-11-21

### Changed

- **`kimi-k3` max output increases from 131,072 to 1,048,576 tokens.** Pi's `pi-ai@1.6.0` `opencode` catalog updated `kimi-k3`'s `maxOutput` to `1048576` (with no other catalog differences and no new or retired models in `GET /zen/v1/models`). `src/model-catalog.ts` and `docs/models.md` are updated to match.

## [0.1.71] - 2026-11-20

### Added

- **`gemini-4-neon` and `tidepool-alpha-free` join the catalog because Zen now serves them.** `GET /zen/v1/models` on 2026-11-20 lists both. Pi's `opencode` catalog had no other differences. Neither is in Pi yet, so their metadata comes from models.dev's `opencode` provider: Gemini 4 Neon (Google's Gemini 4 model for fast coding, knowledge work and science) runs on the gateway's Google route with a 1,048,576-token context, 65,536 max output, images and tool calling; Tidepool Alpha Free (an OpenCode stealth reasoning model) is text-only on OpenAI-compatible chat completions with a 1,048,576-token context and 131,072 max output. The catalog entries, their rows in `docs/models.md`, and the README Gemini family line and free-tier list are updated to match.
- **Their thinking ladders are recorded in `docs/effort-decisions.json`.** Gemini 4 Neon gets `low,medium,high,xhigh`: Google's thinking docs list exactly those levels for `gemini-4-neon` (default `high`), with `minimal` unsupported on Gemini 4 and thinking always on. models.dev publishes the same ladder for the gateway. Tidepool Alpha Free gets `minimal,low,medium,high,xhigh,max`, the gateway's published mapping from models.dev, since a stealth model has no vendor documentation. Neither ladder is measured: the paid model needs gateway credit, and a free-tier probe from the sync host was refused with `FreeUsageLimitError`.

### Removed

- **`glm-5`, `glm-5.1`, `glm-5.2`, `kimi-k2.5`, `kimi-k2.6` and `inkling-2-small-free` are retired because Zen stopped serving them.** None of them appears in `GET /zen/v1/models` on 2026-11-20, so their catalog entries, their `docs/models.md` rows, their README mentions, and their effort decisions are removed, and the README model count drops to 83. The GLM line is now 5.3 and 5.3 Flash, and Kimi is K2.7 Code and K3. A catalog test that used `glm-5.2` as a sample served id now uses `glm-5.3`.

## [0.1.70] - 2026-11-19

### Removed

- **`glm-5.3-flash-free` is retired because Zen stopped serving it.** It no longer appears in `GET /zen/v1/models` on 2026-11-19 (87 pickable models now), so its catalog entry, its `docs/models.md` row, and its README free-tier mention are removed, and the README model count drops to 87. The paid `glm-5.3-flash` stays. Pi's `opencode` catalog had no other differences.

### Changed

- **The OSV supply-chain scan ignores the picomatch ReDoS advisory GHSA-fc5q-39xc-vjpf.** picomatch reaches this repo only through dev and test tooling (micromatch, jest-util, tinyglobby) and is not shipped in the extension, and no fixed version is published yet, so the advisory no longer fails CI.

## [0.1.69] - 2026-11-18

### Added

- **`gpt-6.2-astra` and `gpt-6.2-sol` join the catalog because Zen now serves them.** `GET /zen/v1/models` on 2026-11-18 lists both (88 pickable models in total). Pi's `opencode` catalog had no other differences. GPT-6.2 Astra (OpenAI's frontier reasoning model for coding, computer use and professional work) and GPT-6.2 Sol (its efficient everyday reasoning model) are not in Pi yet, so their metadata comes from models.dev's `opencode` provider: the gateway's Responses route, 1,050,000-token context, 128,000 max output, images and tool calling. The catalog entries, their rows in `docs/models.md`, and the README model count and GPT family line (which now also names the 6 and 6.1 series) are updated to match.
- **Their thinking ladders are recorded in `docs/effort-decisions.json`.** Both get `low,medium,high,xhigh,max`. OpenAI's model pages and reasoning guide say the GPT-6.2 models reject `none` with HTTP 400, and the GPT-6.2 guide tells callers who use `none` or `minimal` to use `low` instead, so `low` is the lowest rung. models.dev publishes `low` through `max` for the gateway, the same ladder as GPT-6.1 Sol. Neither ladder is measured, because the paid models need gateway credit.

### Removed

- **`minimax-m3.1-flash-free` is retired because Zen stopped serving it.** It no longer appears in `GET /zen/v1/models` (models.dev now marks it deprecated), so its catalog entry, its `docs/models.md` row, its README free-tier mention, and its effort decision are removed.

## [0.1.68] - 2026-11-17

### Added

- **`hy4-flash-free` joins the catalog because Zen now serves it.** `GET /zen/v1/models` on 2026-11-17 lists it (87 pickable models in total). Pi's `opencode` catalog had no other differences. Hy4 flash, Tencent's lower-cost Hy4 tier for everyday coding and agent work, is not in Pi yet, so its metadata comes from models.dev's `opencode` provider: OpenAI-compatible chat completions, 1,048,576-token context, 65,536 max output, images and tool calling. The catalog entry, its row in `docs/models.md`, and the README model count, family list and free-tier list are updated to match.
- **Its thinking ladder is recorded in `docs/effort-decisions.json`.** Hy4 flash Free gets `high` only. Tencent's TokenHub deep-thinking docs say `reasoning_effort` for `hy4-flash` defaults to `high` and accepts only `high` and `no_think`. `no_think` turns reasoning off, so it is not a picker rung. models.dev publishes the same switch for the gateway as `none,high`, and the generator's `none` is dropped. It is not measured, because free-tier probes from the sync host are refused.

### Fixed

- **Retry waits can now be cancelled, and long `Retry-After` values are no longer waited out.** Cancelling a request in Copilot Chat during a 429/5xx backoff now stops the wait at once, so the request no longer keeps sleeping before it fails. If the server asks for a `Retry-After` longer than 60 seconds, the extension now returns that response right away and does not block the chat for the full delay.

## [0.1.67] - 2026-11-13

### Added

- **`gemini-4-hydrogen` joins the catalog because Zen now serves it.** `GET /zen/v1/models` on 2026-11-13 lists it (86 pickable models in total). Pi's `opencode` catalog had no other differences. Gemini 4 Hydrogen, Google's new Gemini 4 model for everyday coding and agentic work, is not in Pi yet, so its metadata comes from models.dev's `opencode` provider: the gateway's Google route, 1,048,576-token context, 65,536 max output, images and tool calling. The catalog entry, its row in `docs/models.md`, and the README model count and Gemini family line are updated to match.
- **Its thinking ladder is recorded in `docs/effort-decisions.json`.** Gemini 4 Hydrogen gets `low,medium,high,xhigh`: Google's thinking docs say `thinkingLevel` is required for Gemini 4 and that `gemini-4-hydrogen` supports low, medium, high (the default) and the new xhigh, with `minimal` unsupported and thinking always on. models.dev publishes the same ladder for the gateway. It is not measured, because the paid model needs gateway credit.

## [0.1.66] - 2026-11-11

### Added

- **`gemini-4-carbon` and `minimax-m3.1-flash-free` join the catalog because Zen now serves them.** `GET /zen/v1/models` on 2026-11-11 lists both (85 pickable models in total). Pi's `opencode` catalog had no other differences. Gemini 4 Carbon, Google's new top reasoning model built on Gemini 4 Argon, is not in Pi yet, so its metadata comes from models.dev's `opencode` provider: the gateway's Google route, 1,048,576-token context, 65,536 max output, images and tool calling. MiniMax M3.1 Flash Free returns after being retired in 0.1.59, with Pi's metadata: OpenAI-compatible chat completions, 1,000,000-token context, 512,000 max output, images and tool calling. The catalog entries, their rows in `docs/models.md`, and the README model count, Gemini family line and free-tier list are updated to match.
- **Their thinking ladders are recorded in `docs/effort-decisions.json`.** Gemini 4 Carbon gets `low,medium,high`: Google's thinking docs say `thinkingLevel` is required for Gemini 4 and that `gemini-4-carbon`, like `gemini-4-argon`, supports low, medium (default) and high, with `minimal` rejected. MiniMax M3.1 Flash Free gets `low,medium,high,xhigh,max`: MiniMax's API docs say the model always reasons, its effort accepts low through max (default max), and `reasoning_effort` takes effect for M3.1 Flash on the OpenAI-compatible endpoint. models.dev publishes the same ladders for the gateway. Neither is measured: the paid model needs gateway credit, and free-tier probes from the sync host are refused.

### Removed

- **`crouton-alpha-free` is retired because Zen stopped serving it.** The stealth model added in 0.1.63 no longer appears in `GET /zen/v1/models`, so its catalog entry, its `docs/models.md` row, its README free-tier mention, and its effort decision are removed.

## [0.1.65] - 2026-11-10

### Added

- **`claude-fable-5-2`, `muse-ember-1.0` and `longcat-2.5-free` join the catalog because Zen now serves them.** `GET /zen/v1/models` on 2026-11-10 lists all three (84 pickable models in total). Pi's `opencode` catalog does not carry them yet and had no other differences, so their metadata comes from models.dev's `opencode` provider: Claude Fable 5.2 (Anthropic Messages, 1,000,000-token context, 128,000 max output, images), Muse Ember 1.0 (Meta's efficient Muse model on the Responses API, 1,048,576-token context, 270,000 max output, images), and LongCat 2.5 Free (Meituan, OpenAI-compatible chat completions, 1,000,000-token context, 262,144 max output, images). The catalog entries, their rows in `docs/models.md`, and the README model count, family list and free-tier list are updated to match.
- **Their thinking ladders are recorded in `docs/effort-decisions.json`.** Claude Fable 5.2 gets `low,medium,high,xhigh,max`: Anthropic's effort docs say it supports all five levels, and models.dev publishes the same mapping for the gateway. Muse Ember 1.0 gets `minimal,low,medium,high,xhigh,max`: Meta's model page gives "minimal" to "max" and its reasoning page confirms `max` for `muse-ember-1.0`. LongCat 2.5 Free gets `minimal,low,medium,high,xhigh`: LongCat's chat-completions and Anthropic pages document only a thinking on/off switch, but its Responses API page documents `reasoning.effort` up to `xhigh` for LongCat-2.5, so the ladder follows the vendor's enum minus `none` (models.dev lists only a toggle). None of the three ladders is measured: the paid models need gateway credit, and free-tier probes from the sync host are refused.

## [0.1.64] - 2026-11-08

### Added

- **`iceman-free` and `inkling-2-small-free` join the catalog because Zen now serves them.** `GET /zen/v1/models` on 2026-11-08 lists both free models (81 pickable models in total). Pi's `opencode` catalog does not carry them yet and had no other differences, so their metadata comes from models.dev's `opencode` provider, both on OpenAI-compatible chat completions: Iceman (an OpenCode stealth model) is text-only with a 262,144-token context and 131,072 max output; Inkling 2 Small (Thinking Machines Lab) takes images, with a 1,048,576-token context and 131,072 max output. The catalog entries, their rows in `docs/models.md`, and the README model count and free-tier list are updated to match.
- **Their thinking ladders are recorded in `docs/effort-decisions.json`.** Inkling 2 Small gets `minimal,low,medium,high,max`: Thinking Machines documents effort as a numeric level rather than a `reasoning_effort` enum, so the ladder is the gateway's published mapping from models.dev, minus `none` (which turns reasoning off and is not a picker rung, nor a value the extension's effort type accepts). Iceman records an empty ladder: models.dev publishes no effort options for it, so the picker stays off and the gateway default applies. A live `reasoning_effort` probe from the sync host was refused with `FreeUsageLimitError`, so neither ladder is measured.

### Removed

- **`pulse-alpha-free` is retired because Zen stopped serving it.** The stealth model added in 0.1.63 no longer appears in `GET /zen/v1/models`, so its catalog entry, its `docs/models.md` row, its README free-tier mention, and its effort decision are removed.

### Changed

- **The OSV scan ignores the dev-only `glob` and `minimatch` advisories** (packaging, lint and test tooling only, not shipped in the extension; their fixes sit in majors the dependents do not accept). No change to the extension itself.

## [0.1.63] - 2026-11-04

### Added

- **`crouton-alpha-free` and `pulse-alpha-free` join the catalog because Zen now serves them.** `GET /zen/v1/models` on 2026-11-04 lists both OpenCode stealth models (80 pickable models in total). Pi's `opencode` catalog does not carry them yet and had no other differences, so their metadata comes from models.dev's `opencode` provider: OpenAI-compatible chat completions, 1,048,576-token context, vision and tool calling, with 270,000 / 131,072 max output respectively. The catalog entries, their rows in `docs/models.md`, and the README model count and free-tier list are updated to match.
- **Their thinking ladders are recorded in `docs/effort-decisions.json`.** As stealth models they have no vendor API documentation, so — as with `flint-40b-free` — the decision cites the gateway's own published catalog: `minimal,low,medium,high,xhigh,max` for Crouton Alpha and `low,high,max` for Pulse Alpha. A live `reasoning_effort` probe from the sync host got no response, so the ladders are the gateway's published mapping rather than measured ones.

### Changed

- **`src/provider.ts` formatting no longer fights between the two formatters.** Since 0.1.62, the multi-line `modelConfig` cast is written in the one wrap that both oxfmt (the CI Format gate) and eslint-plugin-prettier accept, so any change touching that file passes both. No behavior change.

## [0.1.62] - 2026-10-31

### Changed

- **The image-analysis fallback now defaults to `gemini-3.5-flash`.** `ZenMcpClient.analyzeImage` (behind the `opencode_zen_analyze_image` tool) and the provider's vision fallback for non-vision models both pinned `gemini-3-flash`, which Zen no longer serves. They now pick `gemini-3.5-flash`, the oldest Flash still listed, with the same `model_specific` route and image input.
- **Dependency and CI housekeeping since 0.1.61.** `@azure/msal-node`, `fast-uri`, `undici` and `qs` are bumped to clear the OSV scan (the dev-only `deepmerge` advisory, which has no fix, is ignored), and CI gains a format/lint gate (oxfmt/oxlint) over changed files.

### Removed

- **`gemini-3-flash` and `gemini-3.1-pro` are retired because Zen no longer serves them.** `GET /zen/v1/models` on 2026-10-31 lists only `gemini-3.5-flash`, `gemini-3.5-flash-lite`, `gemini-3.6-flash`, `gemini-3.7-flash`, `gemini-3.8-flash` and `gemini-4-argon` in the Gemini family. Pi's `opencode` catalog had no other differences. The catalog entries, their rows in `docs/models.md`, and the README family summary are updated to match (78 models total).

## [0.1.61] - 2026-10-27

### Removed

- **`deepseek-v4-flash` is retired because Zen no longer serves it.** `GET /zen/v1/models` on 2026-10-27 drops `deepseek-v4-flash` while keeping `deepseek-v4-pro`, `deepseek-v4.1-flash`, and `deepseek-v4.1-flash-free`. The catalog entry, its row in `docs/models.md`, its id in `REASONING_CONTENT_WORKAROUND_STATIC_SET`, and the README family summary are updated to match (80 models total).

## [0.1.60] - 2026-10-23

### Changed

- **`kimi-k3` offers `low,high,max` instead of `max` alone.** Pi's `opencode` catalog now carries an explicit `thinkingLevelMap` for K3 with `low`, `high` and `max` mapped and `medium`/`xhigh` null, and models.dev's `opencode` provider lists the same three effort values. Moonshot's API docs record `reasoning_effort` as K3-only, so these are the rungs the gateway can send. No decision entry was added: the explicit Pi map is the ladder source here, per `docs/models.md`.
- **The catalog and docs record the 2026-10-23 sync: 81 models.** `docs/models.md`'s generated table follows — `kimi-k3`'s Thinking column reads `low,high,max`, and the two retired rows are gone. The README's family summary no longer names LongCat or MiniMax M3.1.

### Removed

- **`longcat-2.5-preview-free` and `minimax-m3.1-flash-free` are retired because Zen no longer lists them.** Three consecutive reads of `GET /zen/v1/models` on 2026-10-23 returned 85 ids, of which 81 are pickable models (`test`, `claude-opus-5-5-backup` and the two `jev-1.13` classifiers aside), and neither free model was among them. models.dev still describes both, but the gateway's own list is the mirror the catalog follows — a listed id that fails every request is worse than an absent one. LongCat's now-unused entry in `docs/effort-decisions.json` is removed with it.

## [0.1.59] - 2026-10-22

### Added

- **`flint-40b-free` (Flint 40B Free) joins the catalog — the one model Zen serves that the mirror was missing.** Recursive's open-weights model is served on the OpenAI-compatible chat-completions route with a 262,144-token context, 65,536-token output, tools but no vision. models.dev's `opencode` provider — the gateway's own published catalog — lists `low,medium,high,xhigh,max`, while Recursive's serving kit documents no effort switch at all (the checkpoint decides per turn), so the ladder is recorded as Zen's mapping rather than a vendor reasoning enum. Flint also joins the `reasoning_content` workaround: models.dev marks its reasoning as arriving in that field, and the serving kit asks for it to be kept on assistant history.

### Fixed

- **Seven models no longer show a Thinking Effort picker offering rungs their vendors do not define.** `longcat-2.5-preview-free`, `qwen3.5-plus` and `qwen3.6-plus` document only a thinking toggle (plus `thinking_budget` for Qwen); MiniMax accepts `reasoning_effort` only on M3.1-Flash; `nemotron-3.5-lightning-free` uses `thinking_token_budget`. The `low,medium,high` they still carried came from Pi's generic default, not from the vendor — 0.1.57 removed the borrowed decision but left the implied ladder on screen. These seven, plus `big-pickle`, now record an empty ladder. They still think; there is simply no rung to choose.
- **`qwen3.8-max` offers `low,medium,xhigh`, not four rungs.** QwenCloud's OpenAI-chat and Anthropic-compatible references both define exactly those three (default `xhigh`), with `high` mapped onto `xhigh`; models.dev agrees. The fourth rung was a duplicate under a different name.

### Changed

- **The model lists now agree with the catalog.** `docs/models.md` records the 2026-10-22 sync and Flint's row; the README drops Qwen 3.7 Plus/Max and 3.8 Plus along with the retired `space-bunny-free`, `step-5-preview-free`, `hy3`/`hy4` entries, and lists Flint and `longcat-2.5-preview-free` instead.
- **`bun run sync:pi` is green again: 83 models, every served id mirrored, every ladder decided.** The only ids it still reports are `jev-1.13` and `jev-1.13-free`, which Zen serves but this extension cannot speak.

## [0.1.58] - 2026-10-21

### Fixed

- **`mimo-v2.6-flash-free` keeps its `low,medium,high` ladder — 0.1.57 removed it by mistake.** Xiaomi's **Responses API** reference documents `reasoning.effort` with `none, minimal, low, medium, high, xhigh, max, ultra` (`minimal`→`low`, `xhigh`/`max`/`ultra`→`high`). The Chat Completions and Anthropic pages document only `thinking: { type: enabled | disabled }`, and 0.1.57 concluded "no effort parameter" from those two alone. A vendor splits its API reference by protocol and the parameter may be documented on just one page — read every page before deciding.

## [0.1.57] - 2026-10-21

### Fixed

- **Reverted 8 thinking-effort ladders that had been copied from a different gateway.** `longcat-2.5-preview-free`, `minimax-m2.5`, `minimax-m2.7`, `minimax-m3`, `nemotron-3.5-lightning-free`, `qwen3.5-plus`, `qwen3.6-plus` and `qwen3.8-max` had been given ladders from commandcode-goat-provider's research. Each gateway accepts its own set of `reasoning_effort` rungs, so that was a guess rather than evidence; those entries now keep whatever Pi implies and carry no decision. `qwen3.8-flash` takes `low,medium,xhigh` from models.dev's `opencode` catalog.
- **`mimo-v2.6-flash-free` now records an empty ladder, on the vendor's own spec.** Xiaomi's API reference (`/docs/en-US/api/chat/openai-api`, and the anthropic-api page) defines `thinking: { type: enabled | disabled }` and never mentions `reasoning_effort` — a full-text search of both pages returns zero occurrences. The previous `low,medium,high` came from another gateway. If OpenCode maps `reasoning_effort` onto thinking depth internally, that mapping is undocumented and cannot be measured from outside OpenCode.
- **An unverified ladder no longer fails the gate.** It went to exit 1 in 0.1.56 on the reasoning that a warning had been ignored for months. That was wrong here: the free tier refuses every request made outside OpenCode (`FreeTierError`), the paid models need credit, and OpenCode's own `#variant` list is built from models.dev — so a gap in models.dev cannot be arbitrated from this side. The nine remaining ids stay listed as a warning.

## [0.1.56] - 2026-10-21

### Fixed

- **All 19 bundled models with an unverified thinking-effort ladder are now researched and recorded, and an unresearched one fails the gate.** `docs/effort-decisions.json` was empty, so the picker showed whatever Pi's generic default implied and `bun run sync:pi` merely warned. Recorded now, with sources: `qwen3.8-flash`/`qwen3.8-max` `low,medium,high,xhigh`; `qwen3.5-plus`/`qwen3.6-plus` `low,medium,high`; `minimax-m2.5`/`m2.7`/`m3` and the MiMo, LongCat and Nemotron families `low,medium,high`; `claude-opus-4-5` `low,medium,high`.
- **`claude-haiku-4-5` and `claude-sonnet-4-5` no longer show a Thinking Effort picker.** Anthropic's effort docs list the models that support `output_config.effort` (Opus 4.5–4.8/5/5.5, Sonnet 4.6/5/5.5, Haiku 5.5 and the Fable/Mythos lines) and neither of these is on it — they reason with a `budget_tokens` ceiling instead. An empty ladder records that; it does not mean the model cannot think.
- **`glm-5`, `glm-5.1`, `kimi-k2.5`, `kimi-k2.6` and `kimi-k2.7-code` lose the picker for the same reason.** Z.AI's docs say `reasoning_effort` is "only supported by GLM-5.2 and above", and Moonshot's say it is K3-only. All five still think by default; there is simply no ladder to choose from, which is what the thinking-on/off switch in the picker used to misrepresent.
- **`big-pickle` records an empty ladder rather than a guess.** OpenCode's own stealth model has no vendor documentation, no pi-ai map, and no models.dev reasoning options; deciding needs a live probe, so the gap is written down instead of invented.

### Added

- **`scripts/probe-efforts.ts`** — probes each `reasoning_effort` rung against the Zen gateway with a live key, as corroboration for vendor docs. It does not read OpenCode's credential store (no supported way to borrow the key) and says so plainly.

### Changed

- **`no ladder evidence` is drift, not a warning**, matching commandcode-goat-provider's `EFFORTS UNVERIFIED`. It exits 1 and is reported even when the mirror check already failed, so one agent run sees every gap.

## [0.1.55] - 2026-10-21

### Added

- **The catalog now mirrors what the Zen API serves: 60 models that were missing, at 22 entries before and 82 after.** The gap covered the whole Claude family (`claude-fable-5`, `claude-haiku-4-5`/`5-5`, `claude-opus-4-5` through `5-5`, `claude-sonnet-4-5` through `5-5`), GPT-5.x including the Responses-route entries, every Gemini 3.x/4 variant, the GLM 5/5.1/5.3 families, Kimi K2.5–K2.7, MiniMax M2.5–M3.1, Qwen3.5–3.8, plus `deepseek-v4.1-flash`, `grok-4.7`, `mimo-v2.6-flash`/`-pro`, `muse-wonder-1.0`, `hy3`/`hy4-preview`, `longcat-2.5-preview-free` and the free tier (`beam-free`, `glm-5.3-flash-free`, `gpt-5.3-codex-spark`, `minimax-m3.1-flash-free`, `space-bunny-free`, `step-5-preview-free`, `cat-jam-free`). Values come from Pi's `opencode` provider data; the five models Pi does not carry yet (`beam-free`, `glm-5.3-flash-free`, `gpt-5.3-codex-spark`, `minimax-m3.1-flash-free`, `muse-wonder-1.0`) come from models.dev, whose `provider.npm` maps one-to-one onto the transport Pi records (`@ai-sdk/openai` → Responses, absent → `/chat/completions`, `@ai-sdk/anthropic` → Messages, `@ai-sdk/google` → model-specific) across all 84 models both sources describe.
- **`docs/models.md`'s model list is generated, not hand-maintained.** `sync:pi:write` rewrites the whole `## Model List` section from the catalog, sorted by id, so a catalog entry and its row can no longer disagree.

### Changed

- **Four entries retired, because Zen no longer serves them:** `deepseek-v4-flash-free`, `mimo-v2.5-free`, `muse-spark-1.2-contributor-free`, `nemotron-3-ultra-free`. Their ids are also gone from `NO_TOOL_MODEL_IDS`, which a test pins to the catalog.
- **`## Removed from the API` now states the rule instead of a stale list.** It claimed the Claude, Gemini 3.1 Pro / 3.5 Flash, GPT-5.x, GLM-5/5.1, Kimi K2.5–K2.7 Code, MiniMax M2.5/M2.7 and Qwen3.5/3.6 Plus families were disabled. Zen serves all of them, and `tests/model-catalog.test.ts` asserted their absence — the test and the docs agreed with each other while both disagreed with the API, which is how the catalog fell 60 models behind. Those per-id absence assertions are replaced by a check that unserved ids and non-model ids (`test`, `claude-opus-5-5-backup`) stay out.

### Fixed

- **`bun run sync:pi` reports catalog-versus-API drift in both directions, so the daily job can no longer report "in sync" over a stale catalog.** The gate compared only the fields of ids the catalog already contained: a model Zen had just released produced no diff and exited 0, and an id Zen had dropped was a `⚠️` that never affected the exit code. It now compares the two id sets directly — `GET /zen/v1/models` against `ZEN_MODEL_CATALOG` — and exits 1 on a missing or a retired id. Measured on 2026-10-21: catalog 22, Zen 86, every daily run green.
- **Two categories are reported outside the diff, because no run can fix them.** `jev-1.13` and `jev-1.13-free` are System One classifiers on their own route with no client here — folding them into `chat_completions` would list a model that fails on every request — and Zen's id-only list cannot supply limits for an id neither Pi nor models.dev describes. Both are named in the output and kept out of the exit code, so the daily updater is not woken over a dead end.
- **`removeCatalogEntry` deleted only the id line, leaving an empty `{ }` that failed to typecheck.** It now removes the entry's opening brace, body, comment lines above it, and trailing comma.

## [0.1.54] - 2026-09-20

### Changed

- **Gemini 3.x flash models now expose thinking, following Pi's updated level maps.** Pi 0.86.1 (`@earendil-works/pi-ai`) flipped `reasoning` to `true` for `gemini-3-flash`, `gemini-3.5-flash-lite` and `gemini-3.6-flash` and started carrying an explicit `thinkingLevelMap` for all four flash entries, so `bun run sync:pi --write` set `supportsThinking: true` on those four blocks and filled `supportedReasoningEfforts` from the levels Pi maps: `minimal,low,medium,high` for the first three and `low,medium,high` for `gemini-3.7-flash` (Pi maps its `minimal` to null). `gemini-3.8-flash` and `gemini-3.1-pro` already matched and produce no diff. `docs/models.md` follows on all four rows; nothing outside the synced files drifted, so no hand alignment was needed. This is the routine daily sync, applied because the source of truth moved, not because models.dev's bare `reasoning` flag (0.1.52) says anything about the levels — Pi's `thinkingLevelMap` does. The 12 standing diffs reduce to zero after `--write` (`6479f59`). This section covers only the catalog sync — the previous release, 0.1.53, is the last commit before it.

## [0.1.53] - 2026-09-17

### Fixed

- **`bun run sync:pi --check` now reaches a docs row the docs spell differently, and reports an entry no row matches at all.** `docsRowCandidates` built the docs lookup from the id (`glm-5.2` → `Glm 5.2`) and from the catalog `name`, and both were matched literally, so the row the docs write `| GLM-5.2 |` was never reached: 21 of 22 entries were compared. A dash and a space are the same separator in a model name now, so either spelling finds the row — `syncDocs` reaches it today only because Pi's name is `GLM-5.2`, and the moment Pi drops the model the row would keep values nothing checks, the same silent skip that let `x-preview-f-free` drift. An entry _no_ row matches is now reported too (the one state where even `syncDocs` has nothing to compare against) instead of `continue`-ing past it. Verified against the live sources: 22/22 entries reached, no standing warnings, `bun run sync:pi` exits 0 (`c12696c`).

### Removed

- **Retired the three models Zen no longer serves.** `bun run sync:pi` reported `hy3-free`, `laguna-s-2.1-free` and `x-preview-f-free` as absent from Pi _and_ missing from Zen's live model list, so their picker entries could only fail at request time. All three are dropped from `ZEN_MODEL_CATALOG` and from the two id-keyed sets that may only name live entries (`NO_TOOL_MODEL_IDS`, `REASONING_CONTENT_WORKAROUND_STATIC_SET`) — the catalog gate fails when a retired id stays behind in them. `docs/models.md` loses the three table rows plus their mentions in the tool-less list, the `reasoning_content` workaround row and the preview-model note, and gains a line under "Removed from the API"; `README.md` and `tests/model-catalog.test.ts` follow. `deepseek-v4-flash-free` stays: Zen still serves it, Pi's data just lags. The retirement also clears the docs/catalog disagreement the gate reported for `x-preview-f-free` (context 1,000,000 vs 262,144, max output 131,072 vs 65,536) (`f0b4146`).

## [0.1.52] - 2026-09-16

### Fixed

- **`bun run sync:pi` now reports a catalog entry whose block its regex cannot reach instead of skipping it in silence.** `syncCatalog` tested the id regex first and `continue`d when the block regex found no match, so an entry written in a shape the regex does not accept (e.g. `{ /* zen: probed 2026-09-14 */` before `id:`) was never compared — the same path that left a `//`-commented block unverified until `48688c3` in 0.1.51. The id is now reported as a diff, so `--check` exits 1 and CI's `bun run sync:pi` step stops while the entry keeps values nothing can verify. `--write` cannot reach such a block either, so it lists the same line and applies nothing. Verified against the current catalog: 21 of Pi's 68 ids match it and all 21 blocks are reachable, so this adds no standing diff, and injecting a `/* */` comment before one id makes a scratch copy of the CLI exit 1 with the new line (`0aedad2`).

### Changed

- **`sync:pi` records why models.dev is not a third source.** The backlog asked whether `https://models.dev/api.json` (provider `opencode`) should join the warn-only blocks as a third source for the catalog entries Pi does not carry. Measured 2026-09-15, it should not, and the reason now lives in the `scripts/sync-from-pi.ts` header: it disagrees with the catalog on 8 of 25 entries, and 5 of those (Gemini 3.x, grok-build-0.1: `reasoning: true` while the catalog and docs say Thinking ✗) are entries the two existing sources already agree on — the flag means internal reasoning, not the levels Zen exposes. For the 4 entries Pi cannot check it would add 6 lines and arbitrate none of them: `limit.context` / `limit.output` disagree with both the catalog and docs for `deepseek-v4-flash-free` (200,000 / 128,000; Zen still serves it) and `laguna-s-2.1-free`, and side with docs only for `x-preview-f-free`, which `catalogDocsDiffs` already reports. The warning blocks themselves are untouched (`fea3580`).
- **Dropped the dead `ZenModelInfo.needsReasoningContentWorkaround` field.** It had no reader — only the declaration (`model-catalog.ts:27`) and its one `kimi-k3` assignment (`:275`), with `tests/` and `scripts/` never mentioning it. The workaround is decided by `REASONING_CONTENT_WORKAROUND_MODELS.has(modelId)` in `constants.ts`, which all three read sites use (`streaming/openai.ts:121`, `streaming/anthropic.ts:107`, `openai-conversion.ts:283`), and the latter two take a bare `modelId`, so the catalog flag could not be consulted without threading the whole entry through. Keeping it was the trap: setting the field read as "this enables the workaround" but did nothing. Deleting it and its assignment changes no behavior — `kimi-k3` still matches the `kimi-` prefix and is not `k2.5`, and `x-preview-f-free` only works through `REASONING_CONTENT_WORKAROUND_STATIC_SET` (`f904463`).

## [0.1.51] - 2026-09-15

### Fixed

- **Reasoning models no longer get the "produced no visible response" notice appended to a real answer.** The notice was gated on `!pendingText`, but `flushPendingText()` a few lines above had already cleared that buffer, so any model that emitted `reasoning_content` and then normal text (deepseek-v4-\*, kimi-\*, x-preview-f-free) had "The model completed internal reasoning but produced no visible response…" glued onto its reply. The stream now tracks `emittedVisibleText` and gates the notice on text that was actually reported. No test reached the notice before, so the regression rode along unnoticed (`76af491`); the direct `processOpenAIStream` suite added with it covers the path (`c3ea8a2`).
- **The reasoning cache now restores the previous turn's reasoning.** `reasoningCache.set()` was keyed on `pendingText` after the flush three lines above cleared it, so the `pendingText.trim().length > 0` guard could never hold and nothing was ever cached; the next turn's assistant history fell back to a single space. The cache is keyed on the trimmed concatenation of the chunks that were actually reported — exactly what `convertMessages` looks up (`4a107e4`).
- **Tool calls whose arguments are not valid JSON are now reported instead of dropped in silence.** A buffered call with balanced braces but invalid JSON (the single-quoted `{'filePath':'a.ts'}` a model sometimes writes) failed `JSON.parse` mid-stream and again in the end-of-stream flush, and both `catch` blocks discarded the error: `skippedToolCalls` stayed empty, `buildInvalidToolCallFallback` returned undefined, and the turn ended after all three attempts with no `progress.report` at all. The failure is now recorded as a malformed skipped call, and the fallback says the arguments were not valid JSON rather than claiming required ones are missing — no argument name can be read out of broken JSON (`1243230`).
- **`tsconfig.scripts.json` is no longer shipped inside the VSIX.** `.vscodeignore` listed only `tsconfig.json`, so every package built since the scripts type-check landed carried `extension/tsconfig.scripts.json` — confirmed in the existing `opencode-zen-provider-0.1.50.vsix`. `vsce ls` drops from 27 files to 26, and nothing at runtime reads the file (`package.json` `main` is `./out/extension.js`) (`7da21e3`).
- **`bun run sync:pi` now reaches catalog entries whose block opens with a `//` comment.** `syncCatalog`'s block regex required `id:` directly after `{`, so a commented block was skipped in silence while the id regex still matched the file. `muse-spark-1.2-contributor-free` kept `supportsThinking: true` with no `supportedReasoningEfforts`, leaving `provider.ts` on the low/medium/high/max fallback — a set that includes `max`, which Pi maps to null for that model. It now gets the five levels Pi reports, matching its non-contributor sibling and its docs row (`48688c3`).

### Added

- **`bun run sync:pi --check` lists catalog entries Pi cannot verify, and asks the live Zen list which of them Zen still serves.** An entry whose id is missing from Pi's data was never compared at all — context window, vision, thinking and its docs row went unchecked — so a model Zen dropped stayed in the picker. The check separates Pi lag (`deepseek-v4-flash-free`, still served) from dead entries (`hy3-free`, `laguna-s-2.1-free`, `x-preview-f-free`). Warn-only: retiring a model is a product decision, and an unreadable Zen list degrades to ids only and still exits 0, so CI cannot flake on network (`338b4d0`).
- **`bun run sync:pi --check` also compares each catalog entry with its own `docs/models.md` row.** The id check cannot see a docs row that keeps values the catalog no longer states, because the Zen list returns ids alone; `--check` now reports the disagreeing cells (e.g. `x-preview-f-free`: docs 1,000,000 / 131,072 / `low,high,max` vs catalog 262,144 / 65,536 / no levels). Warn-only, since Zen cannot say which side is stale (`26f0767`).
- **Tests reach every streaming module directly.** `src/streaming/anthropic.ts` (49.75% lines / 30.46% branches) and its 1:1 sibling `src/streaming/openai.ts` (72.77% / 53.89%) had been reachable only through `provider.test.ts`, leaving the request builders, retry loops and tool-call state machines uncovered. Both are now driven end to end from mocked transports and SSE bodies (`0ff1ea7`, `c3ea8a2`); the suite grows 208 → 248 tests and the two modules sit at 99.51% and 100% lines. `streaming-vcr.test.ts` was renamed to `streaming-api.test.ts`, which is what it drives.
- **Retired ids can no longer linger in the id-keyed side sets.** `NO_TOOL_MODEL_IDS`, `REASONING_CONTENT_WORKAROUND_STATIC_SET` and `THINKING_MODEL_STATIC_SET` are keyed by id but never read `ZEN_MODEL_CATALOG`, so deleting a catalog entry left its id behind with no gate to fail. One assertion now requires every id in all three sets to name a catalog entry (`9b660a7`). A structural assertion likewise pins `supportedReasoningEfforts` behind `supportsThinking`, which neither `provider.ts` nor `sync:pi` would have caught (`adccf00`).

### Changed

- **CI installs with `bun install --frozen-lockfile`.** CI ran the plain install while Publish already froze the lockfile, so a `package.json` / `bun.lock` drift re-resolved from `package.json` and still exited 0: CI went green and only the tag-triggered Publish run failed, or a VSIX shipped from a dependency set no committed file records. The committed lock already satisfies `package.json`, so the flag changes nothing but the gate (`1c31d1f`).
- **Jest now sees untested `src` modules.** `roots` was `["<rootDir>/tests"]`, and `CoverageReporter._addUntestedFiles` walks the haste map that `roots` scopes, so `collectCoverageFrom: ["src/**/*.ts"]` only ever listed files a test had already imported: a new, unimported module stayed out of both the file list and the totals instead of showing up at 0%. Adding `src` to `roots` makes such a module drag the gate down, while the totals keep their headroom (`d219e94`); the gate comments now quote the measured figures for the current suite (`b3976f7`, `971fb8c`, `2f1665d`).
- **Dropped the unreachable "all retries failed" tail in both streaming retry loops.** Every iteration returns, continues or throws, and every `continue` requires `attempt + 1 < maxRetries`, so the last attempt always leaves through its own `return` or `throw`; the trailing `throw lastError ?? …` could never run and `lastError` existed only to feed it. New tests pin the rethrown error per sibling so a later edit cannot turn exhausted retries into success (`1c2d4a3`).

## [0.1.50] - 2026-09-13

### Changed

- **CI and Publish now use Node.js 24 actions, clearing the Node.js 20 deprecation annotation.** Every run carried `Node.js 20 is deprecated. The following actions target Node.js 20 but are being forced to run on Node.js 24: actions/checkout@v4, actions/upload-artifact@v4` (run 34723067973, and `actions/checkout@v4` alone on Publish runs such as 34710144255). Measured per action with `gh api repos/<owner>/<repo>/contents/action.yml`: `runs.using` is `node20` for `actions/checkout` v4 and `actions/upload-artifact` v4/v5, and `node24` for `actions/checkout` v5-v7 and `actions/upload-artifact` v6/v7. `ci.yml` now pins `actions/checkout@v7` / `actions/upload-artifact@v7` and `publish.yml` pins `actions/checkout@v7`; `oven-sh/setup-bun@v2` already declares `node24` and `google/osv-scanner-action` is not a JavaScript action, so no annotation source remains. The `allow-unsafe-pr-checkout` breaking change backported to checkout v5+ only affects `pull_request_target` / `workflow_run` checkouts, which neither workflow uses.

## [0.1.49] - 2026-09-12

### Changed

- **`check-changelog` now validates the whole version history, not just the current version.** It previously only checked that `package.json`'s version had a `## [X.Y.Z]` heading somewhere in `CHANGELOG.md`, so two sections claiming the same version — what a rebase produces when both sides bump to the same number, as happened with `0.1.43` — passed every gate and shipped. The script now collects every `^## \[(\d+\.\d+\.\d+)\]` heading and fails on duplicate versions and on sections that are not in descending order by version and by date (equal dates are allowed, since several versions can share a release day, and missing intermediate versions stay allowed), so this class of accident stops at `bun run package:vsix`.

## [0.1.48] - 2026-09-12

### Fixed

- **Duplicate `## [0.1.43]` sections in `CHANGELOG.md` merged into a single entry.** Two commits that were rebased onto the same line both claimed version 0.1.43: the Zen catalog sync (2026-08-15) and the provider/tool-repair formatting fix plus legacy tiktoken test replacement (2026-08-29). `package.json` went 0.1.42 → 0.1.43 in the earlier-committed of the two (`abd6454`), so the later commit's "Bump version to 0.1.43" was a no-op and `package.json` stayed 0.1.43 until the 0.1.44 bump (`b7ce569`). Both sets of changes shipped in the 0.1.43 line, so they are now documented in one section; the merged section keeps the 2026-08-15 date because 0.1.43 precedes 0.1.44 (2026-08-22) and this file lists versions and dates in descending order.

## [0.1.47] - 2026-09-12

### Changed

- **README publishing notes now match the publish workflow: releases go to the VS Code Marketplace _and_ Open VSX.** The README claimed the extension is published "**only** to the VS Code Marketplace — do not publish it to Open VSX" (written 2026-08-15), but `.github/workflows/publish.yml` (2026-08-30) publishes the same VSIX to both registries via `VSCE_PAT` / `OVSX_PAT`, and 0.1.45 / 0.1.46 are live on Open VSX. The workflow is the deliberate, newer decision and is left unchanged; only the stale documentation was corrected.

## [0.1.46] - 2026-09-12

### Fixed

- **VSIX packaging no longer picks up the local `.commandcode/` directory.** `.commandcode/**` was missing from the agent-config exclusion list in `.vscodeignore`, so locally built VSIX packages contained `extension/.commandcode/taste/taste.md` (confirmed in the 0.1.45 artifact). The directory is untracked and synced from the Mac, so CI-built packages were unaffected — only local artifacts were polluted.

## [0.1.45] - 2026-09-12

### Fixed

- **`bun run package:vsix` no longer fails with `npm error code ELSPROBLEMS`.** `vsce` detected dependencies with `npm list --production`, which reported leftover packages in `node_modules` (e.g. `uuid`, `@isaacs/cliui`, `jackspeak` from the 2026-08-30 dependency set) as extraneous and aborted packaging. This extension has no runtime dependencies and `.vscodeignore` already excludes `node_modules/**`, so packaging now passes `--no-dependencies` and produces the identical VSIX regardless of the state of the local `node_modules` — matching CI, which installs cleanly with `bun install --ignore-scripts`.

## [0.1.44] - 2026-08-22

### Added

- **New models from the Zen API**: Muse Spark 1.2 Contributor Free (Responses API route, contributor variant — request data may be used for upstream model training) and X Preview F Free (unnamed preview model; tools / vision / reasoning verified live).
- **X Preview F Free added to `REASONING_CONTENT_WORKAROUND_MODELS`** (emits `reasoning_content`) and **Muse Spark 1.2 Contributor Free added to `THINKING_MODELS`**.

### Fixed

- **Smoke test script now reads `ZEN_MODEL_CATALOG` directly** instead of maintaining a duplicate hardcoded list, and sends correct Responses API payloads (`input` / `max_output_tokens`) so all live models can be verified.
- **VSIX packaging**: excluded agent-config files/directories (`.claude/`, `.gemini/`, `.codebuddy/`, `.kiro/`, `.qoder/`, `GEMINI.md`, etc.) and the local `.bun-cache/` (815 files / 15.6 MB) from the package; the VSIX is now ~70 KB with 28 files instead of hundreds of files.

### Removed

- **Removed 39 models now disabled on the Zen API** (verified via live probes returning "Model is disabled"): all Claude models (Fable 5, Haiku 4.5, Sonnet 4/4.5/4.6/5, Opus 4.5–4.8/5), Gemini 3.1 Pro / 3.5 Flash, GPT 5 / 5.1 series / 5.2 series / 5.3 Codex / Spark / 5.4 series / 5.5 / 5.5 Pro, GLM 5 / 5.1, Kimi K2.5 / K2.6 / K2.7 Code, MiniMax M2.5 / M2.7, Qwen3.5 Plus / Qwen3.6 Plus. The Anthropic Messages conversion path is retained in the codebase for when Anthropic-format models return.

## [0.1.43] - 2026-08-15

### Added

- **New models from the Zen API**: Gemini 3.7 Flash, Grok 4.6, Muse Spark 1.2, Hy3 Free, Nemotron 3.5 Lightning Free.
- **Grok 4.5 / Grok Build 0.1 moved to the Responses API route** and **Qwen3.6 Plus moved to the Anthropic Messages API** to match the current Zen API endpoints (`/responses` and `/messages` respectively).
- **Grok 4.5 / 4.6 and Muse Spark 1.2 are treated as thinking models** (`THINKING_MODELS`) for output budget purposes, matching the existing GPT 5.6 handling.

### Fixed

- **Formatting in provider.ts and tool-repair.ts.** Removed incorrectly formatted multi-line union type expressions that were introduced by a prior formatting pass.

### Changed

- **Replaced legacy tiktoken fallback test.** `utils-tiktoken-fallback.test.ts` attempted to mock `@dqbd/tiktoken`, which is no longer used (the extension now uses pure character-based estimation). Replaced with `utils-tokenizer.test.ts` that directly tests the current tokenizer implementation.

### Removed

- **Removed models no longer served by the Zen API**: Claude Opus 4.1 (deprecated 2026-08-05), Ling 3.0 Flash Free, North Mini Code Free.

## [0.1.42] - 2026-08-02

### Added

- **New models from the Zen API**: Claude Opus 5, Claude Sonnet 5, Gemini 3.6 Flash, Gemini 3.5 Flash Lite, GPT 5.6 Luna / Sol / Terra, Grok 4.5, Kimi K2.7 Code, Kimi K3, MiniMax M3, Ling 3.0 Flash Free, Laguna S 2.1 Free.
- **Removed deprecated models** no longer served by the Zen API: Qwen3.7 Max, Qwen3.7 Plus, Qwen3.6 Plus Free, MiniMax M3 Free, Nemotron 3 Super Free.
- **Dynamic reasoning-content workaround detection.** `REASONING_CONTENT_WORKAROUND_MODELS` now detects workaround-required models by ID pattern (all Kimi except K2.5, DeepSeek V4+) instead of a single hardcoded `kimi-k2.6` entry, so newly released reasoning models work correctly out of the box.
- **CJK-aware token estimation.** Japanese/Chinese/Korean and full-width characters are now counted as ~1 token each instead of the Latin ratio of 2 chars/token, preventing over-limit requests from slipping through for CJK-heavy conversations.
- **`max_completion_tokens` for thinking models.** OpenAI-format thinking models (Kimi, DeepSeek V4+) now receive `max_completion_tokens` (min 16K, capped at the model's declared max output) instead of `max_tokens`, so internal reasoning no longer eats the visible output budget. Retries step the reasoning effort down (xhigh → high → medium → low) and double the output budget when the model only reasoned without producing visible output.
- **Action announcement nudge.** When a model ends its turn by announcing an action ("テストを実行します。" / "I will run the tests.") without emitting the tool call, the extension silently replays the announcement and nudges the model to emit the announced tool call, keeping agentic loops from silently ending early.
- **Reasoning content history restoration.** Assistant message text is stripped of embedded reasoning blocks (HTML `<details data-reasoning>` / Markdown blockquote) and the reasoning content is cached in a bounded 50-entry LRU so follow-up turns send `reasoning_content` correctly for workaround models.
- **docs/models.md** documenting the full model catalog, capabilities, quirks, and how to add models.
- **`check-changelog` script** verifying package.json version matches CHANGELOG.md before packaging.

## [0.1.41] - 2026-06-27

### Added

- **Thinking Effort dropdown is now available for ALL models.** Previously only 6 reasoning models showed the Thinking Effort option. Now every model in the catalog (GPT, Claude, Gemini, GLM, DeepSeek, Kimi, Qwen, Grok, MiniMax, free models, etc.) has `supportsThinking` enabled.
- **Anthropic extended thinking support.** Claude models and other Anthropic-format models (qwen3.5-plus, qwen3.7-max, qwen3.7-plus) now pass the `thinking` parameter with a proportional `budget_tokens` when Thinking Effort is set (low=20%, medium=40%, high=60%, xhigh=80% of max_tokens).

## [0.1.40] - 2026-06-27

### Added

- **Added Thinking Effort dropdown for reasoning models.** GLM-5, GLM-5.1, GLM-5.2, DeepSeek V4 Pro, DeepSeek V4 Flash, Kimi K2.5, Kimi K2.6, and Qwen3.6 Plus now show a "Thinking Effort" dropdown (Default / Max / High / Medium / Low) in the model picker via `configurationSchema`. The selected effort is sent as `reasoning_effort` in the API request.

## [0.1.37] - 2026-05-01

### Fixed

- Restored `max_tokens` for reasoning/thinking models using the full declared `maxOutput` budget (e.g. 262144 for Kimi K2.6) instead of the 65536 default cap. The v0.1.36 approach of omitting `max_tokens` entirely caused reasoning models to consume their entire output budget on internal thinking, leaving zero visible text in the response.
- Added a user-visible fallback message when a reasoning model produces internal thinking but no visible output.

## [0.1.36] - 2026-04-30

### Fixed

- Stopped sending `max_tokens` to reasoning/thinking models (`kimi-k2.6`) — the API self-regulates output budget and an explicit cap causes premature mid-response stops.
- Added streaming retry loop (3 attempts) with mid-response stop detection and snapshot-based tool call deduplication to recover from transient generation failures.
- Skipped retry loop for reasoning models — retrying is pointless when `max_tokens` is omitted and the model self-regulates output.

### Performance

- Cached tiktoken encoding object across all `estimateTokens()` calls instead of creating/freeing one per invocation.
- Compressed provider identity guidance from 6 lines to 1 line and tool-use grounding guidance from 12 rules to 4 rules, reducing system prompt token overhead.
- Reduced context window safety margin from 3% to 1% (min 2048 → was 1024), freeing more usable context headroom.

### Added

- Reasoning model minimum output budget constant (16384 tokens) for context window calculations, ensuring thinking models have guaranteed output headroom.

## [0.1.35] - 2026-04-30

### Performance

- Pre-compiled 4 regex patterns at module level in `tool-repair.ts` with early-exit booleans to skip redundant context extraction.
- Added balanced-braces preflight check before JSON.parse in OpenAI streaming tool call assembly, eliminating parse exceptions on incomplete arguments.
- Replaced per-character regex whitespace skip in `tool-parser.ts` with single `slice().match(/^\s*/)`.
- Replaced 9 separate `indexOf()` token searches in `tool-parser.ts` with a single pre-compiled regex pass (`RE_START_TOKENS`).
- Pre-compiled regex patterns (`RE_BASE64`, `RE_CONTROL_CHARS`) and reused `TextDecoder` singleton in `message-parts.ts`.
- Added WeakMap-based canonical tool call key cache in `tool-repair.ts` to avoid repeated `JSON.stringify` during deduplication.
- Skipped tiktoken for CJK-prefixed models (kimi, qwen, glm, hy3, ling) — char-based fallback is more accurate and faster.

### Added

- Image token estimation (1000 tokens/image) in `estimateMessagesTokens()` for more accurate context window accounting.
- SSE streaming 60-second timeout with `clearTimeout` cleanup to prevent indefinite hangs when the server stops sending data.
- Identity and tool-use grounding guidance now applied to ALL models, not just DeepSeek.
- Schema-enriched tool descriptions also applied to Anthropic API format.

## [0.1.34] - 2026-04-29

### Changed

- Improved token estimation for CJK-optimized models (kimi, qwen, glm, hy3, ling) by using a more conservative character-based fallback ratio (0.8 instead of 2.0), reducing 3x underestimation of Chinese text tokens.
- Replaced the fixed 4096-token context window safety margin with a percentage-based calculation (3% of context window, min 1024, max 8192), giving small models more usable context and large models sufficient buffer.
- Pre-compiled 15 regex patterns at module level in `tool-parser.ts` to eliminate per-chunk recompilation overhead during SSE streaming.
- Moved the reasoning_content workaround flag into the model catalog (`needsReasoningContentWorkaround`) instead of a separate Set, making per-model configuration more discoverable and maintainable.

### Added

- VCR-style streaming tests (`tests/streaming-vcr.test.ts`): 13 tests covering Anthropic SSE event parsing, OpenAI tool call delta chunking, and all pseudo tool-call formats (JSON-fenced, compact XML, tool_sep, legacy tokens).
- Smoke test script (`scripts/smoke.ts`): `bun run smoke` verifies all Zen models respond correctly. Filter with `--model <id>` and enable verbose output with `--verbose`.

### Removed

- Deleted 10 stale `.vsix` build artifacts from the repository root (already covered by `.gitignore`).

## [0.1.33] - 2026-04-28

### Fixed

- Parsed no-tool-model pseudo tool calls that encode arguments with `tool_sep`, `arg_key`, and `arg_value` markers instead of JSON or XML attributes.
- Recovered multiple `read_file` calls from a single `<tool_calls>` wrapper even when some argument value tags are malformed, preventing raw pseudo-tool blocks from leaking into chat.

## [0.1.32] - 2026-04-28

### Fixed

- Repaired malformed `runSubagent` outputs that omit `agentName` by inferring the intended subagent from the assistant's surrounding text.
- Restored `Explore` subagent invocations for no-tool-model workspace summary requests that were otherwise falling back to a generic subagent run.

## [0.1.31] - 2026-04-28

### Fixed

- Repaired malformed `runSubagent` outputs that omit `prompt` by falling back to the latest user request extracted from chat context.
- Stopped surfacing the invalid-tool fallback message for no-tool-model subagent requests when the task text can be recovered from the current chat turn.

## [0.1.30] - 2026-04-28

### Fixed

- Parsed fenced JSON pseudo tool calls that use legacy top-level fields like `agentName` and `argument` instead of nesting arguments under `parameters` or `args`.
- Recovered malformed no-tool-model `runSubagent` outputs that were previously rendered as a visible JSON code block in chat.

## [0.1.29] - 2026-04-28

### Fixed

- Parsed nested generic `<tool_call>` marker chains from no-tool models such as Hy3 Preview Free, so visible `<tool_calls>` wrappers no longer leak into chat transcripts for malformed `runSubagent` outputs.
- Accepted legacy `runSubagent` payloads that use `input` instead of `prompt` and repaired them into a valid subagent invocation.

## [0.1.28] - 2026-04-28

### Fixed

- Parsed malformed XML-like `runSubagent` outputs from no-tool models such as Hy3 Preview Free, including legacy `name` / `argument` / `argumentHint` fields.
- Accepted broken pseudo-XML blocks that close with the tool name instead of `</tool_call>` and still recovered the intended tool invocation.

## [0.1.27] - 2026-04-28

### Fixed

- Parsed compact XML-style pseudo tool calls such as `<tool_call>read_file path="..."</tool_call>` into real tool invocations for no-tool models like Hy3 Preview Free.
- Kept local tool schemas available for argument repair and validation even when tool definitions are stripped from upstream API requests for no-tool models.
- Stopped reusing the active editor selection range when a repaired `read_file` call explicitly targets a different file.

## [0.1.26] - 2026-04-28

### Fixed

- Restored OpenAI-stream responses when a model ends on an incomplete embedded tool block or fenced JSON snippet by flushing the unresolved tail as literal text instead of dropping the entire reply.

## [0.1.25] - 2026-04-28

### Fixed

- Parsed fenced JSON pseudo tool-call blocks into real tool invocations for no-tool models such as Hy3 Preview Free, so raw `read_file` payloads no longer leak into the chat transcript.

## [0.1.24] - 2026-04-28

### Changed

- Removed startup-time `/models` discovery and now use the bundled `FALLBACK_MODELS` list as the single source of truth for selectable models.
- Unified vision/image analysis requests with the shared chat completion request path, including retries, user-agent propagation, and explicit empty-response errors.
- Stopped fabricating placeholder tool search queries when required arguments are missing; invalid tool calls now surface the missing arguments instead.
- Split the previous monolithic `utils.ts` responsibilities into focused conversion and tokenizer modules.
- Pinned `@types/vscode` to the supported VS Code API baseline and pinned the CI Bun runtime.
- Added VSIX packaging to CI so marketplace packaging regressions are caught before release.

## [0.1.23] - 2026-04-27

### Added

- Added Medium thinking variant for DeepSeek V4 Pro and DeepSeek V4 Flash, matching the full set available in OpenCode Go CLI (Default, Low, Medium, High, Max).

## [0.1.19] - 2026-04-27

### Added

- Added thinking mode variants for DeepSeek V4 Pro and DeepSeek V4 Flash: (Max Thinking), (High Thinking), (Low Thinking).
- Thinking variants appear as separate entries in the model picker, similar to native Copilot Chat models.
- Each variant sends the `reasoning_effort` parameter to the target model.

## [0.1.16] - 2026-04-26

### Changed

- Refactored monolithic provider.ts into focused modules: tool-parser, tool-repair, guidance, streaming/openai, streaming/anthropic.
- Improved token estimation with model-aware tiktoken-based tokenizer (fallback to char-based heuristic).
- Parallelized image analysis with Promise.all for multi-image messages.

### Fixed

- Added debugLog to previously silent error catch blocks across streaming modules.
- Replaced `require()` with ES import for package.json, removed unused imports.
- Tightened TypeScript types, eliminated `no-explicit-any` warnings in source files.

## [0.1.15] - 2026-04-26

### Fixed

- Improved tool grounding for non-DeepSeek models so workspace inspections are less likely to fail on missing `read_file` arguments.
- Added stronger `read_file` argument repair and editor-context fallback handling to reduce empty tool-call crashes.

## [0.1.14] - 2026-04-26

### Fixed

- Improved Kimi / API handling of `HTTP 429 Too Many Requests` by honoring server-provided `Retry-After` headers regardless of absolute length, and increasing chat completion retry limits.
- Automatically repair `grep_search` and `file_search` arguments (`query`, `isRegexp` etc.) before dispatch to VS Code Copilot agent handlers, preventing random crashes when the model hallucinates missing required tool inputs.
- Converted residual `console.warn` usage to `debugLog` to avoid console spam in production paths.

## [0.1.13] - 2026-04-26

### Changed

- Improved DeepSeek V4 Pro / V4 Flash tool-use grounding so workspace and file summaries stay tied to actual tool outputs.
- Routed DeepSeek tool-enabled chats through the OpenAI-compatible chat completions path with explicit automatic tool choice.

### Fixed

- Preserved DeepSeek reasoning-content placeholders for tool-call history to avoid thinking-mode request failures.
- Reduced DeepSeek tool-use roleplay by reinforcing evidence-based guidance for latest-file and workspace claims.

## [0.1.12] - 2026-04-26

### Added

- Added `--json` output mode to the DeepSeek comparison helper so upstream identity checks can be saved directly as machine-readable logs.
- Added a `bun run repro:compare:json` shortcut for the default DeepSeek vs Kimi comparison pair.

## [0.1.11] - 2026-04-26

### Added

- Added side-by-side model comparison support to the DeepSeek reproduction script so the same prompt can be sent to DeepSeek and reference models in one run.

### Changed

- Added a `bun run repro:compare` helper and expanded README troubleshooting guidance for upstream model identity checks.

## [0.1.10] - 2026-04-26

### Changed

- Removed verbose DeepSeek investigation logs from the Anthropic `/messages` path after the streaming fix was validated.
- Added a `bun run repro:deepseek` helper script and README troubleshooting steps to verify directly whether OpenCode Go routes `deepseek-v4-flash` to an unexpected upstream model.

## [0.1.9] - 2026-04-26

### Fixed

- DeepSeek V4 Pro / V4 Flash: accept raw JSON event lines on the `/messages` streaming endpoint in addition to standard `data:` SSE lines. This fixes cases where the model produced a valid response but VS Code showed "Sorry, no response was returned".

## [0.1.8] - 2026-04-26

### Removed

- Removed the **Refresh Models** command (`opencode-go.refreshModels`). OpenCode Go does not provide a `/models` endpoint, so the command always failed. The built-in `FALLBACK_MODELS` list is now the sole source of model information.

## [0.1.7] - 2026-04-26

### Fixed

- DeepSeek V4 Pro / V4 Flash: use OpenAI-format tool definitions (`convertTools`) instead of Anthropic format (`convertToolsToAnthropic`) when calling the `/messages` endpoint. The DeepSeek proxy expects `tools[].function.name` rather than `tools[].name`.

## [0.1.6] - 2026-04-26

### Fixed

- Changed DeepSeek V4 Pro and V4 Flash to use Anthropic Messages API (`/zen/go/v1/messages`) instead of OpenAI format, matching the official OpenCode Go API documentation.
- Improved Refresh Models error message to clarify that OpenCode Go does not provide a models list endpoint.

## [0.1.5] - 2026-04-26

### Fixed

- Set `supportsVision: false` for DeepSeek V4 Pro and V4 Flash (these models do not accept `image_url` input).

## [0.1.2] - 2026-04-24

### Added

- Automated CI with GitHub Actions (lint → compile → test).
- ESLint + Prettier configuration with lint/format scripts.
- Comprehensive test suites for MCP client and tool registration.
- HTTP retry logic with exponential backoff and `Retry-After` header support.

### Changed

- Unified `BASE_URL` and `EXTENSION_VERSION` into `src/constants.ts`.
- Centralized debug logging into `src/output-channel.ts`.
- Pinned `@vscode/vsce` as devDependency for reproducible packaging.

### Fixed

- `fetchWithRetry` now handles HTTP 429/502/503/504 in addition to network errors.
- User-Agent version now matches `package.json` dynamically.

## [0.1.0] - 2026-04-24

### Added

- Initial release.
- Support for 12 OpenCode Go models:
  - GLM-5, GLM-5.1
  - Kimi K2.5, Kimi K2.6 (fixed temperature = 1 per provider requirements)
  - MiMo-V2-Pro, MiMo-V2-Omni, MiMo-V2.5-Pro, MiMo-V2.5
  - MiniMax M2.5, MiniMax M2.7 (via Anthropic Messages API)
  - Qwen3.5 Plus, Qwen3.6 Plus
- OpenAI-compatible streaming chat (`POST /chat/completions`) for most models.
- Anthropic Messages API streaming (`POST /messages`) for MiniMax M2.5 / M2.7.
- Tool calling (function calling) support for all models.
- Vision / image input support:
  - Native vision for Kimi K2.x, MiMo-V2-Omni, MiMo-V2.5-Pro, MiMo-V2.5, Qwen3.x.
  - Automatic routing to `mimo-v2-omni` when a non-vision model receives an image.
  - OCR text-extraction fallback via `OcGoMcpClient` when no vision model is available.
- `opencode_go_analyze_image` Language Model Tool for direct image analysis from the chat UI.
- Secure API key storage via VS Code `SecretStorage` (`opencode-go.apiKey`).
- Commands:
  - **OpenCode Go: Manage OpenCode Go API Key** — set or clear the API key.
  - **OpenCode Go: Refresh Models** — fetch the current model list from the API.
  - **OpenCode Go: Toggle Debug Logging** — write verbose request logs to the Output panel.
  - **OpenCode Go: Open Debug Log** — reveal the Output panel for the extension.
- Dynamic model list refresh on startup; falls back to the built-in `FALLBACK_MODELS` list when the API is unreachable.
- Text-embedded tool call parsing (`<|tool_call_begin|>…<|tool_call_end|>`) for models that embed tool calls in the response text.
- Tool argument repair heuristics for `read_file` and `list_dir` tools (auto-fills `filePath`, `path`, line ranges from context).
