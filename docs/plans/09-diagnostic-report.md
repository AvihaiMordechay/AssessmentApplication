# Phase 9 — Final diagnostic report

## 1. Objective and scope

Let the therapist create a report after every selected test is complete, draft it with Claude inside seven fixed chapters, edit it, sign it, unlock it, and export a PDF.

This phase includes the report screen, the report conversation pane, signing, unlocking, draft watermarking, and deletion of an unsigned report so tests can be edited again.

It does not add an eighth chapter, a second stored version, or a legally qualified electronic signature.

## 2. Specification requirements

- Spec §3.4.1 through §3.4.7.
- Spec §4.4 and §4.5.
- Spec §5.9 and §5.11.
- Spec §6.4 report context: background, documents, test data, scores, and conclusions, plus the report conversation history.
- Figma screens 09 and 11 for the seven chapters, the locked state, export, and unlock.
- Master plan sections 6.3 and 7. Export of a draft is watermarked. Unlock does not reopen tests. One report row is replaced in place on re-sign.

## 3. Prerequisites and dependencies

- Phase 6 completion rule: every `PatientTest` is `COMPLETED`, and `assertTestsMutable`.
- Phase 7 data available to the report context builder: HTP conclusions, Bender scores and conclusions, Wechsler JSON, CAT/TAT stories and conclusions, Rorschach text, scores, and conclusion, plus background narrative and approved document text.
- Phase 8 conversation shell, `FINAL_REPORT` purpose, and the seven-section JSON parser.
- Phase 4 lock and audit table.
- A case with no selected tests cannot open a report. "All tests complete" over an empty set is not enough. Require at least one test. Spec §4.4 assumes tests were selected.

## 4. Architecture and design decisions

**Decision.** `POST /api/v1/patients/:id/report` creates the row and seven empty sections only when every selected test is `COMPLETED` and no report exists. It sets `processStatus` to `REPORT_IN_PROGRESS`. It does not call Claude. The first Claude call is `start` on the report conversation, from screen 11.

**Decision.** Chapter bodies are sanitized HTML in `ReportSection.bodyHtml`. The editor can save one section or all sections. Autosave is per section, debounced.

**Decision.** Sign sets `status` `LOCKED`, `signedAt`, `signedById`, patient `processStatus` `LOCKED`, and writes `AuditEvent` `REPORT_SIGNED`. Sign is rejected if any section body is empty, with `422` `REPORT_INCOMPLETE`. Sign requires the edit lock.

**Decision.** Unlock from `LOCKED` sets the report and the patient back to draft / `REPORT_IN_PROGRESS`, clears `signedAt` and `signedById`, and writes `REPORT_UNLOCKED`. It does not delete sections or the conversation. Tests stay frozen because the report row still exists.

**Decision.** `DELETE` of a report is allowed only while it is unsigned. It deletes the report, sections, and the `FINAL_REPORT` conversation, and returns the patient to `READY_FOR_REPORT`. Tests become mutable again through the existing helper. A locked report returns `409` `REPORT_LOCKED`. Whether a signed report may be discarded is the open decision in the master plan. Until it is accepted, do not offer that path.

**Decision.** PDF export is available for both draft and locked reports. The draft PDF draws the Hebrew word טיוטה across each page. The locked PDF does not. Export does not change status. The PDF is generated on the server with headless Chromium from a print HTML document that uses `dir="rtl"` and a Hebrew-capable font bundled with the server. Recommendation: Noto Sans Hebrew, which is licensed for embedding. Do not screenshot the live app.

**Decision.** Re-signing overwrites `signedAt` and `signedById` on the same row. Previous signature metadata is not kept, except the unlock and sign audit events, which store ids and timestamps but not the chapter text.

**Decision.** Report context includes, for each test, the catalog name, status, score label, and the approved conclusions and structured scores defined in that test's plan. It includes approved background document text, not the original file bytes. It includes age, gender, birth year, and narrative. It excludes AI transcripts from the test conversations, so a discarded suggestion is not silently revived. The report conversation's own messages are included as history by phase 8.

**Recommendation.** Quick prompts on screen 11 are short user messages the client sends through the normal message endpoint: קצרי את הסיכום, בדקי עקביות בין הפרקים, נסחי המלצות לבית הספר. They are not a separate API. The third one asks the model to write recommendations from material already in context. It does not add facts.

## 5. Implementation tasks

1. Add `ReportsModule` with create, get, patch section, sign, unlock, delete, and export.
2. Register the `FINAL_REPORT` context builder in the phase 8 registry.
3. On create, insert seven sections with the positions and Hebrew titles from the master plan.
4. Enforce the completion gate and the non-empty test list.
5. Implement sign, unlock, and unsigned delete with audit rows.
6. Build the print HTML and the Chromium export. Set a navigation timeout of 30 seconds. Fail with `502` `PDF_EXPORT_FAILED` and leave the report unchanged.
7. Build screen 09 and plug the chapter editor into the conversation shell for screen 11.
8. Enable the report card on the patient record only when the gate would succeed or a report already exists.
9. When tests are frozen, the test list from phase 6 already explains why. Add the unsigned-report delete action on the report screen, with confirmation that test editing will be possible again and the draft text will be deleted.
10. Tests in section 11, including a PDF snapshot test that the draft output contains טיוטה and the locked output does not. Comparing extracted PDF text is enough. Do not compare pixels.

## 6. Expected files and modules

```text
Server/src/reports/reports.module.ts
Server/src/reports/reports.controller.ts
Server/src/reports/reports.service.ts
Server/src/reports/report-context.builder.ts
Server/src/reports/report-pdf.service.ts
Server/src/reports/templates/report-print.html
Client/src/reports/ReportPage.tsx
Client/src/reports/ReportEditor.tsx
Client/src/reports/SignDialog.tsx
Shared/src/report.ts
```

The conversation route for the report reuses phase 8. The client route is `/patients/:id/report` and `/patients/:id/report/ai`.

## 7. API contracts

Lock required for every route. CSRF header on writes.

### `POST /api/v1/patients/:patientId/report`

Success `201` with the report resource. `409` `TESTS_INCOMPLETE` when any test is not `COMPLETED` or none are selected. `409` `REPORT_EXISTS` when a row exists.

### `GET /api/v1/patients/:patientId/report`

`200` with `{ id, status, signedAt, signedByName, sections: [{ sectionKey, titleHe, position, bodyHtml }] }`. `404` `REPORT_NOT_FOUND` when the therapist has not created one. The patient record uses this 404 to decide which empty state to show.

### `PATCH /api/v1/patients/:patientId/report/sections/:sectionKey`

Body `{ "bodyHtml": "<p>…</p>" }`. `409` `REPORT_LOCKED` when signed. Success `200` with that section after sanitizing. Empty string is allowed while drafting and blocks sign.

### `POST /api/v1/patients/:patientId/report/sign`

No body. Success `200` with the locked report. `422` `REPORT_INCOMPLETE` when a section is empty. `409` `REPORT_LOCKED` if it is already locked. The client should hide the button in that case anyway.

### `POST /api/v1/patients/:patientId/report/unlock`

Success `200` with status `DRAFT`. `409` `REPORT_NOT_LOCKED` when it is already a draft.

### `DELETE /api/v1/patients/:patientId/report`

Success `204` for an unsigned report. `409` `REPORT_LOCKED` when signed.

### `GET /api/v1/patients/:patientId/report/export.pdf`

Returns `application/pdf` as an attachment. Filename `report-{patientId}.pdf`, ASCII only. `404` when there is no report. Draft and locked both succeed.

Conversation routes are the phase 8 routes with purpose `FINAL_REPORT`.

## 8. Data model

`DiagnosticReport` and `ReportSection`. No version table.

Sign and unlock update the same report row. Audit events are the only history.

Patient `processStatus` changes are listed in section 4. Do not leave the patient in `READY_FOR_REPORT` after a report row exists.

## 9. UI behavior

### Report screen, Figma 09

- Title דוח אבחון, case id, status.
- When locked: banner האבחון חתום ונעול, signer name, date, buttons ביטול נעילה ועריכה and ייצוא PDF. Chapter text is read-only. The badge says נחתם. Do not implement a certificate or a cryptographic signature. The Figma words "נחתם דיגיטלית" can appear as design copy only if they stay decorative. Prefer נחתם so the UI does not imply a qualified signature. Note the difference from the mock in the UI checklist.
- When draft: chapters are editable, export is available, sign is available, AI button is available, and delete draft is available behind confirmation.
- Chapter list of the seven titles. Selecting a chapter scrolls to it or shows it in the editor. The mock shows one chapter at a time inside the AI screen and a full document on the locked screen. Follow that: screen 09 shows the full document, screen 11 edits one chapter beside the chat.
- Empty state before create: the patient record card says the report is available after all tests are complete. On the report route, if the gate fails, explain which tests are not `COMPLETED`. If the gate passes, show a button to start the report.
- Back returns to the patient record.

### AI screen, Figma 11

- Uses the phase 8 shell.
- Right pane, physically, is the chapter editor with the seven-item navigator, word count, and save.
- Left pane is the chat, including the three quick prompts.
- First start sends the full context and shows the proposal. Applying a proposal replaces editor contents for the returned sections and still requires save. The therapist can edit before save.
- A changed paragraph does not need a highlight color from the model. Figma's "updated paragraph" mark is optional. Recommendation: skip the highlight rather than asking the model to annotate HTML with a class we might strip.

Saving the report returns to screen 09 when the therapist uses the explicit save-and-back action. Autosave does not navigate.

## 10. Security and privacy

- PDF generation runs on the server. The HTML is built from sanitized sections only. No therapist-supplied HTML is rendered without the allow-list.
- Chromium runs with no network access if the launcher allows that flag, so a chapter cannot pull a remote image. Report HTML has no images in v1.
- Export requires the lock, same as reading the report.
- Logs: patient id, report id, sign, unlock, export success or failure, PDF byte length. Not chapter text.
- Audit rows do not store chapter text.
- The context builder's allow-list is tested. Test conversation transcripts are excluded on purpose.
- The watermark is part of the PDF content, not only a header the user can miss. Repeat it on every page.

## 11. Testing strategy

- Create is rejected when one of two tests is `AWAITING_CONCLUSION`, and when there are zero tests.
- Create inserts seven sections in the specified order and sets `REPORT_IN_PROGRESS`.
- Adding a test while the report exists still returns `TESTS_LOCKED_BY_REPORT` from phase 6.
- Patch sanitizes `<script>`.
- Sign fails when one section is empty, then succeeds when all have text, writes the audit row, and sets both statuses to locked.
- Unlock clears the signature fields, writes the audit row, and leaves the test frozen. Assert `assertTestsMutable` is still false.
- Delete of a draft removes the conversation and makes tests mutable. Delete of a locked report returns `409`.
- Context fixture includes a Wechsler composite from the test's stored JSON and excludes a string that exists only in a test-conversation message.
- Draft PDF text contains טיוטה. Locked PDF text does not. Both contain a chapter sentence from the fixture.
- Export failure does not change `signedAt`. Simulate by stubbing the PDF service.

Use Hebrew fixture text "טיוטה לבדיקה" so RTL extraction is exercised. No real case text.

Manual: create, chat, edit a chapter, sign, export, unlock, export again, and confirm the watermark difference in a PDF viewer.

## 12. Definition of done

- The report cannot be created early.
- The seven chapters match the Figma names and order.
- The therapist can draft with AI, edit, save, leave, and return to the same text and the same conversation.
- Sign locks the report and the case status. Unlock restores editing of the report only.
- Deleting an unsigned report restores test edits.
- Draft and signed PDFs differ by the watermark and can be opened.
- A signed report is not stored as a second version.
- Section 11 passes.
- No qualified electronic signature was added.

## 13. Risks and open decisions

- Discarding a signed report to edit tests is intentionally unimplemented.
- Chromium on App Runner increases image size and memory. The AWS plan must set a large enough task size. If Chromium proves too heavy, the replacement must still render Hebrew RTL. Do not switch to a library that reverses Hebrew letters.
- Figma shows "signed digitally." This plan uses a weaker badge on purpose, matching spec §3.4.6.
- The report structure comes from Figma because the specification does not list chapters. A clinician review of the seven titles should happen before production templates are finalized.
- Quick prompts are UI text, not clinical policy. They can be edited without an API change.
