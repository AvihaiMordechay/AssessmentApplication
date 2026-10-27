# Master plan — psychological assessment application

This document is the roadmap for מַאֲרָג, the Hebrew RTL assessment workspace. Later instructions such as "Implement Phase 2 according to its plan" should start here, then follow the linked phase plan. Do not treat a task as done because it appears in a plan.

## 1. Purpose

The system lets authorized therapists manage a diagnostic case from background data through tests, AI-assisted conclusions, and a signed report. The therapist keeps the patient's real identity outside the system. The application stores a numeric case id, clinical content, files, and conversations.

AI assists wording and, where the specification says so, suggests a Bender score from drawings. It does not replace a calculation that has an explicit formula. Wechsler standard scores and composite scores are that kind of calculation. They stay in application code once licensed norms exist.

## 2. Sources and access limits

| Source | What was used | Limit |
| --- | --- | --- |
| [Assets/Docs/Assessment App – Product Specification (English).docx](../../Assets/Docs/Assessment%20App%20–%20Product%20Specification%20(English).docx) | Sections 1 through 11.3, read in full | The file is an English translation. Several screen names use "diagnosed" for the patient record. Those are treated as translation artifacts and called out below. |
| Figma Make: `https://www.figma.com/make/KpG3UR4xyzHOSxU7clmzng/Design-Diagnostic-Application-Mockups` | All 11 screens, Hebrew, desktop 1440×900, version 1.0, June 2025 | Figma MCP cannot open Make files. The preview gallery text was read. Colors, spacing, type scale, and the exact placement of the AI split panes were not recovered. UI implementation must re-check the file. |
| Repository | Empty `Client/` and `Server/` directories | No application code, manuals, norm tables, stimulus images, or prompt text exist yet. |

Screen inventory from the gallery:

1. Login
2. Patient list
3. Create / edit patient
4. Background document review
5. Patient record
6. Test list
7. Internal test (sample: Wechsler WISC-V)
8. External test (sample: Rorschach)
9. Diagnostic report, signed and locked
10. AI conversation for a test conclusion
11. AI conversation for the report

## 3. How to read these plans

Each phase plan has the same sections: objective and scope, specification requirements, prerequisites, architecture, tasks, files, API contracts, data model, UI, security, testing, definition of done, and risks.

Three labels are used throughout:

- **Requirement** — stated in the specification or in the approved Figma screens.
- **Decision** — a choice already made, including the two product decisions below. Implement it. Do not reopen it inside a later phase unless the phase plan says the decision is still open.
- **Recommendation** — a technical default. Follow it unless the phase's open-decisions section says otherwise.

## 4. Product decisions

**Decision — CAT/TAT.** The projective test is one test named CAT/TAT. Spec tables `CATGATImages`, `CATGATStories`, and `CATGATTests`, and the Figma label "CAT / GAT", are a naming error. Schema, API, and Hebrew UI use CAT/TAT. See [07d-cat-tat-test.md](07d-cat-tat-test.md).

**Decision — patient number on save.** The integer case id is allocated only when the therapist saves the new record. The create screen does not show a final number. This departs from spec §5.3 and Figma screen 03, which show a number before save. After save, the patient record shows the new id prominently. Cancelled creation persists nothing. Ids are never reused.

## 5. Architecture

```mermaid
flowchart LR
  browser[ReactClient]
  api[NestJSApi]
  db[PostgreSQL]
  files[PrivateS3]
  cognito[Cognito]
  claude[ClaudeApi]
  textract[Textract]
  browser -->|"HTTPS cookie session"| api
  api --> db
  api --> files
  api --> cognito
  api --> claude
  api --> textract
```

| Concern | Technology | Notes |
| --- | --- | --- |
| Frontend | React + TypeScript | Vite. Hebrew, `dir="rtl"`, `lang="he"`. |
| Backend | NestJS + TypeScript | REST only. No Claude or Textract calls from the browser. |
| Database | PostgreSQL | Amazon RDS in production. Not exposed to the internet. |
| ORM | Prisma | Migrations are the only schema change path. |
| Auth | Amazon Cognito | Self-registration disabled. NestJS holds the session. |
| Files | Amazon S3, private | MinIO locally. Short-lived download URLs. |
| OCR | Amazon Textract | Printed text, scanned PDFs, tables, and charts. Not handwriting. Not drawings. |
| Drawings and conclusions | Anthropic Claude API | Backend only. |
| Frontend hosting | S3 + CloudFront | Production, phase documented in [10-security-and-aws.md](10-security-and-aws.md). |
| Backend hosting | AWS App Runner | Container. |
| Secrets | AWS Secrets Manager | Locally, untracked `.env` files. |
| Logs | Amazon CloudWatch | No clinical body text in logs. |
| Transport | HTTPS | TLS terminates at CloudFront and App Runner. |

### 5.1 Repository layout

```text
Client/     React application
Server/     NestJS application and Prisma
Shared/     Enums and Zod schemas imported by Client and Server
docs/plans/ These plans
```

npm workspaces at the repository root. Node.js 22 LTS. TypeScript `strict` is on. `any` is not used for request bodies, entities, or Claude payloads.

### 5.2 Why the extra libraries exist

| Library | Why it is needed |
| --- | --- |
| Zod in `Shared/` | One contract for client forms and NestJS validation. The server remains authoritative. |
| Tailwind CSS and Radix UI | The Figma UI is a custom clinical workspace, not a stock kit. Radix supplies accessible behavior; Tailwind supplies RTL-friendly layout. |
| Tiptap | Figma shows bold, italic, lists, and headings on extracted text, conclusions, and report chapters. Store sanitized HTML. |
| Amazon Textract | Spec §8.3 requires OCR of printed text, scanned tables, and charts. Textract stays inside AWS. |
| Headless Chromium | Hebrew RTL PDF export has to match the report layout. A browser print pipeline does that more reliably than a low-level PDF API. |
| MinIO | Local private-bucket behavior without an AWS account. |
| Docker Compose | Local PostgreSQL and MinIO. |

Do not add another framework, state library, or AI provider without updating this section.

### 5.3 Backend modules

| Module | Responsibility | Introduced |
| --- | --- | --- |
| `HealthModule` | Liveness and database connectivity | Phase 1 |
| `AuthModule` | Cognito login, cookies, logout, current user | Phase 3 |
| `UsersModule` | Local user row mapped from Cognito `sub` | Phase 3 |
| `FilesModule` | Storage port, private upload, download URLs | Phase 5 |
| `ExtractionModule` | Textract jobs and review state | Phase 5 |
| `PatientsModule` | Cases, locks, workflow status, duplication, deletion | Phase 4 |
| `DocumentsModule` | Background documents attached to a case or a draft | Phases 4 and 5 |
| `TestsModule` | Catalog, assignment, shared status rules | Phase 6 |
| `HtpModule`, `BenderModule`, `WechslerModule`, `CatTatModule`, `RorschachModule` | Test-specific data | Phase 7 |
| `AiModule` | Templates, conversations, Claude calls, token accounting | Phase 8 |
| `ReportsModule` | Seven chapters, sign, unlock, PDF | Phase 9 |
| `AuditModule` | Extension: sign, unlock, delete events | Phase 2 table, written by later phases |

Business rules live in injectable services, not in controllers. Controllers validate, call a service, and map errors. Prisma is accessed through repositories or services in the owning module. Tests do not reach into another test's tables except through `TestsModule`.

### 5.4 Frontend structure

```text
Client/src/
  app/            router, providers, RTL document setup
  api/            fetch client, error mapping, no tokens in localStorage
  auth/           login, logout, route guard
  patients/       list, create, edit, record
  documents/      review screen
  tests/          shared test chrome and catalog
  tests/htp|bender|wechsler|cat-tat|rorschach
  ai/             shared conversation pane
  reports/        chapters, sign, export
  components/     buttons, fields, dialogs, tables, toasts
```

React Router. Server state through a thin fetch layer. Do not put clinical records in `localStorage`. A draft's UUID may live in session memory for the create flow only.

### 5.5 API conventions

- Base path: `/api/v1`.
- JSON. Dates are ISO-8601 in UTC.
- Authenticated routes require the session cookie. `GET /api/v1/health` is public.
- Error body:

```json
{
  "code": "PATIENT_LOCKED",
  "message": "This record is locked by another user.",
  "details": {}
}
```

- `code` is stable. The client maps it to Hebrew. `message` is for logs and developers.
- Validation errors use `422` and `code: "VALIDATION_ERROR"` with field details.
- List body: `{ "items": [], "page": 1, "pageSize": 20, "total": 0 }`. `page` is 1-based. Default page size 20, maximum 100.
- A successful create returns `201` and the resource. Delete returns `204`.
- Conflict, including an active edit lock, returns `409`.
- Missing resources return `404`. Forbidden returns `403`. Unauthenticated returns `401`.

### 5.6 Session and lock defaults

These are recommendations, not spec numbers. Spec §3.1.4 requires a session that survives navigation and ends on logout, browser close, or expiry. Spec §3.2.9 requires the server to expire stale edit locks.

| Setting | Default |
| --- | --- |
| Access token lifetime | 1 hour |
| Refresh token, normal | 8 hours |
| Refresh token, "remember me" | 7 days |
| Cookie | `HttpOnly`, `Secure`, `SameSite=Lax`, parent domain shared by the app and the API |
| Edit lock TTL | 15 minutes, refreshed by a heartbeat every 60 seconds |
| Draft upload retention | 24 hours, then delete the files |

Use one registrable domain for the site and the API so the cookie is same-site. CORS allows only that site origin and allows credentials. State-changing requests require a custom header so a foreign page cannot submit them.

Closing the browser should call logout with `navigator.sendBeacon` or `fetch` keepalive. The server still expires locks when the TTL passes, because the close event is unreliable.

## 6. Domain model

```mermaid
flowchart TD
  user[User]
  patient[Patient]
  draft[DraftSession]
  staged[StagedDocument]
  doc[BackgroundDocument]
  catalog[TestCatalog]
  patientTest[PatientTest]
  note[TestNote]
  htp[HtpTest]
  bender[BenderTest]
  wechsler[WechslerTest]
  catImage[CatTatImage]
  catTest[CatTatTest]
  catStory[CatTatStory]
  rorschach[RorschachTest]
  template[AiInstructionTemplate]
  conversation[AiConversation]
  message[AiMessage]
  report[DiagnosticReport]
  section[ReportSection]
  user --> patient
  draft --> staged
  patient --> doc
  patient --> patientTest
  catalog --> patientTest
  patientTest --> note
  patientTest --> htp
  patientTest --> bender
  patientTest --> wechsler
  patientTest --> catTest
  patientTest --> rorschach
  catTest --> catStory
  catImage --> catStory
  patient --> conversation
  patientTest --> conversation
  template --> conversation
  conversation --> message
  patient --> report
  report --> section
  report --> conversation
```

`DraftSession` is not a patient and has no case number. It exists so files can be extracted before save. Details and constraints are in [02-database-schema.md](02-database-schema.md).

### 6.1 Statuses

Patient `processStatus`, stored and updated only by the server:

| Status | Meaning |
| --- | --- |
| `DRAFT` | Saved. Test selection is not confirmed. Background is editable. |
| `TESTS_IN_PROGRESS` | Selection confirmed. At least one selected test is not `COMPLETED`. Background is locked. |
| `READY_FOR_REPORT` | Every selected test is `COMPLETED`. No report content yet. |
| `REPORT_IN_PROGRESS` | A report draft exists and is unsigned. Tests cannot be changed unless the draft is deleted. |
| `LOCKED` | The report is signed. Report text is read-only until unlock. |

Edit lock fields are separate: `lockedByUserId` and `lockExpiresAt`. Figma's "someone is editing" row is this lock, not a workflow status.

Patient test `status`:

| Status | Meaning |
| --- | --- |
| `NOT_STARTED` | Assigned, no saved answers or file. |
| `IN_PROGRESS` | Some data is saved. Required data is still missing. |
| `AWAITING_CONCLUSION` | Required data is saved. No therapist-approved conclusion yet. |
| `COMPLETED` | Required data and the approved conclusion are saved. |

The report screen is available only when every selected test is `COMPLETED`. That reading combines spec §4.4 ("after completing all selected tests"), spec §6.4 (the report context includes conclusions), and the Figma status "waiting for conclusion."

### 6.2 Test catalog

| Code | Hebrew name in the UI | Kind | Score |
| --- | --- | --- | --- |
| `HTP` | HTP — בית, עץ, אדם | Internal, with image uploads | No system score |
| `BENDER` | בנדר | Internal, with two sheet uploads | AI suggests two integers, 0–4; therapist approves |
| `WECHSLER` | וכסלר WISC-V | Internal, raw scores entered by the therapist | System calculates scaled and composite scores when norms exist |
| `CAT_TAT` | CAT/TAT | Internal | No system score |
| `RORSCHACH` | רורשאך | External PDF | Scores come from the external file, not from this system |

One row per test code per patient. A unique constraint enforces that.

### 6.3 Report chapters

One report per patient. Re-signing replaces it. Chapters, in order, from Figma screens 09 and 11:

1. `REFERRAL_REASON` — סיבת הפנייה
2. `DEVELOPMENTAL_BACKGROUND` — רקע התפתחותי ולימודי
3. `CLINICAL_IMPRESSION` — התרשמות במהלך האבחון
4. `COGNITIVE_FINDINGS` — ממצאים קוגניטיביים
5. `EMOTIONAL_FINDINGS` — ממצאים רגשיים
6. `SUMMARY_AND_DIAGNOSIS` — סיכום ואבחנה
7. `RECOMMENDATIONS` — המלצות

The specification says the report has a fixed professional structure and does not list the chapters. The Figma structure is the one to implement.

### 6.4 What is deterministic and what is AI

| Test | Deterministic | AI |
| --- | --- | --- |
| HTP | None | Three conversations: drawings, stories, then both |
| Bender | None in the supplied sources. The 0–4 mapping is described as something the AI applies from the manual. | Copy-sheet conversation and recall-sheet conversation. Each suggests a score and a conclusion. The therapist saves the approved values. |
| Wechsler | Scaled scores and index composites, including FSIQ, from raw scores and the norm tables | One conversation that explains the scores. It must not return the scores. |
| CAT/TAT | None | One conversation per selected card, then one integrative conversation |
| Rorschach | None. The external software already scored the protocol. | One conversation over the extracted text and structured values |
| Final report | Chapter order and the gate that all tests are complete | Draft and revisions inside the seven chapters |

Spec §1.2 says AI helps formulate scores. The test chapters are more specific. Follow the table above where they differ.

## 7. Workflow gates

1. Create or duplicate background, optionally upload documents, review extracted text, save. The case id appears after save.
2. Confirm test selection once. The UI warns that background will lock. Confirmation locks background permanently for that case.
3. Add, edit, or delete tests until a report row exists.
4. Open the report only when every selected test is `COMPLETED`. Starting the report freezes tests.
5. Delete an unsigned report, after confirmation, to edit tests again.
6. Sign stores `signedAt` and `signedByUserId` and sets `LOCKED`. Export of a draft PDF is watermarked טיוטה. Export of a signed report is not.
7. Unlock sets the report back to draft and writes an audit event. It does not unlock tests. Whether a signed report may later be discarded so tests can change is open. See section 11.

Other users see a locked case in the list and cannot open it. Spec §3.2.9 also says they can see that it is being edited. The list satisfies that. Spec §5.2 says they cannot enter. Entry stays blocked.

## 8. Phase map

| Phase | Plan | Depends on | Produces |
| --- | --- | --- | --- |
| 0 | This file | Specification and Figma | Rules for every later phase |
| 1 | [01-project-foundation.md](01-project-foundation.md) | Phase 0 | Workspaces, tooling, health check, local Postgres |
| 2 | [02-database-schema.md](02-database-schema.md) | Phase 1 | Prisma schema, migration, integrity tests |
| 3 | [03-authentication.md](03-authentication.md) | Phase 2 | Cognito session, route guards, user rows |
| 5 | [05-file-processing.md](05-file-processing.md) | Phases 2 and 3 | Private storage, staging, extraction, review API |
| 4 | [04-patient-management.md](04-patient-management.md) | Phases 3 and 5 | Case list, create, edit, duplicate, delete, locks |
| 6 | [06-test-infrastructure.md](06-test-infrastructure.md) | Phase 4 | Catalog, assignment, status rules, shared UI chrome |
| 8 | [08-claude-integration.md](08-claude-integration.md) | Phases 2 and 3. Test context is richer after phase 6. | Claude gateway, history, templates, retries |
| 7 | [07a](07a-htp-test.md) through [07e](07e-rorschach-test.md) | Phases 6 and 8 | Each test's data, screens, and conversations |
| 9 | [09-diagnostic-report.md](09-diagnostic-report.md) | Phases 7 and 8 | Report draft, edit, sign, unlock, PDF |
| 10 UI | [12-ui-integration.md](12-ui-integration.md) | The screens introduced earlier | Shared chrome, RTL, empty and error states, design pass |
| 11 AWS | [10-security-and-aws.md](10-security-and-aws.md) | A working application | Production AWS, IAM, backups, CI/CD |
| 12 | [11-testing-and-release.md](11-testing-and-release.md) | The feature phases | Cross-cutting acceptance and release checklist |

Phase 5 is implemented before phase 4. Create and edit must stage files before a patient row exists. Phase 8 is implemented before the individual test screens so they share one conversation service. Each test plan separates data entry, which needs phase 6, from live Claude calls, which need phase 8.

UI components are built with the phase that introduces the screen. [12-ui-integration.md](12-ui-integration.md) is the consistency pass, not the first time a screen exists.

Security controls that must exist before feature work is considered safe are listed in [10-security-and-aws.md](10-security-and-aws.md) under "controls from the first phases." Production account setup stays in that later phase.

### 8.1 Recommended build order

1. Phase 1 — foundation
2. Phase 2 — schema
3. Phase 3 — authentication
4. Phase 5 — file platform
5. Phase 4 — patient workflows
6. Phase 6 — test infrastructure
7. Phase 8 — Claude service
8. Phase 7 — HTP, Bender, Wechsler, CAT/TAT, Rorschach, in that order
9. Phase 9 — diagnostic report
10. UI integration pass
11. Production AWS and security hardening
12. Acceptance and release

Wechsler can be built as a data-entry shell before real norms arrive. Do not ship clinical Wechsler scores computed from invented tables.

## 9. Contradictions and resolutions

| Topic | Conflict | Resolution |
| --- | --- | --- |
| Projective test name | Spec §7.4 title and the requested plan name say CAT/TAT. Spec §10.2.10–10.2.12 and Figma say CAT/GAT. | Decision: CAT/TAT everywhere in the product. |
| When the case id appears | Spec §5.3 and Figma screen 03 allocate it when the create screen opens. Spec §5.3 also says cancel creates nothing. | Decision: allocate on successful save only. Never reuse an id. |
| Login identifier | Spec §3.1.1 says username and password. Spec §5.1 and Figma say email and password. | Email and password. |
| First screen after login | Spec §5.1 says the diagnostic screen. Spec §5.2 says the patient list is the landing screen. | Patient list. |
| Record in use | Spec §5.2 blocks entry. Spec §3.2.9 says others can see the edit state and cannot change data. | Show the lock on the list. Block entry. No read-only case view in v1. |
| PDF export | Spec §3.4.5 exports the approved report. Spec §5.9 exports once a report exists. Workflow §4.4 exports after signing. | Export whenever report content is saved. Draft PDFs carry a טיוטה watermark. Signed PDFs do not. |
| Unlock | Spec §5.9 says unlock while the diagnosis is in progress. Spec §3.4.7 and Figma unlock a locked report. | Unlock is available only from `LOCKED`. |
| Back navigation on the report | Spec §5.9 says back goes to the diagnostics screen. | Back goes to the patient record. |
| AI and scores | Spec §1.2 says AI helps formulate scores. Spec §7.3 says the system calculates Wechsler scores. | Section 6.4 of this file. |
| Missing tables | Spec §10.1 lists AI templates, conversations, messages, and the final report. Spec §10.2 does not define them. | Designed in phase 2. |
| Patient columns | Screens need a background narrative, a document file name, and an edit lock. The Patients table has none of these. | Added in phase 2 and documented there as schema gaps. |
| HTP page count | Spec §7.1 says five pages. Spec §10.2.7 has four images. Figma says "house, tree, person." | Implement the four schema images. Do not invent a fifth subject. |
| Bender summary | Schema stores two integers, 0–4. Figma shows `3 / 4`. | Display `copyScore / recallScore`. |
| Wechsler battery | Figma shows six subtests and four indexes plus FSIQ. WISC-V primary scoring also has Fluid Reasoning and more subtests. No norm table is in the repo. | UI pattern follows Figma. The data model can hold the primary indexes. Real conversion waits for licensed tables. |
| Rorschach fields | Spec stores `extracted_text`. Figma shows a fixed index list that mixes Comprehensive System and R-PAS names. | Store the file, the text, and editable JSON. The UI starts with the indexes shown in Figma. Do not claim a full system. |
| Digital signature | Figma says "signed digitally." Spec §3.4.6 says approval inside the app is enough and a legal electronic signature is not required. | Store user id and timestamp. The badge must not be implemented as a qualified signature. |
| Forgot password and remember me | Present in Figma, absent from the spec. | Include both. They do not add self-registration. |
| External test delete | Spec §5.8 lists delete in navigation and omits a delete-test button in the element list. The internal screen has one. | Both screens can delete the test after confirmation. The external screen can also replace or delete the file. |
| Autosave and Save | Spec §3.3.8 and §3.4.4 require continuous save. The screens also have Save buttons that navigate away. | Debounced autosave, plus Save, which persists and navigates as the screen spec says. |
| Users and roles | Spec §3.1.3 gives every logged-in user full access to every case. | No roles and no per-therapist filter in v1. This is a privacy risk and stays visible in the security plan. |

## 10. Requirements trace

| Spec | Covered by |
| --- | --- |
| §1–2 purpose and background | This file, product framing only |
| §3.1 users, login, logout, session | [03-authentication.md](03-authentication.md) |
| §3.2 patient records, search, duplicate, delete, status, lock | [04-patient-management.md](04-patient-management.md) |
| §3.3 test selection, progress, external download | [06-test-infrastructure.md](06-test-infrastructure.md) and phase 7 plans |
| §3.4 report create, edit, save, export, sign, unlock | [09-diagnostic-report.md](09-diagnostic-report.md) |
| §4 workflows | Phases 4, 6, 7, and 9 |
| §5.1–5.5 screens through the patient record | Phases 3, 4, 5, and [12-ui-integration.md](12-ui-integration.md) |
| §5.6–5.8 test screens | Phases 6 and 7 |
| §5.9–5.11 report and AI screens | Phases 8 and 9 |
| §6 AI | [08-claude-integration.md](08-claude-integration.md) |
| §7.1–7.5 tests | [07a](07a-htp-test.md) through [07e](07e-rorschach-test.md) |
| §8 files | [05-file-processing.md](05-file-processing.md) |
| §9 non-functional | This file, [10-security-and-aws.md](10-security-and-aws.md), [11-testing-and-release.md](11-testing-and-release.md) |
| §10 database | [02-database-schema.md](02-database-schema.md) |
| §11 architecture and AWS | This file and [10-security-and-aws.md](10-security-and-aws.md) |

Nothing in sections 3 through 11 is intentionally left without a plan. Items that cannot be implemented safely until missing clinical material arrives are listed in section 11, not dropped.

## 11. Open decisions

| Item | Why it is open | Recommendation while it stays open |
| --- | --- | --- |
| Hebrew WISC-V norms and the exact subtest set | Not in the repository. Copyrighted. Figma is a partial sample. | Build the entry form and a scorer interface. Use synthetic fixtures in tests. Refuse to present clinical scaled scores until licensed tables are loaded. |
| HTP and Bender manuals | Spec says available. They are not in the repo. | Ship upload and conversation plumbing. Prompt files stay placeholders that state the manual text is missing. |
| CAT/TAT images and sample stories | About 40 images are required. They are copyrighted and absent. | Seed an empty catalog. Block card selection in production until assets are supplied. |
| Rorschach source software | Figma mixes two scoring systems. | Editable fields for the indexes shown in the design, plus the raw extracted text. |
| HTP fifth page | Spec §7.1 versus four image columns. | Four images only. |
| Editing tests after a signed report | Unlock edits the report. Deleting a report is specified before the report is finished, not after a signature. | Do not reopen tests after signing until this is decided. |
| Backup copies of deleted patients | Spec §3.2.7 leaves this open. | Delete the live database row and the live objects. Document backup retention in the AWS phase before production. |
| Gender values beyond male and female | The enum has no values in the spec. Figma shows female as sample data. | `MALE` and `FEMALE`, labels זכר and נקבה. |
| Audit log | The spec has `updated_at` and `updated_by` only. Sign, unlock, and delete need an actor trail. | Add `AuditEvent` in phase 2 as an extension. Do not store conclusion or report text in it. |
| Session and lock durations | Spec requires expiry and does not give numbers. | Use section 5.6. |

## 12. Privacy rules for every phase

- The database stores the case id, gender, age at assessment, birth year, background narrative, clinical files, scores, conclusions, and report text. It does not store the patient's name, national id, phone, address, or school name as structured identity fields. The narrative is free text; the UI tells the therapist not to type direct identifiers. That warning is not a technical guarantee.
- Logs may include ids, status codes, durations, and error codes. They must not include document text, stories, conclusions, report chapters, or file bytes.
- Claude requests are built server-side from an allow-list per conversation type. See [08-claude-integration.md](08-claude-integration.md).
- Every logged-in user can read every case in v1. Say that in the administrator documentation.

## 13. Definition of done for the planning set

The planning set is complete when every file in section 8 exists, the resolutions in section 9 match the phase plans, and a later session can implement one phase from its plan plus this file without re-reading the whole specification.

## 14. First phase to implement

Implement [01-project-foundation.md](01-project-foundation.md) first. Do not start the Prisma domain model until phase 1's health check runs against local PostgreSQL.
