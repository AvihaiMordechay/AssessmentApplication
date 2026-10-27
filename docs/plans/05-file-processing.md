# Phase 5 — File handling and information extraction

Implement this phase before [04-patient-management.md](04-patient-management.md). Patient create and edit need staging and extraction before a case id exists.

## 1. Objective and scope

Store original files in private object storage, extract printed text for therapist review, and attach approved text to a draft or, later, to a patient.

This phase includes:

- a storage port with an S3 implementation and a MinIO configuration for local development
- upload of PDF, JPEG, PNG, and WEBP up to 15 MB
- staged uploads on a `DraftSession`
- Textract for digital and scanned PDFs and for images that contain printed text
- job status, failure, and retry
- the background-document review screen
- short-lived download of the original
- deletion of staged objects on cancel and on draft expiry

This phase excludes HTP and Bender drawing analysis, Rorschach score interpretation, and Claude. Those tests reuse the storage port and, for Rorschach PDFs, the text extraction service. Their screens are phase 7.

Per-test file needs, so extraction is not applied blindly:

| Use | Storage | Extraction |
| --- | --- | --- |
| Background document | Yes | Textract. Therapist edits the text. |
| HTP and Bender drawings | Yes, in phase 7 | No OCR. Claude sees the image bytes in phase 8. |
| Rorschach PDF | Yes, in phase 7 | Textract or embedded PDF text, then a best-effort parse in phase 7. |
| CAT/TAT stimulus images | Catalog objects, later | No extraction. Copyrighted assets are not uploaded in this phase. |
| Report PDF | Produced by the server in phase 9 | Not an upload. |

## 2. Specification requirements

- Spec §3.2.2 save the original, extract text, keep it as background data, allow download.
- Spec §5.4 document screen: original and extracted text side by side, edit, save, cancel.
- Spec §8.1 PDF and images. Figma screen 03 adds the 15 MB limit and shows PDF and JPG.
- Spec §8.2 the original remains downloadable after extraction.
- Spec §8.3 OCR or an equivalent tool for printed text, scanned tables, charts, and relevant visual content. No handwriting recognition.
- Spec §8.4 the therapist reviews and corrects the text. The approved text is what later steps use.
- Spec §9.1 a progress indicator for long extraction.
- Spec §9.2 a clear error and a way to retry.
- Figma screen 04: page navigation and zoom for the original, estimated accuracy, rich-text tools, word count, and the sentence that edits do not change the original file.

## 3. Prerequisites and dependencies

- Phase 2 tables `DraftSession`, `StagedDocument`, and `BackgroundDocument`.
- Phase 3 session and CSRF header.
- Phase 4 consumes draft upload, copy-into-draft, approve, and discard.
- Phase 7 calls the same storage port for test files.

## 4. Architecture and design decisions

**Decision.** The bucket is private. No public ACLs and no public website hosting on the file bucket. The frontend bucket in phase 11 is a different bucket.

**Decision.** Downloads use a presigned GET URL that expires after 60 seconds, or the API streams the object. Recommendation: stream through the API for background documents so the bucket name and a long URL never reach the browser logs. Presigned URLs are acceptable for large PDFs if the expiry is 60 seconds and the URL is not written to application logs.

**Decision.** Uploads are `POST` multipart to the API, which writes to S3. Browser-to-bucket uploads can be added later if file size becomes a problem. 15 MB through the API is acceptable for v1 and keeps the auth check in one place.

**Decision.** Textract is the extractor for printed pages. Use the asynchronous API for PDFs and the synchronous API for single images. Polling runs on the server. The client polls `GET` job status about every 2 seconds while the review screen is open, and stops after a terminal status.

**Decision.** Extracted text is stored beside the file. Saving an edit updates `extractedText` only. The object bytes stay as uploaded.

**Decision.** Allowed types are `application/pdf`, `image/jpeg`, `image/png`, and `image/webp`. Detect type from the bytes (magic numbers), not from the browser-supplied MIME type alone. Reject a mismatch.

**Recommendation.** A drawing uploaded as a background image still goes through Textract. If Textract returns almost no text, the status becomes `READY_FOR_REVIEW` with an empty or short text and the UI says the page may be a picture. The therapist can type the text they want kept. Do not send that image to Claude in this phase.

**Recommendation.** Tables and charts: store Textract's reading order as plain text first, with a simple line structure for tables. Do not promise a perfect table grid. The therapist corrects it in the editor.

**Recommendation.** Rich text from Tiptap is sanitized on the server to a small allow-list: `p`, `strong`, `em`, `ul`, `ol`, `li`, `h2`, `br`. Anything else is stripped. Store sanitized HTML in `extractedText`.

**Recommendation.** Local development uses MinIO with path-style access and `S3_ENDPOINT`. The storage adapter is the only class that reads those variables. Tests use a fake adapter that keeps bytes in memory, plus one optional integration test against MinIO.

**Recommendation.** A daily sweep, implemented as a NestJS cron in the server process for v1, deletes drafts whose `expiresAt` has passed and their objects. Phase 11 can move that sweep to a scheduled task. Until the cron runs, `POST /api/v1/drafts/expire` is an internal method called from the cron, not a public route.

## 5. Implementation tasks

1. Add `FilesModule` with `ObjectStorage` interface: `put`, `get`, `delete`, `exists`. Implement `S3ObjectStorage`.
2. Add env validation for `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT` (optional), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`. In production the keys come from the task role and these key variables stay empty. The adapter uses the default AWS credential chain when the explicit keys are absent.
3. Add `DraftsModule`: create draft, upload file, list files, get one file, replace extracted text, discard draft.
4. Validate size and magic bytes before `put`. On validation failure, write nothing.
5. Add `ExtractionService`. On upload, set `PENDING`, store the object, then start Textract. Transition to `PROCESSING`, then `READY_FOR_REVIEW` or `FAILED`.
6. Map Textract blocks to text. On Textract failure, set `FAILED` and keep the object so the user can retry or delete.
7. Add `POST .../retry` that is allowed only from `FAILED`.
8. Sanitize HTML on approve. Set `APPROVED` and `approvedAt`.
9. Stream or presign the original for the review screen and for download.
10. Build the review screen in section 9.
11. Add the expiry job.
12. Write the tests in section 11 using synthetic files: a tiny PDF with the words "synthetic report" and a PNG that is a real image but contains no patient data.
13. Document the MinIO setup in the root README: bucket creation, the extra env vars, and a warning not to use production credentials locally.

## 6. Expected files and modules

```text
Server/src/files/files.module.ts
Server/src/files/object-storage.ts
Server/src/files/s3-object-storage.ts
Server/src/files/file-type.ts
Server/src/extraction/extraction.module.ts
Server/src/extraction/extraction.service.ts
Server/src/extraction/textract.client.ts
Server/src/drafts/drafts.module.ts
Server/src/drafts/drafts.controller.ts
Server/src/drafts/drafts.service.ts
Server/src/drafts/html-sanitizer.ts
Server/src/drafts/draft-expiry.job.ts
Client/src/documents/DocumentReviewPage.tsx
Client/src/documents/useExtractionPolling.ts
Shared/src/documents.ts
```

## 7. API contracts

All routes require a session and the CSRF header on writes. A user may only access drafts they created. In v1 every user has full clinical access, but a draft is not a case yet. Restrict drafts to the creator so one therapist cannot see another's half-finished upload. This is a recommendation that narrows spec §3.1.3 only for unpublished drafts. Once the document belongs to a patient, every logged-in user can access it, matching the spec.

### `POST /api/v1/drafts`

Success `201`: `{ "id": "uuid", "expiresAt": "…" }`.

### `POST /api/v1/drafts/:draftId/documents`

Multipart field `file`. Success `201`:

```json
{
  "id": "uuid",
  "originalFilename": "summary.pdf",
  "mimeType": "application/pdf",
  "sizeBytes": 1200,
  "extractionStatus": "PROCESSING"
}
```

Errors:

| Status | Code | When |
| --- | --- | --- |
| 404 | `DRAFT_NOT_FOUND` | Missing draft, or a draft owned by someone else |
| 422 | `FILE_TYPE_NOT_ALLOWED` | Magic bytes are not PDF, JPEG, PNG, or WEBP |
| 422 | `FILE_TOO_LARGE` | Over 15 MB |
| 422 | `FILE_EMPTY` | Zero bytes |

### `GET /api/v1/drafts/:draftId/documents/:documentId`

Returns metadata plus `extractedText` and `extractionStatus`. While `PROCESSING` or `PENDING`, `extractedText` is null.

### `GET /api/v1/drafts/:draftId/documents/:documentId/file`

Returns the original bytes with `Content-Disposition: inline` and the stored filename. `404` if the object is missing, code `FILE_MISSING`.

### `POST /api/v1/drafts/:draftId/documents/:documentId/retry`

Allowed from `FAILED` only. `409` `EXTRACTION_NOT_FAILED` otherwise. Success `202` and status `PROCESSING`.

### `PATCH /api/v1/drafts/:draftId/documents/:documentId`

Body: `{ "extractedText": "<p>…</p>" }`.

Allowed when status is `READY_FOR_REVIEW` or `APPROVED`. Success `200` with status `APPROVED`. The sanitizer output is what gets stored and returned.

`409` `EXTRACTION_IN_PROGRESS` if the job is still running. `409` `EXTRACTION_FAILED` if they try to approve a failed job without retrying.

### `DELETE /api/v1/drafts/:draftId`

Deletes the draft row, document rows, and objects. Success `204`. Missing draft returns `204` so cancel is safe to repeat.

Patient-scoped download routes are added in phase 4 and call this module. Do not duplicate the S3 client there.

## 8. Data model

No new tables. Uses `DraftSession` and `StagedDocument` from phase 2.

`storageKey` format: `drafts/{draftId}/{documentId}`. Do not put the original filename in the key. The filename is a column, sanitized for `Content-Disposition` so quotes and newlines cannot break the header.

`expiresAt` is set to 24 hours after draft creation.

Extraction writes `extractedText` and moves status to `READY_FOR_REVIEW` without setting `approvedAt`. Approve sets `approvedAt`.

## 9. UI behavior

Figma screen 04, reached from the create and edit flows in phase 4. This phase can host the screen on `/drafts/:draftId/documents/:documentId` so it can be tested before phase 4 links it.

Layout:

- Title סקירת מסמך רקע and the filename.
- Status: extracting, failed, or ready.
- Left or start side in RTL: the original. PDF page controls and zoom are in the design. Use the browser's PDF viewer in an iframe pointed at the file route, or a PDF canvas library if the iframe cannot send the cookie. Recommendation: fetch the file with credentials and pass a blob URL to the viewer, so the cookie is not required inside the iframe.
- The other side: Tiptap editor, word count, and the note שינויים בטקסט לא ישנו את הקובץ המקורי.
- Buttons: ביטול returns without approving. אישור ושמירת המסמך saves the edited text.

States:

- `PROCESSING`: editor disabled, a progress message, the original visible if the upload already finished.
- `FAILED`: Hebrew error, retry button, no silent empty text.
- `READY_FOR_REVIEW`: editor enabled. If the text is empty, say that little text was found.
- Saving: disable the approve button until the response returns.
- Accuracy percentage in the Figma ("96%") is decorative sample data. Do not invent a confidence number. Omit the badge unless Textract returns a real confidence and the UI labels it as an estimate. Recommendation: omit it.

Cancel on this screen does not delete the file. It returns to the draft. Deleting a document is a separate control on the create screen in phase 4, which calls `DELETE` on the document. Add `DELETE /api/v1/drafts/:draftId/documents/:documentId` in this phase so phase 4 can use it. Success `204`. It deletes the object and the row.

## 10. Security and privacy

- The bucket blocks public access.
- Objects are encrypted at rest. On AWS that is SSE-S3 or SSE-KMS. Recommendation: SSE-S3 for v1, noted in the AWS plan. Local MinIO uses its default.
- IAM for the server allows `s3:GetObject`, `s3:PutObject`, and `s3:DeleteObject` on `arn:aws:s3:::bucket/drafts/*` and, in phase 4, `patients/*`. No `s3:ListBucket` on the whole account.
- Textract permission is `textract:StartDocumentTextDetection`, `textract:GetDocumentTextDetection`, and `textract:DetectDocumentText`. The Textract role can read the same prefix.
- Do not log extracted text, filenames that might contain a patient name, or object bodies. Log document id, status, and duration.
- The 60-second download path still requires the session. A leaked URL should die quickly; a streamed response is better.
- Virus scanning is not in the specification. Do not block the phase on it. Record it as a residual risk.
- Synthetic test files only.

## 11. Testing strategy

- Unit: magic-byte detection accepts a minimal PDF and PNG and rejects a renamed executable.
- Unit: 15 MB plus one byte is rejected and `put` is not called.
- Unit: sanitizer drops `<script>` and keeps `<strong>`.
- Unit: status transitions reject approve while `PROCESSING`, allow approve from `READY_FOR_REVIEW`, and allow retry only from `FAILED`.
- Integration with the fake storage: upload, mark extraction complete through a fake Textract client that returns a fixed string, approve, read back the sanitized text, delete, and assert the object delete was called.
- One test that a draft owned by another user returns `404`.
- Optional MinIO test, gated by an env flag, that puts and gets an object.
- Do not call the real Textract API in CI.

Manual: upload a one-page PDF of synthetic Hebrew or English text, see the progress state, edit a word, approve, download the original, and confirm the original wording is unchanged.

## 12. Definition of done

- A logged-in user can upload a PDF or image to a draft, see processing, review text, edit it, and approve it.
- The original download matches the uploaded bytes.
- A file over 15 MB or of the wrong type never reaches the bucket.
- Failed extraction shows an error and retry runs the job again.
- Discarding a draft deletes the database rows and the objects.
- Expired drafts are removed by the job. A test can set `expiresAt` in the past and invoke the job once.
- Logs from a successful upload do not contain the extracted sentence used in the test.
- HTP, Bender, and Rorschach screens are not part of this phase.
- Lint, typecheck, and the new tests pass.

## 13. Risks and open decisions

- Textract Hebrew quality varies on scans. The review screen is the mitigation. Do not auto-approve.
- Cookie-authenticated PDF iframes are awkward. The blob URL approach avoids a second auth scheme.
- Charts may come back as loose words. The specification asks for chart understanding. Textract will not interpret a chart clinically. The therapist edits the text they want the later AI steps to see. Say that in the UI if the result looks thin. Do not send charts to Claude in this phase.
- Handwriting is out of scope. A handwritten page can be stored and will extract poorly. The empty-text message covers that.
- Draft-owner restriction is narrower than "every user sees every case." It applies only before save. If the product owner wants shared drafts, remove that check before phase 4 ships.
- 15 MB is from Figma, not from the specification. It is the limit to implement.
