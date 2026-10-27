# Phase 12 — Acceptance testing and production readiness

The file is numbered 11 because that is the planning-set name. This is the last phase. It does not invent features to make a test pass. A failing acceptance test sends the work back to the phase that owns it.

## 1. Objective and scope

Prove the diagnostic workflow, the safety rules, and the operational checks with automated tests where that is practical and with a written manual script where it is not. Produce the go-live checklist.

This phase includes:

- the cross-cutting automated tests that no single phase owns
- a browser end-to-end path on staging with synthetic data
- security checks that span modules
- the production release checklist

It excludes new product behavior, real patient data, and a load-test lab beyond the basic checks below.

## 2. Specification requirements

- Spec §4 full workflow.
- Spec §9 performance, reliability, security, privacy, and Hebrew usability, at the level the specification actually states. There is no numeric SLA.
- Spec §3.2.9 locks, §3.2.7 deletion, §3.4 sign and unlock.
- The definition-of-done sections of phases 1 through 11. This phase reruns the ones that cross module boundaries.
- Figma's 11 screens are the script for the manual UI pass, together with [12-ui-integration.md](12-ui-integration.md).

## 3. Prerequisites and dependencies

- Phases 1 through 9 implemented.
- UI integration complete enough that the script can follow the Hebrew screens.
- Staging from the AWS phase, with synthetic Cognito users and no real norm file unless the clinic has already supplied one. If the norm file is absent, the Wechsler portion of the script expects the "scores unavailable" banner and does not expect an FSIQ.

## 4. Architecture and design decisions

**Decision.** Automated end-to-end tests use Playwright against the staging URL or against a local compose stack. They authenticate through the API with a test user so the suite does not depend on the Cognito hosted widgets. The custom login form gets one happy-path browser test and one wrong-password test.

**Decision.** Clinical fixtures are synthetic and live in `e2e/fixtures`. Names of real people, real schools, and real scanned reports are not allowed in that folder. A CI check can be a simple banned-pattern list only if it stays small. The real control is review.

**Decision.** AI calls in automated e2e use the fake Anthropic client when the API is started with `AI_PROVIDER=fake`. Staging manual tests may use the real API with the placeholder template and a synthetic case. Do not point a load test at the real API.

**Decision.** Performance checks are basic, because the specification says "a reasonable time" and does not give a number. On staging, the patient list with 50 synthetic rows returns in under 2 seconds at the 95th percentile of 20 requests, and a 1 MB PDF upload reaches `PROCESSING` in under 10 seconds excluding Textract. These budgets are recommendations for catching accidents, not contractual SLOs. Record the measured numbers. Do not fail the phase on Textract's own duration.

**Recommendation.** Keep Playwright in `e2e/` at the repo root so it can drive `Client/` and `Server/` together.

## 5. Implementation tasks

1. Add Playwright and a way to boot the stack with the fake AI provider and the fake Textract provider, or to point at staging.
2. Automate the cases in section 11 that do not need a human eye.
3. Write `docs/operations/release-checklist.md` from section 12. The checklist items are unchecked boxes.
4. Run the manual script once on staging and attach the result as a short note in `docs/operations/staging-rehearsal.md`: date, build id, pass or fail, and defects. No screenshots of real patients. Synthetic screenshots are optional and should not be committed if they are large.
5. Fix defects in the owning phase, then rerun the failed script steps. Do not weaken an assertion to match a bug.
6. Confirm the release checklist with the clinic items that are still open: norms, CAT/TAT assets, templates, backup retention.

## 6. Expected files and modules

```text
e2e/playwright.config.ts
e2e/fixtures/synthetic.pdf
e2e/fixtures/drawing.png
e2e/workflow.spec.ts
e2e/auth.spec.ts
e2e/locks.spec.ts
docs/operations/release-checklist.md
docs/operations/staging-rehearsal.md
```

Server test files that already exist stay in their phases. This phase adds only the tests that cross them.

## 7. API contracts

No new routes. The tests call the existing ones. A failure here is a failed contract from an earlier plan, not a reason to change the contract in this phase without updating that plan.

## 8. Data model

No schema changes. Tests create users, patients, and files and delete them afterward. On staging, prefix nothing with a real identifier. Use ages and narratives from the fixture set.

## 9. UI behavior

The manual script walks the Hebrew UI:

1. Login with a wrong password and see the error. Login with the staging user.
2. Create a case without an id on the form. See the id only after save.
3. Upload a synthetic background PDF, edit one word, approve, and download the original.
4. Cancel a second draft and confirm it never appears in the list.
5. Search by the new id. Search a non-numeric string and see an empty list.
6. Confirm test selection and see the background lock warning. Confirm background edit is gone.
7. Add HTP, Bender, Wechsler, CAT/TAT, and Rorschach if their assets and gates allow. Skip a test whose catalog is not installed and record the skip. Do not block the whole rehearsal on missing licensed images. The script's core path is: one internal test that can be completed with the fixtures on hand, plus Rorschach with the synthetic PDF, plus the report.
8. Complete those tests, including an AI start against the fake or the real staging provider.
9. Open the report, generate a draft, edit a chapter, export, and see טיוטה in the PDF.
10. Sign, confirm tests cannot be added, export again, and see no watermark.
11. Unlock, edit a chapter, sign again.
12. Delete an unsigned report on a second case and confirm a test can be deleted afterward.
13. Delete a case and confirm it disappears from the list.
14. Two browsers: the second user sees the lock and cannot open the case. After expiry or logout, they can.

The UI pass from phase 12's plan file is done before this script, so failures here are behavioral.

## 10. Security and privacy

Run these checks and record them on the checklist:

- Unauthenticated calls to patient, file, AI, and report routes return `401`.
- A user without the lock cannot download a document or delete a test.
- The client bundle contains no `ANTHROPIC_API_KEY`, no `DATABASE_URL`, and no session token.
- A log sample from the rehearsal does not contain the fixture narrative. Search the staging log group for a unique fixture sentence and expect zero hits.
- The file object is not readable from an unsigned URL.
- Response headers on the API include a basic set: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and a Content-Security-Policy on the frontend that does not allow `unsafe-eval`. Add any missing header in the AWS or client phase as a defect, not as a new feature.
- Cookies observed in the browser are `HttpOnly` and `Secure` on staging.

No penetration test is required by the specification. A focused check of access control is required. If the clinic asks for an external test, it happens before production and is added to the checklist as an extra gate.

## 11. Testing strategy

### Automated

- Auth: wrong password, logout, guarded route, CSRF header missing.
- Workflow API test: create patient, approve a faked document, assign a test, complete it through the status service and a minimal detail payload, create report, sign, reject a new test, unlock, delete unsigned report on a fresh case.
- Lock: two sessions, expiry, logout release.
- Delete: patient delete removes a conversation row and invokes storage delete.
- PDF: watermark present or absent, from phase 9, rerun in CI.
- Wechsler: production loader rejects the synthetic norm file. Already in phase 7c. Keep it in CI.
- AI: fake provider records the context and the test asserts a story from another test is absent.

Playwright covers login, create, and the lock conflict if those can run against compose. The full AI and Textract path stays on fakes.

### Manual on staging

The script in section 9, plus:

- Forgot password for the staging user.
- Remember me still logged in after the browser restarts, and a session without remember me ending when the cookie is session-only.
- PDF opens in a viewer and Hebrew is in the correct direction.
- One list request timing sample and one upload timing sample, recorded, not blocked on Textract.

### Not in this phase

- A multi-hour soak test.
- Testing with real assessments.
- Proving clinical correctness of Claude's wording. A clinician reads the placeholder output separately before real templates are approved. That sign-off is a checklist line, not an automated test.

## 12. Definition of done

The release checklist, all of which must be true before production:

- CI is green: lint, typecheck, unit, integration, and the automated e2e that do not need AWS.
- Staging rehearsal note exists, and every failed step was fixed and rerun.
- Login, lock, delete, report gate, sign, unlock, and draft-report deletion behaved as specified.
- PDF watermark checked by a person on staging.
- Bundle and log searches from section 10 were done.
- File bucket and RDS match the AWS plan's privacy checks.
- Restore drill from the AWS plan is recorded.
- Backup retention number is either accepted by the clinic or production is held.
- WISC-V norms are either loaded from a licensed file or production Wechsler scoring is left unavailable on purpose, and the clinic knows.
- CAT/TAT catalog is either loaded or that test is disabled by an empty catalog, and the clinic knows.
- Bender and HTP manuals are either reflected in replaced prompt templates or the templates still say the manual is missing, and the clinic has accepted that.
- Rorschach parser limitations are accepted.
- Clinician has approved the seven chapter titles and the active AI templates.
- Administrator accounts exist only in Cognito. Self-registration is off in the production pool.
- No real patient data was used in staging.

When every line is checked, production deploy is allowed. The checklist file is the artifact. This plan does not mark those boxes done.

## 13. Risks and open decisions

- Missing manuals and norms can slip through if the checklist is treated as paperwork. The Wechsler and CAT/TAT lines are explicit holds.
- Playwright against staging is slower and can flake on Textract. Prefer fakes in CI and one manual staging pass.
- A green test suite does not mean the clinical writing is good. Template approval stays a human step.
- The performance numbers are not in the specification. If they fail, look for an obvious bug. Do not spend the phase tuning past them.
- Open product decisions that still block a safe production launch are collected in the master plan: signed-report discard, backup retention, HTP's fifth page, the real Rorschach layout, and gender values beyond the two that are implemented. Each is a line on the checklist: accepted as the plan's default, or production waits.
