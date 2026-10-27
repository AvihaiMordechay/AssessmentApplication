# Phase 6 — Test infrastructure

## 1. Objective and scope

Add the shared machinery every test uses: the catalog, assigning tests to a case, status, notes, the rules that lock background and freeze tests, and the shared screens around a test.

This phase includes:

- seed already present from phase 2, exposed through an API
- confirming the initial selection, with the background-lock warning
- adding and deleting tests until a report exists
- the test list screen
- a shared test page frame: name, status, notes, delete, back, save, and a disabled AI entry point
- status transitions that this phase can decide without test-specific forms
- the patient-record tests card enabled

This phase excludes the HTP, Bender, Wechsler, CAT/TAT, and Rorschach forms, score calculation, file extraction for those tests, and live Claude calls. Clicking a test opens the shared frame with a short Hebrew line that the form arrives in phase 7. The AI button stays disabled until that test's phase wires it.

## 2. Specification requirements

- Spec §3.3.1 through §3.3.4, §3.3.8, and §3.3.9: select, view, add, delete, save progress, edit.
- Spec §4.2 and §4.3, including the rule that tests freeze once report writing has started, and that deleting the report returns to test editing.
- Spec §5.5 the path to tests, §5.6 the test list, and the shared parts of §5.7 and §5.8.
- Spec §10.2.4, §10.2.5, and §10.2.6.
- Figma screen 06 and the shared chrome of screens 07 and 08.
- Master plan section 6.1 for status meanings and section 7 for gates.

Report deletion itself is implemented in phase 9. This phase exposes the freeze check as a function both sides call: `assertTestsMutable(patient)`.

## 3. Prerequisites and dependencies

- Phase 4 patient lock, record screen, and `backgroundLockedAt`.
- Phase 2 catalog seed and `PatientTest`.
- Phase 5 storage port, used later by test modules. This phase does not upload test files.
- Phase 7 modules register their forms into the frame this phase creates.
- Phase 8 enables the AI button through a small interface. Define the interface here as a no-op: `canOpenAi(patientTest) === false` until a conclusion service is registered.

## 4. Architecture and design decisions

**Decision.** Catalog rows are data, not code branches scattered through the UI. The client renders Hebrew `name`, `kind`, and `hasScore` from the API. Test-specific forms are chosen by `code` in one map. An unknown code shows the shared frame only.

**Decision.** Confirming a selection is explicit. The first time the user adds one or more tests and confirms, the server sets `backgroundLockedAt` if it is null and moves `processStatus` from `DRAFT` to `TESTS_IN_PROGRESS`. The client shows the warning before that call. Later additions do not show the warning again and do not clear the lock.

**Decision.** Adding a test creates `PatientTest` in `NOT_STARTED` and the empty detail row for that code. Detail-row creation lives in a `TestDetailFactory` with one handler per code, added in phase 7. In this phase the factory creates `PatientTest` only. Phase 7 handlers must be registered before a therapist can open that test's form. Until then the list can still show the assignment.

**Recommendation.** Create the detail row in the same transaction as `PatientTest` once the handler exists. If the handler is missing, still allow assignment and let the frame say the form is not installed. That keeps this phase testable before phase 7.

**Decision.** Delete removes `PatientTest` and, by cascade, detail rows, notes, and AI conversations. It also deletes storage keys gathered from the detail row. In this phase those keys are usually empty. The delete service asks the detail handler for keys. The default handler returns an empty list. Confirmation is required. Delete is rejected when a report exists, with `409` `TESTS_LOCKED_BY_REPORT`.

**Decision.** A report exists, for this gate, when a `DiagnosticReport` row exists for the patient, whether draft or locked. Deleting that row is phase 9. After it is gone, this phase's rule allows test edits again without a code change.

**Decision.** Status changes that this phase owns:

- Creating the row sets `NOT_STARTED`.
- Saving a note does not by itself complete the test.
- Phase 7 calls `PatientTestStatusService.markInProgress`, `markAwaitingConclusion`, and `markCompleted`. Those methods are implemented here and covered by tests. They reject transitions that skip backward from `COMPLETED` to `NOT_STARTED` unless the caller is the delete path.
- `markCompleted` requires a non-empty approved conclusion supplied by the caller. This phase checks presence, not clinical quality.
- When every selected test is `COMPLETED` and no report exists, set the patient to `READY_FOR_REPORT`. If any test is not completed, set `TESTS_IN_PROGRESS`. Do not change `REPORT_IN_PROGRESS` or `LOCKED` from this service.

**Decision.** Notes are one `TestNote` per `PatientTest`. Saving replaces `content`. Empty content deletes the note row.

**Decision.** All test mutations require the patient edit lock from phase 4.

**Recommendation.** Scores shown in the list are provided by each detail handler as a display string. This phase shows an em dash when no handler is registered. Bender's handler will return `copy / recall`. Wechsler will return `FSIQ 108` once a composite exists. HTP returns ללא ציון. Rorschach returns קובץ נקלט once a file exists.

## 5. Implementation tasks

1. Add `TestsModule` with catalog list, patient test list, confirm selection, add, delete, get, and note save.
2. Add `TestDetailHandler` interface: `createEmpty`, `listStorageKeys`, `scoreLabel`, `isDataComplete`.
3. Add `PatientTestStatusService` with the transitions in section 4.
4. Call `assertTestsMutable` at the start of add, delete, and note save.
5. On first confirmation, set `backgroundLockedAt` and update process status inside the same transaction as the inserts.
6. Build the test list and the shared frame.
7. Enable the tests card on the patient record. Keep the report card disabled, with the Figma sentence that the report waits until every test is done.
8. Add the confirmation dialog for the first selection and for delete.
9. Write the service tests in section 11 before wiring the UI.
10. Manually add two catalog tests, confirm the warning, reload, see the background edit button disappear, delete one test, and confirm the other remains.

## 6. Expected files and modules

```text
Server/src/tests/tests.module.ts
Server/src/tests/tests.controller.ts
Server/src/tests/tests.service.ts
Server/src/tests/patient-test-status.service.ts
Server/src/tests/test-detail.handler.ts
Server/src/tests/test-mutability.ts
Client/src/tests/TestListPage.tsx
Client/src/tests/TestFramePage.tsx
Client/src/tests/ConfirmSelectionDialog.tsx
Client/src/tests/registry.tsx
Shared/src/tests.ts
```

Phase 7 adds a handler file per test and a registry entry. It should not need to change the mutability rules.

## 7. API contracts

All routes require the session, the CSRF header on writes, and the caller's patient lock. If the lock is missing, return `409` `LOCK_REQUIRED`. Taking the lock is still done by opening the patient. The test list route may refresh the lock the same way `GET /patients/:id` does, so entering tests does not drop the lock.

### `GET /api/v1/test-catalog`

`200` and the five seed rows: `id`, `code`, `name`, `kind`, `hasScore`. Any authenticated user. No lock.

### `GET /api/v1/patients/:patientId/tests`

`200`:

```json
{
  "backgroundLocked": true,
  "testsMutable": true,
  "items": [
    {
      "id": "uuid",
      "code": "WECHSLER",
      "name": "וכסלר WISC-V",
      "kind": "INTERNAL",
      "status": "NOT_STARTED",
      "scoreLabel": null,
      "updatedAt": "…"
    }
  ]
}
```

### `POST /api/v1/patients/:patientId/tests`

Body: `{ "codes": ["HTP", "BENDER"] }`.

Used for the first confirmation and for later additions. Success `201` with the list. Unknown code `422` `UNKNOWN_TEST`. Duplicate code `409` `TEST_ALREADY_ASSIGNED`. Report present `409` `TESTS_LOCKED_BY_REPORT`.

If `backgroundLockedAt` was null, this call sets it. The client must have shown the warning first. The server does not try to prove the dialog was seen.

### `DELETE /api/v1/patients/:patientId/tests/:patientTestId`

Success `204`. `409` `TESTS_LOCKED_BY_REPORT` when a report exists. `404` when the test is not on that patient.

### `PUT /api/v1/patients/:patientId/tests/:patientTestId/note`

Body: `{ "content": "…" }`. Max 10_000 characters. Success `200` with the note or `{ "content": null }` when cleared. `409` when tests are frozen.

### `GET /api/v1/patients/:patientId/tests/:patientTestId`

Returns the shared frame fields: catalog identity, status, note, `testsMutable`, and `detail: null` until phase 7 adds a payload. Phase 7 extends `detail` without removing these fields.

## 8. Data model

Uses `TestCatalog`, `PatientTest`, `TestNote`, and `Patient.backgroundLockedAt` from phase 2.

No new tables.

Process status updates are limited to `DRAFT`, `TESTS_IN_PROGRESS`, and `READY_FOR_REPORT`. The service must not write `LOCKED`.

`isDataComplete` defaults to `false` in this phase, so a test cannot reach `AWAITING_CONCLUSION` until its handler exists. `markCompleted` is still unit-tested by calling it directly.

## 9. UI behavior

Figma screen 06.

- Title מבחנים and the case id.
- Subtitle with the completion count, for example 0 מתוך 2 מבחנים הושלמו.
- Banner after confirmation: פרטי הרקע נעולים לעריכה, plus the sentence that tests can still be added or removed until report writing starts.
- Combobox of catalog tests not yet assigned. Button הוספת מבחן.
- Table columns: שם המבחן, סוג, סטטוס, ציון / נתון, עדכון אחרון.
- Kind labels: מבחן פנימי and מבחן חיצוני.
- Status labels: טרם התחיל, בתהליך, ממתין למסקנה, הושלם. Map `IN_PROGRESS` to בתהליך. Map `AWAITING_CONCLUSION` to ממתין למסקנה or מסקנה בתהליך. Use ממתין למסקנה when data is complete and no conclusion exists, which is the Figma Rorschach state.
- Delete on each row, with confirmation, hidden when `testsMutable` is false. When a report exists, show the Hebrew sentence that tests are frozen and that deleting the report would allow edits. The delete-report action is not on this screen until phase 9. Link or text is enough.
- First add opens the warning dialog before the POST. The dialog says background data cannot be edited after this point. Confirm and cancel are both available. Cancel does not POST.
- Row click opens `/patients/:id/tests/:patientTestId`.
- Back returns to the patient record.

Shared frame, until phase 7 fills it:

- Test name, kind, status.
- Notes field הערות נוספות, autosaved with the phase's debounce of about one second, plus שמירה that returns to the list.
- Delete and back.
- AI button visible and disabled, with helper text that the test form is not complete.
- Empty detail region with a Hebrew sentence that this test's form is not available yet. Phase 7 replaces that region.

Loading, save error, and empty selection states are required. An empty selection is valid: the list explains that no tests have been chosen.

Autosave errors show a toast and keep the typed note in the field.

## 10. Security and privacy

- Lock required for every mutation and for the test list, because the list is inside the case.
- Catalog GET is available to any authenticated user and contains no patient data.
- Notes are clinical. Do not log `content`.
- Delete confirmation is a UI requirement and a server-side freeze rule. The UI confirmation is not the authorization check.
- A user who does not hold the lock cannot delete a test by calling the API.

## 11. Testing strategy

- Catalog returns five codes.
- First POST sets `backgroundLockedAt` and `TESTS_IN_PROGRESS` and creates two `PatientTest` rows.
- Second POST with a new code does not clear `backgroundLockedAt`.
- POST of a duplicate code returns `409` and does not create a row.
- POST of an unknown code returns `422`.
- Delete removes the row and a note. Delete when a `DiagnosticReport` exists returns `409` and leaves the test.
- After that report row is removed, delete succeeds. This test inserts the report directly.
- `markCompleted` without a conclusion throws. With a conclusion, status becomes `COMPLETED`. When all tests are completed, the patient becomes `READY_FOR_REPORT`.
- Adding a test while status is `LOCKED` is rejected even if the mutability helper is called.
- Note over the max length returns `422`.
- A request without the lock returns `409`.

UI: the warning dialog blocks the first request until confirm. Manual pass of the list and the disabled AI button.

## 12. Definition of done

- A therapist can confirm a selection, see background editing disappear on the record, add another test, and delete a test.
- The same actions fail with `TESTS_LOCKED_BY_REPORT` while a report row exists, and work again after that row is gone.
- Status helpers covered by tests are the only way phase 7 will change status.
- The list matches the Figma columns and Hebrew labels closely enough to use. Pixel polish can wait for the UI pass.
- No Wechsler formula, no Claude call, and no invented test item was added.
- Lint, typecheck, and the new tests pass.

## 13. Risks and open decisions

- Creating `PatientTest` without the detail row means phase 7 must backfill empty detail rows for assignments made during this phase. Provide a small backfill in each phase 7 handler's first read: if the detail row is missing, create it. Document that in each test plan.
- The report-exists rule treats any report row as freezing tests, including an empty draft created in phase 9. That matches the master plan.
- Reopening tests after a signed report stays open. This phase does not special-case it. As long as the signed report row exists, tests stay frozen. That is the safe default.
- Score labels will be blank until phase 7. The column should still be on screen.
