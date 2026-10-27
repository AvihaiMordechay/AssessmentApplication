# Phase 7c — Wechsler WISC-V

## 1. Objective and scope

Implement WISC-V raw-score entry, a deterministic scoring interface, and one AI conversation that explains scores the system has already calculated.

This phase must not invent norm tables, scaled-score conversions, or index formulas. Until licensed Hebrew WISC-V tables are supplied, the screen collects raw scores and refuses to present clinical scaled or composite scores.

## 2. Specification requirements

- Spec §7.3. The therapist enters raw scores obtained during administration. The system calculates standard scores and composite scores from the manual. An AI conversation then explains the raw, standard, and composite scores.
- The manual is stated as available. It is not in the repository. No subtest list, no norms, and no edition appear in the specification.
- Spec §10.2.9 JSON columns and a conclusion.
- Figma screens 06 and 07 show וכסלר WISC-V, six sample subtests (קוביות, צד שווה, ספרות, מטריצות, אוצר מילים, קידוד), FSIQ, and four indexes: הבנה מילולית, חשיבה חזותית, זיכרון עבודה, מהירות עיבוד. Fluid Reasoning is not on the mock. That mock is a visual sample, not the full primary battery.
- Master plan section 6.4. The system, not Claude, owns the arithmetic.

## 3. Prerequisites and dependencies

- Phase 6 frame and status service.
- Phase 8 purpose `WECHSLER`.
- A licensed norm file is a prerequisite for turning clinical scoring on. It is not a prerequisite for building the entry form, the scorer interface, or the tests that use synthetic fixtures.

Backfill an empty `WechslerTest` row on first read.

## 4. Architecture and design decisions

**Decision.** The edition in the product is WISC-V, because that is what the approved screen shows. Other Wechsler editions are out of scope.

**Decision.** `WechslerScorer` is an interface: `score(rawScores, norms) -> { standardScores, compositeScores }`. The production implementation loads norms from a server-side file path configured by `WISC_NORMS_PATH`. If the variable is unset or the file fails validation, `scoringAvailable` is false and the service leaves `standardScores` and `compositeScores` as `{}`.

**Decision.** Synthetic fixtures used in unit tests live under `Server/test/fixtures/wisc/` and start with a header comment that they are not WISC-V norms and must not be used for a real case. They exist to prove the scorer applies a supplied table. They are not loaded when `NODE_ENV` is production.

**Decision.** The AI request is rejected with `409` `SCORES_NOT_CALCULATED` while scoring is unavailable or the composite object is empty. Claude must not be asked to estimate FSIQ.

**Decision.** When a real norm file is present, the scorer writes standard and composite scores on save of raw scores. The therapist cannot type over a calculated scaled score. They can change raw scores, which recalculates. The conclusion remains editable.

**Decision.** The JSON shape, once norms exist, is expected to grow. For the shell, store raw scores as a map of subtest code to integer. Do not hard-code the six Figma subtests as the complete battery. Ship the form with a subtest list loaded from the same norm package: code, Hebrew label, and raw-score maximum. When the package is absent, show the six Figma rows as labels for data entry only, and show a banner that scaled scores are unavailable. Those six codes are `BD`, `SI`, `DS`, `MR`, `VC`, `CD`, matching the mock's Hebrew names. They are entry fields, not a claim that FSIQ can be computed from them.

**Recommendation.** The norm package format is a JSON file the clinic's licensee prepares outside the repo:

```json
{
  "edition": "WISC-V",
  "locale": "he",
  "subtests": [{ "code": "BD", "labelHe": "קוביות", "rawMin": 0, "rawMax": 60 }],
  "indexes": ["VCI", "VSI", "FRI", "WMI", "PSI", "FSIQ"],
  "tables": []
}
```

`tables` stays empty in git. The loader rejects a package whose `edition` is not `WISC-V` or whose tables are empty, and then behaves as if scoring is unavailable. Do not commit a filled `tables` array.

**Decision.** Index formulas are part of the licensed package, not constants typed from memory in this repository. The scorer reads weights from the package. If the weights are missing, it does not apply a remembered WISC-V formula.

## 5. Implementation tasks

1. Add the Zod schemas for raw scores, the norm package, and the scorer result in `Shared/` or in the server module. Raw score values are integers inside the package min and max. Unknown subtest codes are `422`.
2. Implement `FileWechslerScorer` and `UnavailableWechslerScorer`.
3. Add get and put for raw scores. Put runs the scorer when available and persists all three JSON columns in one transaction.
4. Add conclusion save.
5. Add the context builder input: raw, standard, and composite JSON, note, and background fields. No image of a protocol unless one was stored, and this test does not store a protocol file.
6. Build the Figma-style screen: raw column editable, scaled column read-only, composite summary, banner when scoring is off.
7. Enable the AI button only when `scoringAvailable` is true and FSIQ or the package's required composite is present. Which composite is required comes from the package. If the package does not say, require `FSIQ`.
8. Tests use the synthetic fixture only.
9. Document in the README how a licensee drops the norm file on the server. Do not include a sample of real numbers.

## 6. Expected files and modules

```text
Server/src/tests/wechsler/wechsler.module.ts
Server/src/tests/wechsler/wechsler.controller.ts
Server/src/tests/wechsler/wechsler.service.ts
Server/src/tests/wechsler/wechsler.handler.ts
Server/src/tests/wechsler/wechsler-scorer.ts
Server/src/tests/wechsler/norms-loader.ts
Server/test/fixtures/wisc/synthetic-norms.json
Client/src/tests/wechsler/WechslerForm.tsx
Shared/src/wechsler.ts
```

## 7. API contracts

Base `/api/v1/patients/:patientId/tests/:patientTestId`. Code must be `WECHSLER`.

### `GET /wechsler`

```json
{
  "scoringAvailable": false,
  "subtests": [
    { "code": "BD", "labelHe": "קוביות", "rawScore": 42, "standardScore": null }
  ],
  "composites": [],
  "conclusion": null,
  "note": "…"
}
```

The note is also available on the shared test resource. Including it here avoids a second round trip. When scoring is available, `standardScore` and `composites` are filled from the last calculation. `composites` items are `{ "code", "labelHe", "score" }`.

### `PUT /wechsler/raw-scores`

Body: `{ "scores": { "BD": 42, "SI": 28 } }`. Partial maps are merged into `rawScores`. Success `200` with the GET body. A raw score outside the package range is `422` `RAW_SCORE_OUT_OF_RANGE`. When scoring is unavailable, the raw scores still save, standard and composite stay empty, and `scoringAvailable` is false.

### `PUT /wechsler/conclusion`

Body `{ "html": "<p>…</p>" }`. Allowed when status is `AWAITING_CONCLUSION` or `COMPLETED`. Success `200`.

`markAwaitingConclusion` runs when every subtest the package marks as required has a raw score. When no package is loaded, required means the six display subtests all have raw scores. That advances status only. It does not invent scaled scores. `markCompleted` runs when the conclusion is saved and, if scoring is available, the required composite exists. If scoring is unavailable, a conclusion may still be saved but `markCompleted` is not called. The test remains `AWAITING_CONCLUSION`. The report gate therefore stays closed until real scores exist. That is intentional.

Conversation purpose `WECHSLER` is rejected while scores are unavailable.

## 8. Data model

`WechslerTest.rawScores`, `standardScores`, `compositeScores`, and `conclusion`.

Example when a future package has calculated scores:

```json
{
  "rawScores": { "BD": 42 },
  "standardScores": { "BD": 12 },
  "compositeScores": { "FSIQ": 108, "VCI": 106, "VSI": 112, "WMI": 97, "PSI": 102 }
}
```

Do not treat the numbers in the Figma mock as expected outputs.

No new table. The norm file is outside the database.

## 9. UI behavior

Figma screen 07 is the layout target:

- Title וכסלר WISC-V, internal, case id, status.
- Regions for test data, calculated scores, and clinical conclusion.
- Table: תת־מבחן, ציון גלם, ציון תקן. The mock's מצב column ("תקין") is not backed by a rule in the specification. Omit it until a licensed classification band is supplied. Do not mark a score "normal" from a hardcoded cutoff.
- Raw inputs are editable while tests are mutable.
- Scaled scores and the FSIQ summary are read-only. When scoring is off, those cells show "—" and a banner says the norm tables are not installed, so no standard score is shown.
- The FSIQ graphic in the mock (85, 108, 130) can be drawn only from calculated numbers. Hide the graphic when scoring is off.
- Notes field as in the mock.
- Conclusion rich text and פתיחת שיחת AI.
- Delete, back, and save as in the shared frame.
- Loading and save errors as elsewhere.

Check spacing against the Make file during the UI pass. The missing Fluid Reasoning index should not be added as a fake row. When the norm package lists FRI, the summary gains a row without a redesign of the page.

## 10. Security and privacy

- The norm file is server-only. It is not copied into `Shared/` and not imported by the client.
- Logs may include subtest codes and whether scoring ran. They must not include the raw score map. Raw scores are clinical.
- Claude context, only after calculation: age, gender, birth year, narrative, approved background text, note, and the three JSON objects. The instruction says to explain the given numbers and not to recompute them. If a number seems inconsistent, the model says so and does not replace it.
- Do not send the norm tables to Claude.

## 11. Testing strategy

- With the synthetic fixture, a known raw-score map produces the fixture's expected scaled score and composite. The assertion is against the fixture file, and the test name includes "synthetic".
- With no norm path, put raw scores, assert JSON standard scores stay `{}`, and assert the AI route returns `SCORES_NOT_CALCULATED`.
- A raw score above `rawMax` is rejected.
- The therapist cannot PATCH a standard score. No such field exists on the write route.
- Conclusion save does not set `COMPLETED` when scoring is unavailable.
- Conclusion save sets `COMPLETED` when the synthetic scorer returned FSIQ.
- A prompt-builder test asserts the norm table body is absent from the outgoing context.
- Production boot with `WISC_NORMS_PATH` pointing at the synthetic file fails the loader if `NODE_ENV=production`. Add a `synthetic: true` flag on the fixture and reject it in production.

No test uses a published WISC-V norm value as an expected clinical result.

## 12. Definition of done

- Raw scores can be entered, saved, and reloaded.
- With no license file, the UI shows no scaled score and no FSIQ, and the report cannot treat the test as complete.
- With a synthetic file in test, the scorer output matches that file and the AI gate opens.
- The client bundle does not contain the fixture's numbers. Verify with a search of the built client assets.
- The README tells an operator where to put a real file and what the package must contain, without embedding the tables.
- Section 11 passes.

## 13. Risks and open decisions

- The real subtest set, raw maxima, index weights, and Hebrew norms are unknown. The six Figma rows are a temporary entry list.
- A wrong norm file would silently produce wrong clinical numbers. The loader checks edition and locale. It cannot prove the numbers are the Hebrew WISC-V tables. The clinic is responsible for the file's license and accuracy.
- FSIQ classification bands and the word תקין are not specified. They stay out.
- If the clinic uses WAIS or WPPSI as well, that is a new test code and a new plan, not a flag on this screen.
- Age bands inside the norms are part of the missing package. Do not implement an age-band lookup from memory. The scorer reads the band the package tells it to use for the patient's age.
