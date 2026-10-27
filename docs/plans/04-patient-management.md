# Phase 4 — Patient record management

## 1. Objective and scope

Let a therapist create, find, open, update, duplicate, and delete a case, and keep two people from editing the same case at once.

This phase includes:

- the patient list, search, and pagination
- create and edit of gender, age, birth year, and background narrative
- staged documents promoted to the case on save
- duplication of background data and document files, not tests or reports
- process status `DRAFT` until tests are confirmed in phase 6
- edit locks with heartbeat and server-side expiry
- delete with confirmation, including database rows, AI rows by cascade, and files
- the patient record screen in its pre-test form

This phase excludes test assignment, AI, and the diagnostic report. Those buttons can be visible and disabled, with the Hebrew explanation from Figma, so the record screen does not need to be rebuilt later.

Depends on phase 5 even though this plan's number is lower. See the master plan's build order.

## 2. Specification requirements

- Spec §3.2.1 through §3.2.9: create, background, duplicate, list, search, edit, delete, process status, edit lock.
- Spec §4.1 create flow.
- Spec §5.2 patient list, §5.3 create and edit, §5.5 patient record.
- Spec §9.4 identity stays outside the system. The case id is the identifier.
- Figma screens 02, 03, and 05.
- Master-plan decision: the case id appears only after a successful save, which differs from spec §5.3 and Figma screen 03.
- Master-plan resolution: a case locked by someone else is visible in the list and cannot be opened.

## 3. Prerequisites and dependencies

- Phase 3 guard and `User` row.
- Phase 5 draft upload, extraction approval, storage delete, and document download.
- Phase 2 patient, document, and audit tables.
- Phase 6 will set `backgroundLockedAt` and move `processStatus` out of `DRAFT`. This phase must already refuse background edits when `backgroundLockedAt` is set, so phase 6 does not reopen that rule.

## 4. Architecture and design decisions

**Decision.** `POST /api/v1/patients` is the only writer of `Patient.id`. The handler runs in a transaction: insert the patient, move approved staged documents to `BackgroundDocument`, copy storage keys from `drafts/...` to `patients/{id}/documents/{documentId}`, delete the draft rows, then commit. If the transaction fails, delete any objects already copied to the patient prefix. If the commit succeeds and a draft-object delete fails, leave the draft object for the expiry job and do not fail the user's save. The new patient response still returns the new id.

**Decision.** Cancel never inserts a patient. The client calls `DELETE /api/v1/drafts/:id`.

**Decision.** Search is exact match on the integer id. The search box does not search narrative text. That would encourage putting names in the narrative and then finding them. Non-numeric queries return an empty page, not a 422.

**Decision.** List pagination follows the master plan. Figma shows five rows as a visual sample. The API default is 20.

**Decision.** Summary counts on the list are computed, not stored: total, `TESTS_IN_PROGRESS`, `READY_FOR_REPORT`, and `LOCKED`. Figma labels these כל הנבדקים, בתהליך, ממתינים לאבחנה, and הושלמו. Map `REPORT_IN_PROGRESS` into בתהליך. Map `DRAFT` into neither of the last two; it is included only in the total. The list row for `DRAFT` shows טיוטה.

**Decision.** Duplication copies `gender`, `age`, `birthYear`, `backgroundNarrative`, and background documents. It does not copy tests, notes, conversations, or reports. Document objects are copied to new keys. Extracted text is copied as already approved. The new case is `DRAFT` with background unlocked, so the therapist can edit the copy before confirming tests.

**Decision.** Edit of background fields and documents is allowed only while `backgroundLockedAt` is null. After that, `PATCH` returns `409` `BACKGROUND_LOCKED`.

**Decision.** Opening a case acquires the lock for the current user for 15 minutes. A second user receives `409` `PATIENT_LOCKED` with `details.lockedByName` and no clinical body. The same user can re-enter and refresh their own lock. Heartbeat extends `lockExpiresAt`. A lock whose expiry is in the past is treated as free and replaced.

**Decision.** Logout releases locks held by that user. The client also sends `DELETE /api/v1/patients/:id/lock` on leaving the record screen, including a keepalive request on `pagehide`.

**Decision.** Delete requires the lock, shows a confirmation that names the case id, and then deletes the patient row. Cascade removes tests, reports, and conversations. After commit, delete S3 keys that were collected before the transaction. Record `AuditEvent` `PATIENT_DELETED` with the actor and the patient id inside the same transaction. If the user does not hold the lock, delete returns `409`.

**Recommendation.** The create form warns, in Hebrew, not to type the patient's name, id number, phone, or address. Saving is still allowed if they do. The server does not run a name detector.

**Recommendation.** Age and birth year are validated independently against the database checks. If the birth year is more than one year away from `currentYear - age`, the client shows a warning and still allows save.

## 5. Implementation tasks

1. Add `PatientsModule` with list, get, create, update, delete, duplicate-into-draft, lock, heartbeat, and unlock.
2. Implement the save transaction and the storage key move. Use the phase 5 storage port.
3. Implement lock acquisition inside `GET /api/v1/patients/:id` so opening the record and locking are one step. A query `?readonly=1` is not offered.
4. Add a lock sweeper that runs on each lock read: if `lockExpiresAt` is past, clear it in the same transaction that sets the new lock. Also run the sweeper from the cron used for drafts, so abandoned locks disappear even if nobody opens the case.
5. Release locks on logout in `AuthService`.
6. Build the list, create, edit, and record screens in section 9.
7. Wire document add, remove, and review navigation to the phase 5 routes.
8. Add duplicate: choosing an existing case calls the copy-into-draft endpoint, which fills the draft's narrative fields and copies documents into staged files.
9. Add delete confirmation and the audit row.
10. Cover the tests in section 11, including two users and an expired lock.
11. Manually run the create, cancel, search, lock, and delete paths in the browser.

## 6. Expected files and modules

```text
Server/src/patients/patients.module.ts
Server/src/patients/patients.controller.ts
Server/src/patients/patients.service.ts
Server/src/patients/patient-lock.service.ts
Server/src/patients/patient-deletion.service.ts
Client/src/patients/PatientListPage.tsx
Client/src/patients/PatientFormPage.tsx
Client/src/patients/PatientRecordPage.tsx
Client/src/patients/DeletePatientDialog.tsx
Shared/src/patients.ts
```

## 7. API contracts

### `GET /api/v1/patients?page&pageSize&q`

`q` optional. If present and not an integer, return an empty page with `200`.

Each item:

```json
{
  "id": 1047,
  "processStatus": "TESTS_IN_PROGRESS",
  "createdAt": "2025-06-12T00:00:00.000Z",
  "updatedAt": "2025-06-12T07:42:00.000Z",
  "lock": null
}
```

`lock` is `{ "userId", "name", "expiresAt" }` when the lock is unexpired and held by someone else. The holder's own list view can return the lock as well so the UI can mark it. Do not include narrative in the list payload.

Response also includes `counts: { "total", "inProgress", "awaitingReport", "locked" }` for the whole table, not just the page.

### `POST /api/v1/patients`

Body:

```json
{
  "draftId": "uuid",
  "gender": "FEMALE",
  "age": 12,
  "birthYear": 2013,
  "backgroundNarrative": "…"
}
```

`backgroundNarrative` may be an empty string or omitted. Max length 20_000 characters.

Success `201` returns the record from `GET` below, including the new `id`.

`422` when gender, age, or birth year fails validation. `404` `DRAFT_NOT_FOUND` when the draft is missing or not owned. `409` `DRAFT_EXTRACTION_INCOMPLETE` when any staged document is not `APPROVED` or `FAILED` is not allowed to be saved. A failed document blocks save. The user must retry, delete that document, or wait. Documents still `PROCESSING` also block save.

### `POST /api/v1/drafts/:draftId/copy-from/:patientId`

Copies background fields and documents into the draft. Success `200` with the narrative fields and the staged document list. Source tests are not read. `404` if the source patient does not exist. Does not lock the source patient. If the source is fine to read without a lock, do that: duplication is a read of background data, not an edit. Recommendation: allow copy without taking the source lock, and refuse with `409` `PATIENT_LOCKED` if an unexpired lock is held by someone else, so a half-edited narrative is not copied. If the source is unlocked, copy the saved data.

### `GET /api/v1/patients/:id`

Acquires or refreshes the caller's lock. Success `200` returns identity fields, narrative, status, `backgroundLocked`, documents `{ id, originalFilename, mimeType, sizeBytes, extractionStatus }`, and `lock`.

`409` `PATIENT_LOCKED` when another user's lock is active. Body `details` contain the other user's display name and nothing else.

### `PATCH /api/v1/patients/:id`

Same fields as create except `draftId` is optional. New documents come from a draft attached in this request. Removed document ids are listed in `removeDocumentIds`.

Requires the caller's lock. `409` `LOCK_REQUIRED` otherwise. `409` `BACKGROUND_LOCKED` when `backgroundLockedAt` is set. Success `200` returns the record.

### `DELETE /api/v1/patients/:id`

Requires the lock. Success `204`. `409` if locked by someone else.

### `POST /api/v1/patients/:id/lock/heartbeat`

Success `204`. `409` if the caller does not hold the lock.

### `DELETE /api/v1/patients/:id/lock`

Success `204` if the caller holds it or it is already clear.

### `GET /api/v1/patients/:id/documents/:documentId/file`

Download the original. Requires the caller's lock so a user who was refused entry cannot fetch files by id. `404` if the document is not on that patient.

## 8. Data model

No new tables. Writes `Patient`, `BackgroundDocument`, `DraftSession`, `StagedDocument`, and `AuditEvent`.

`processStatus` stays `DRAFT` in this phase except when reading rows that a later phase has advanced. This phase must not reset a non-draft status during a failed edit.

`updatedById` and `updatedAt` change on every successful patch and on delete's audit row, not on heartbeat.

Storage keys for saved documents: `patients/{patientId}/documents/{documentId}`.

## 9. UI behavior

Hebrew RTL. Screens 02, 03, and 05.

### List

- Header with the signed-in user and logout.
- Counts for all cases, in progress, awaiting report, and completed.
- Button נבדק חדש.
- Search placeholder חיפוש לפי מספר נבדק...
- Columns: מספר נבדק, סטטוס, תאריך יצירה, עדכון אחרון, התקדמות.
- Progress text in this phase is טרם נבחרו מבחנים for drafts. Later phases fill "3 מתוך 5 מבחנים" and הדוח נחתם. Leave the column in place.
- A row locked by someone else shows בעריכה and the editor's name, and does not navigate. A dialog or inline message says the case is in use.
- Clicking an unlocked row opens the record.
- Empty list, empty search, loading, and error states are required.
- Pagination controls when `total` exceeds `pageSize`.

### Create and edit

- Do not show a case number on create. Helper text says the number will be assigned on save.
- Fields: מגדר, גיל בעת האבחון, שנת לידה, מידע רקע.
- Gender is a select of נקבה and זכר.
- Combobox העתקת רקע מנבדק קיים that searches by id and calls copy-into-draft.
- Document list with add, remove, and edit. Add goes to the review screen and returns. Show the Figma states מוכן and מחלץ טקסט.
- Drop zone. Limit text: PDF או תמונה, עד 15MB.
- Privacy line: המערכת אינה שומרת פרטים מזהים ישירים. Plus the warning not to type direct identifiers.
- ביטול discards the draft after a confirmation if a file was uploaded, and returns to the list.
- שמירת נבדק saves and navigates to the new record, where the id is prominent.
- Edit uses the same form but shows the existing id as read-only. The id field is disabled. Save stays on the record screen.
- If background is locked, the edit route redirects back with a Hebrew message. The edit button on the record is hidden in that state.

### Record

- Title תיק נבדק and the id.
- Created and updated timestamps in the local Hebrew date format.
- Status badge.
- Edit and delete actions.
- Background section with gender, age, birth year, narrative, and documents with הורדה.
- Disabled cards for tests and the report, with the Figma explanations that tests come next and the report waits for tests. Phase 6 enables the tests card.

Lock heartbeat starts when the record or edit screen mounts and stops on unmount. If a heartbeat receives `409`, show that the lock was lost and send the user to the list.

Delete dialog: the case id, a sentence that tests, files, and AI conversations will be deleted, and an explicit confirm button. Do not confirm from a single click on the row.

## 10. Security and privacy

- Every route is guarded.
- List and get responses used by the list do not include the narrative. The record response does, because the therapist needs it.
- Download requires the lock.
- Delete is locked and confirmed.
- Logs contain patient ids and action names, not narrative or filenames.
- The audit row stores the id and the actor only.
- Duplication copies clinical text. It does not copy anything the source record does not already store.
- Two therapists can see all cases. The lock stops concurrent writes, not curious reads of the list. The record itself is unreadable without the lock, which is stricter than a pure read. That is the chosen reading of spec §5.2.

## 11. Testing strategy

Service tests against PostgreSQL:

- Create from a draft with one approved document. The patient id is assigned. The draft is gone. The document row points at the patient. The copied object exists and the draft object is deleted or queued.
- Cancel path: delete draft, assert no patient row.
- Second create receives a different id.
- Search `1047` finds that id only. Search `abc` returns an empty list. Search does not look at narrative.
- Patch changes narrative and `updatedById`.
- Patch after `backgroundLockedAt` is set returns `BACKGROUND_LOCKED`. A direct test may set the column. Phase 6 is not required.
- Two users: the second `GET` returns `PATIENT_LOCKED` and does not include the narrative.
- An expired lock can be taken by the second user.
- Heartbeat from the holder extends expiry. Heartbeat from the other user returns `409`.
- Delete removes the patient, document row, and a sample conversation row created in the test. The audit row remains. The storage delete is invoked with the collected keys.
- Duplicate copies narrative and document text and does not create a `PatientTest`.
- Save is rejected when a staged document is `PROCESSING` or `FAILED`.

UI tests for the warning, the hidden id on create, and the delete dialog's disabled confirm until the user activates it. Manual browser pass of create, search, lock conflict, and delete.

Use synthetic narrative such as "synthetic background". Do not use a real case.

## 12. Definition of done

- A therapist can create a case without seeing an id first, then see the id on the record immediately after save.
- Cancel leaves no patient and no staged objects.
- Search by id works and does not search free text.
- Duplicate copies background only.
- A second user cannot open a locked case and can open it after expiry or logout.
- Delete removes the case, related rows, and files, and writes the audit event.
- Background edit is rejected when `backgroundLockedAt` is set.
- The list and record render in Hebrew RTL with loading, empty, and error states.
- The tests in section 11 pass.
- No test-selection or AI behavior was implemented, other than disabled entry points.

## 13. Risks and open decisions

- Copying objects and database rows is not one atomic system. The transaction order in section 4 is the rule. A crash between commit and draft-object cleanup may leave an orphan object. The expiry job is the cleanup. Do not leave an orphan patient.
- Figma still shows the id on the create screen. The implemented screen must follow the save-time decision and will not match that part of the mock. Note the deviation in the UI integration checklist.
- Backup copies of deleted cases remain an open policy. This phase deletes live data only.
- `lockedByName` reveals a colleague's display name to another logged-in user. That is consistent with a shared clinic workspace. Do not return the colleague's email.
- Whether delete of a `LOCKED` case is allowed is not forbidden by the spec. Allow it with the same confirmation. If the clinic wants signed cases to be undeletable, that is a new decision. Recommendation: allow delete, because the spec says the user can delete a diagnosis and all of its information.
