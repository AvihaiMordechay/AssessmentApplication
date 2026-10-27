# Phase 7e — Rorschach

## 1. Objective and scope

Implement the Rorschach test as the external test: upload the PDF produced by the clinic's scoring software, extract its text, let the therapist correct the values, and run one AI conversation for the conclusion.

This system does not score a Rorschach protocol. Spec §7.5 says the scores already exist in the uploaded file and that no manual is available.

## 2. Specification requirements

- Spec §7.5. Upload a PDF from the administration software. Send it to AI for analysis and a conclusion. Manual available: no. Scores: yes, from the external software.
- Spec §10.2.13: file key, extracted text, conclusion.
- Spec §5.8 external test screen and spec §3.3.6 and §3.3.7 upload, review, edit, download.
- Spec §8 extraction of printed text, tables, and charts. No handwriting.
- Figma screen 08: file card, replace, download, delete file, extracted indexes, notes, conclusion, AI button.
- The Figma indexes mix Comprehensive System names (Lambda, D, AdjD, EA, es, FC:CF+C) and R-PAS names (XA%, WDA%). The clinic's real printout is unknown.

## 3. Prerequisites and dependencies

- Phase 6 external frame and status service.
- Phase 5 PDF storage and Textract text extraction. This phase adds a parser over that text. It does not add a second OCR stack.
- Phase 8 purpose `RORSCHACH`.
- Backfill an empty `RorschachTest` row on first read.

## 4. Architecture and design decisions

**Decision.** One PDF per test, max 15 MB, magic-byte checked. Replacing the file deletes the previous object, clears `structuredScores`, sets `extractedText` back to null, and moves status to `IN_PROGRESS` until extraction finishes. The previous conclusion is kept until the therapist replaces it, and the UI says the conclusion may not match the new file. Recommendation: clear the conclusion on replace as well, so a stale conclusion cannot be marked complete. Default: clear it. The therapist can rerun AI.

**Decision.** Extraction uses phase 5's Textract path. On success, store the full text and run a best-effort parser for the keys in section 8. Unrecognized text remains in `extractedText`. Missing keys are null. The parser's output never deletes text the therapist has already edited on a later run unless they confirmed replace.

**Decision.** The therapist edits structured values and the full text before AI. AI context includes both. The model is instructed that the numbers come from an external program and that this system has no Rorschach manual.

**Decision.** `isDataComplete` is true when a file is stored and extraction is `APPROVED`. Status then becomes `AWAITING_CONCLUSION`. `COMPLETED` requires a non-empty conclusion. There is no system-calculated score. The list label is קובץ נקלט once the file is stored, matching Figma, including before the conclusion exists. When the conclusion exists, the label stays קובץ נקלט rather than a single index. Do not reduce the protocol to one number.

**Decision.** The initial structured keys are exactly the ones printed on Figma screen 08: `R`, `lambda`, `D`, `adjD`, `EA`, `es`, `fcCfC`, `xaPercent`, `wdaPercent`. Each value is a string so ratios such as `3 : 2` survive. The reference-range words in the mock (בטווח, גבוה) are sample decorations. Do not compute a normative range. There is no manual. Omit the reference column until a source exists.

**Recommendation.** Parser patterns are conservative regular expressions for those labels and common English abbreviations. A failed match leaves the field null. It does not guess. Tests cover a synthetic text fixture that contains those labels. They do not cover a real vendor file that the team does not have.

## 5. Implementation tasks

1. Add upload, replace, delete file, and download on the Rorschach service, using the storage port and extraction service.
2. Add the parser and store its result in `structuredScores` together with the full text.
3. Add PATCH for edited text and structured values. Approve sets extraction to `APPROVED`.
4. Wire the single AI conversation. Block it until extraction is approved.
5. Build the external screen from section 9.
6. On conclusion save, call `markCompleted`.
7. Test with a synthetic PDF or with the extractor faked to return the fixture text. Do not depend on a live Textract call.

## 6. Expected files and modules

```text
Server/src/tests/rorschach/rorschach.module.ts
Server/src/tests/rorschach/rorschach.controller.ts
Server/src/tests/rorschach/rorschach.service.ts
Server/src/tests/rorschach/rorschach.handler.ts
Server/src/tests/rorschach/parse-scores.ts
Server/test/fixtures/rorschach/synthetic-text.txt
Client/src/tests/rorschach/RorschachForm.tsx
Shared/src/rorschach.ts
```

## 7. API contracts

Base `/api/v1/patients/:patientId/tests/:patientTestId`. Code must be `RORSCHACH`.

### `GET /rorschach`

```json
{
  "file": {
    "originalFilename": "protocol.pdf",
    "sizeBytes": 2400000,
    "extractionStatus": "READY_FOR_REVIEW"
  },
  "extractedText": "…",
  "structuredScores": { "R": "24", "lambda": "0.71" },
  "conclusion": null
}
```

`file` is null when nothing has been uploaded. Unknown structured keys are dropped on write.

### `POST /rorschach/file`

Multipart PDF. Success `201` with the GET body and status `PROCESSING`. Same size and type errors as phase 5. Non-PDF images are `422` `FILE_TYPE_NOT_ALLOWED`.

### `DELETE /rorschach/file`

Success `204`. Clears file, text, structured scores, and conclusion. Status returns to `NOT_STARTED` if no conclusion path remains. This deletes the file, not the test assignment. Deleting the assignment uses the phase 6 route.

### `GET /rorschach/file`

Original PDF. Lock required.

### `PUT /rorschach/extraction`

Body `{ "extractedText": "…", "structuredScores": { "R": "24" } }`. Allowed from `READY_FOR_REVIEW` or `APPROVED`. Success `200` with status `APPROVED`. `409` `EXTRACTION_IN_PROGRESS` otherwise.

### `PUT /rorschach/conclusion`

Body `{ "html": "…" }`. `409` `FILE_NOT_APPROVED` until extraction is approved. Success `200` and status `COMPLETED` when html is non-empty.

Retry extraction uses `POST /rorschach/file/retry` from `FAILED`, same idea as phase 5.

Conversation purpose `RORSCHACH` is available only after approval.

## 8. Data model

`RorschachTest.storageKey`, `extractedText`, `structuredScores`, `conclusion`.

`structuredScores` object keys:

| Key | Figma label |
| --- | --- |
| `R` | מספר תגובות (R) |
| `lambda` | Lambda |
| `D` | ציון D |
| `adjD` | ציון AdjD |
| `EA` | EA |
| `es` | es |
| `fcCfC` | FC : CF + C |
| `xaPercent` | XA% |
| `wdaPercent` | WDA% |

Values are strings, max 40 characters. Extra keys are rejected so the JSON cannot become a second free-text field full of identifiers.

Storage key: `patients/{patientId}/tests/{patientTestId}/rorschach/protocol`.

This key set is a Figma-based starting point, not a claim that the protocol is Comprehensive System or R-PAS. Record that in the parser file's header comment.

## 9. UI behavior

Figma screen 08:

- Title רורשאך, external, case id, status ממתין למסקנה once the file is approved and the conclusion is empty.
- File card with filename, size, upload time, החלפת קובץ, הורדה, מחיקה.
- Extracted data region. Each known key is an input. Empty keys stay visible so the therapist can type a value the parser missed. A text area shows the full extracted text.
- No reference-range column.
- Notes הערות למבחן.
- Conclusion area. Before a conclusion exists, show the Figma empty state and the button פיתוח מסקנה עם AI.
- Autosave and שמירת המבחן. The mock says כל השינויים נשמרו after a successful save.
- Delete test uses the shared confirmation. Delete file uses a separate confirmation.
- Processing and failed extraction use the same Hebrew patterns as the background document screen, including retry.
- Back to the test list.

The split between "delete file" and "delete test" must be obvious. Spec §5.8 is ambiguous. Both actions exist.

## 10. Security and privacy

- The PDF can contain more identifiers than the rest of the system if the external software printed a name. Show a Hebrew warning before upload: remove direct identifiers from the file when the external software allows it. The application does not redact PDF text automatically. That limitation is explicit.
- Logs: document id, extraction status, parser key names that were found. Not the text and not the values.
- Claude context: background fields, note, `extractedText`, and `structuredScores`. No other test. The prompt says no Rorschach manual was supplied and the model must not invent cutoff scores or a diagnosis code from memory of a manual.
- Download requires the lock.

## 11. Testing strategy

- Upload stores the object and a `PROCESSING` status. A fake extractor then returns the synthetic fixture. The parser fills `R` and `lambda` and leaves `xaPercent` null when the fixture omits it.
- Approve persists an edited value.
- AI route before approval returns `FILE_NOT_APPROVED`.
- Conclusion save sets `COMPLETED`.
- Replace clears text, structured scores, and conclusion.
- Delete file clears keys and calls object delete. Delete test does too.
- A structured payload with an unknown key returns `422`.
- Context sent to the AI builder contains the fixture sentence and does not contain a hardcoded norm such as a cutoff for XA%.

The fixture text is synthetic, for example `R: 24` and `Lambda: 0.71`, with no name.

## 12. Definition of done

- A therapist can upload a PDF, see extracted text, correct a value, approve, open AI, save a conclusion, and download the original unchanged.
- The system does not compute Rorschach scores.
- The list shows קובץ נקלט after upload.
- Unknown indexes are not silently dropped from the raw text. They remain in `extractedText`.
- Section 11 passes.
- The mixed CS and R-PAS issue is still documented as unresolved.

## 13. Risks and open decisions

- The real vendor PDF layout is unknown. The parser will miss fields. The full text and the editable boxes are the mitigation. When a sample file can be shared, extend the parser in a small follow-up and add a fixture from that layout with identifiers removed.
- Do not add more indexes from memory of either scoring system.
- Clearing the conclusion on replace is a default. If therapists need to keep it, change that one behavior and show a stronger stale-data warning.
- PDF redaction of names is unsolved. The warning is required.
