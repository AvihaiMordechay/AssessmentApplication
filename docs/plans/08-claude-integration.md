# Phase 8 — Claude integration

## 1. Objective and scope

Add one backend service that every test and the final report use to talk to Claude. It stores history, builds an allow-listed context, applies a versioned instruction template, and handles failure without losing the therapist's draft.

This phase includes:

- the Anthropic client, server-side only
- conversation create, send, and read
- template storage and seed placeholders
- context builders for each `AiConversationPurpose`
- structured replies where a test expects a conclusion and, for Bender, a suggested score
- timeouts, retry, rate-limit handling, and token accounting
- the shared conversation screen shell

This phase does not rewrite the test forms. Those forms call these routes. It does not calculate Wechsler scores. It does not fill missing manuals with invented rules.

## 2. Specification requirements

- Spec §6.1 through §6.5: Claude assists, the therapist decides, two families of conversation (test and report), history is resent, context depends on the type, fixed instructions and a fixed output structure.
- Spec §5.10 and §5.11 screens.
- Spec §9.1 progress for a long AI call. Spec §9.2 a clear error and a retry.
- Spec §9.3 and §9.4: the API key stays on the server, and only the information needed for the action is sent.
- Figma screens 10 and 11: history, composer, disclaimer, conclusion or report editor, autosave, typing state.
- Per-test context rules in the phase 7 plans and the report rules in [09-diagnostic-report.md](09-diagnostic-report.md).

## 3. Prerequisites and dependencies

- Phase 2 AI tables.
- Phase 3 session.
- Phase 6 mutability and lock helpers.
- Context builders need the test detail services from phase 7 and the report service from phase 9. Implement the builders behind interfaces. Ship the test builders with the test phases if those phases land together. This phase can merge first with fake context fixtures and the real builders registered immediately after. The definition of done requires the real HTP, Bender, Wechsler, CAT/TAT, Rorschach, and report builders to be registered before the phase is called complete. Build order in the master plan puts this phase before the test screens, so the endpoints and the screen exist first, and each test phase registers its builder as it lands. Treat "all builders registered" as the end of phase 7 plus the report builder in phase 9. This phase is complete when a new purpose can be added by registering a builder and a template, and when at least one purpose works end to end against a fake Claude client.

Recommended sequence: this phase's core, then each test registers a builder, then phase 9 registers the report builder.

## 4. Architecture and design decisions

**Decision.** Only `AiModule` imports the Anthropic SDK. No other module receives the API key.

**Decision.** Model id comes from `ANTHROPIC_MODEL`. The default in `.env.example` is a current Claude Sonnet model id on the day of implementation, written in the example file and easy to change. Do not scatter the model string through prompts.

**Decision.** A conversation is created for a purpose, a patient, and the foreign keys required by phase 2. Sending a message appends the user row, calls Claude with the template plus the rebuilt context plus all stored messages, and appends the assistant row. The sequence numbers are contiguous.

**Decision.** The system prompt is the active `AiInstructionTemplate` for that purpose. It is not stored again on every message. The conversation records `templateId`. History sent to Claude is the message rows only, plus a fresh context block. Rebuild context on every send so a corrected story or score is visible. Do not freeze the first context forever.

**Decision.** Context builders return a structure `{ textParts: string[], images: { mediaType, bytes }[] }`. The service turns that into the API request. Builders must not call Claude. Each builder's allow-list is the one in the matching test plan. A unit test locks that allow-list.

**Decision.** Assistant output for test conclusions is JSON: `{ "conclusionHtml": "<p>…</p>", "proposedScore": null }`. Bender copy and recall may set `proposedScore` to an integer 0–4. Every other purpose must leave it null. The report purpose returns `{ "sections": [{ "sectionKey", "bodyHtml" }] }` for all seven keys. If the model returns prose instead of JSON, store the raw assistant text as a message and surface `422` `AI_RESPONSE_UNPARSEABLE` to the client without writing conclusions. The therapist can send a follow-up. The instruction template asks for JSON only.

**Decision.** The application sanitizes `conclusionHtml` and section HTML with the phase 5 allow-list before saving a therapist-approved value. The raw model HTML is stored in the assistant message so history is intact, and the approved field gets the sanitized copy only when the therapist saves. Navigating back without save does not overwrite the approved conclusion. The on-screen editor shows the latest proposal and the saved value. Recommendation: the editor loads the saved conclusion if one exists, and a button applies the latest proposal into the editor. That matches "the therapist decides."

**Decision.** Timeouts: 60 seconds for a text call, 120 seconds when images are attached. One retry on HTTP 429 and on 529, with backoff from the `retry-after` header or 2 seconds, then 4 seconds. Do not retry a timeout automatically, because the model may have done the work. The client shows a retry button which resends the same user message only if no assistant row was stored. If the assistant row exists, reload history instead of calling Claude again.

**Decision.** Token columns on `AiMessage` store the usage object from the response. A conversation summary endpoint returns the sum so an operator can see cost drivers. No budget hard-stop in v1. Log the totals. Recommendation: if a single request's estimated input exceeds 150_000 tokens, refuse with `422` `CONTEXT_TOO_LARGE` before calling Claude. The estimate counts characters divided by 4 plus a fixed per-image allowance documented in code. This is a guard, not a bill.

**Decision.** Images are loaded from the storage port at request time and sent as image content blocks. They are not copied into `AiMessage`.

**Decision.** Placeholder templates are seeded for every purpose. Each placeholder states the assistant's role, the missing-manual fact where relevant, the JSON shape, and the rule that the therapist makes the decision. Placeholders are active so development can run. They are not clinical protocols. The README says a clinician must replace them before production.

**Recommendation.** Use the official Anthropic TypeScript SDK. Keep the wrapper small enough to fake in tests.

## 5. Implementation tasks

1. Add `AiModule`, the SDK wrapper, and env validation for `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL`. The key is required only when a real call is made. Tests inject a fake.
2. Seed placeholder templates. The partial unique index from phase 2 allows one active version. New versions are inserted inactive until an operator activates them. Provide `activateTemplate(purpose, version)` as a script, not as an open API.
3. Implement create, list messages, and send.
4. Implement the context registry and one reference builder, HTP images, plus a fake builder used in tests.
5. Implement JSON parsing, sanitizing on explicit apply/save, and the unparseable path.
6. Implement timeout, single retry, and token persistence.
7. Build the conversation shell in section 9, parameterized by purpose so screen 10 and screen 11 share it. The report editor region is filled by phase 9.
8. Add the allow-list tests for the reference builder and a contract test that Wechsler context has no norm-table text.
9. Document cost logging and the instruction to replace templates.

## 6. Expected files and modules

```text
Server/src/ai/ai.module.ts
Server/src/ai/ai.controller.ts
Server/src/ai/ai.service.ts
Server/src/ai/anthropic.client.ts
Server/src/ai/context-registry.ts
Server/src/ai/template.seed.ts
Server/src/ai/response-parser.ts
Client/src/ai/ConversationPage.tsx
Client/src/ai/ConclusionEditor.tsx
Shared/src/ai.ts
```

Test modules register builders in their own providers. The report module will do the same.

## 7. API contracts

Lock required. Tests must be mutable for test purposes, except reading history, which is allowed while a report is locked so the therapist can look back. Sending is rejected with `409` `TESTS_LOCKED_BY_REPORT` for test purposes while a report exists, and with `409` `REPORT_LOCKED` for `FINAL_REPORT` while the report is locked.

### `POST /api/v1/patients/:patientId/conversations`

Body `{ "purpose", "patientTestId", "catTatStoryId" }` with the ids required by the purpose. Success `201` with `{ "id", "purpose", "messages": [] }`. If an open conversation for that purpose and target already exists, return it with `200` instead of creating a second one. One conversation per purpose per target.

### `GET /api/v1/patients/:patientId/conversations/:conversationId`

Returns purpose, template version, messages `{ sequence, role, content, createdAt }`, and `usage: { inputTokens, outputTokens }`.

### `POST /api/v1/patients/:patientId/conversations/:conversationId/messages`

Body `{ "content": "…" }`. Content is required, 1 to 8_000 characters. This route is only for therapist follow-ups. The first draft uses the start route below.

### `POST /api/v1/patients/:patientId/conversations/:conversationId/start`

No body. Allowed once, when there are zero messages. This is the first visit described in spec §5.10 and §5.11. The service stores a synthetic user turn whose content is `[start]`, then the assistant reply. Success `200` with the assistant message and `proposal`. `409` `CONVERSATION_ALREADY_STARTED` afterward.

`proposal` is the parsed JSON or null when parsing fails. On parse failure the message is still stored and `code` is not an HTTP error if the call itself succeeded. Return `200` with `proposal: null` and `warning: "AI_RESPONSE_UNPARSEABLE"`. The therapist sees the raw reply in the transcript and can ask for JSON again.

HTTP errors from Claude after the retry is exhausted: `502` `AI_UPSTREAM_ERROR`. Timeout: `504` `AI_TIMEOUT`. Context guard: `422` `CONTEXT_TOO_LARGE`. Rate limit still failing: `429` `AI_RATE_LIMITED`.

Wechsler-specific `409` `SCORES_NOT_CALCULATED` is thrown by that builder before the client is called.

### Apply proposal

Applying a proposal is not an AI route. Test modules save conclusions through their own PUT routes. The client copies `proposal.conclusionHtml` into the editor and the therapist saves. This phase does not write `HtpTest` or other detail tables.

## 8. Data model

`AiInstructionTemplate`, `AiConversation`, and `AiMessage` from phase 2.

Seed one active version `1` per purpose. Body length is whatever the placeholder needs. Do not attach patient data to the template.

`inputTokens` and `outputTokens` are null on user messages and filled on assistant messages.

## 9. UI behavior

Figma screen 10 for tests and screen 11 for the report. Shared shell:

- Header with the purpose label and the case id. Test example: הקשר: וכסלר WISC-V · נבדק #1047. Use the catalog name and the real id.
- Transcript of user and assistant messages, timestamps, and a typing state while the request runs.
- Composer. Enter sends. Shift+Enter inserts a newline, as on screen 11.
- Disclaimer: ה־AI מסייע בניסוח בלבד. האחריות המקצועית נשארת בידי המטפל/ת.
- The other pane is the conclusion editor for tests, with save and back. Screen 11's chapter pane is phase 9's component plugged into the same shell.
- Quick prompts on the report screen only, owned by phase 9.
- Spec §5.10 says the conversation is on the left and the conclusion on the right. Implement that physical placement, then check it against the Make file in the UI pass. RTL does not swap those two panes unless the file clearly does.
- First visit calls `start` and shows a progress line. Later visits load history and do not call Claude until the therapist sends.
- Errors: timeout, rate limit, and unparseable reply have distinct Hebrew messages and a retry control where section 4 allows it.
- Autosave covers the editor's local draft in the save endpoint of the owning module, debounced. The transcript itself is saved by the send endpoint immediately.
- A line under the composer can show cumulative tokens for the conversation in a quiet style for the operator. Recommendation: hide token counts from the clinical UI and keep them on the API only. The Figma screen does not show tokens.

Figma's "attach source" control is not specified. Do not add attachments in this phase. Extra clinical text belongs in the test note, which is already in context.

## 10. Security and privacy

- `ANTHROPIC_API_KEY` is only in the server environment or Secrets Manager.
- Outgoing requests are built from builders. A code review checklist item: no builder spreads the whole patient row.
- Logs: conversation id, purpose, latency, status, token counts. Never message content, image bytes, or the API key.
- Test fixtures use "synthetic" sentences and generated images.
- The start-of-request context includes the case id because the therapist sees it. It does not include a name, because the system has no name field. The prompt tells the model not to invent one.
- Retries must not duplicate an assistant message. The send path stores the user message in a transaction first, calls Claude, then stores the assistant message. A crash between them leaves a user message without a reply. Retry from the client calls send only when the last message is not already the same user text with a following assistant message. The service returns the existing pair if the last user content equals the new content and an assistant message already follows it. That makes the retry safe.

## 11. Testing strategy

- Fake client: start stores one user marker and one assistant message, and the second start returns `409`.
- History order follows `sequence`.
- A 429 then a success stores one assistant message, not two.
- A timeout stores the user message, returns `504`, and a retry with the same content calls the client once more only if no assistant message exists.
- Unparseable prose returns `proposal: null` and does not call a test repository's save method. Assert the fake detail repository was not called.
- HTP image builder fixture includes the image marker and excludes the story "synthetic story".
- Wechsler builder refuses when composites are empty and does not call the client.
- Bender proposal `9` fails the phase 7 range check when applied. This phase's parser accepts only 0–4 and otherwise sets `proposedScore` null and adds a warning.
- Report parser requires all seven section keys. A missing key yields `proposal: null`.
- Token columns sum to the usage fixture.
- The Anthropic client test asserts the API key is read from config and is not present in the thrown error message.

No live Claude call in CI. A manually invoked script can send one synthetic prompt when a developer exports the key. It is not part of `npm test`.

## 12. Definition of done

- A test screen can create a conversation, start it, send a follow-up, reload, and see the same history.
- The API key is absent from the client bundle and from error responses.
- Context for the covered purposes follows the allow-lists, proven by unit tests.
- Timeouts and rate limits return the codes in section 7 and do not duplicate assistant rows.
- Placeholder templates are seeded and labeled as non-clinical.
- Wechsler cannot reach Claude without calculated scores.
- The conversation shell is Hebrew, RTL, and shows the disclaimer.
- Lint, typecheck, and these tests pass.

## 13. Risks and open decisions

- Placeholder prompts will produce poor clinical language. Production use waits on clinician-authored templates. The release checklist includes that item.
- Rebuilding context on every turn can change earlier assumptions. That is what we want when the therapist fixes a score. It can also surprise the model. The history still contains the earlier replies.
- Image payload size may hit the context guard on HTP plus background PDFs. Background document text is included; background document images are not re-sent as images. If text is huge, `CONTEXT_TOO_LARGE` is the failure mode. The therapist can shorten the approved extract.
- The 150_000 token guard is a recommendation. Adjust the constant if the chosen model’s real limit is lower.
- Figma's attach-source button is deferred.
- Cost hard limits are deferred. Token columns are the data needed to add them later.
