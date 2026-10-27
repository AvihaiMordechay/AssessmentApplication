# Phase 7b — Bender

## 1. Objective and scope

Implement the Bender test as an internal test with two uploaded sheets, two AI conversations, and two therapist-approved scores from 0 through 4.

This phase does not encode a scoring formula. The specification gives the score to the AI, using a manual that is not in the repository. The system stores the score the therapist saves. It does not compute it from the drawing.

## 2. Specification requirements

- Spec §7.2. The therapist shows shapes to copy. The number of shapes depends on age. The patient copies them, then draws the remembered shapes on a new sheet. Both sheets are uploaded.
- First conversation: the copy sheet, a score, and a conclusion. Second conversation: the recall sheet, a score, and a conclusion, taking into account how many shapes were remembered.
- The manual maps shapes to scores from 0 to 4. The manual is not in the repository.
- Spec §10.2.8: `copy_image_key`, `recall_image_key`, `copy_score`, `recall_score`, two conclusion texts.
- Figma screen 06 shows Bender as an internal test with a value like `3 / 4`. That display means `copyScore / recallScore`.
- Master plan section 6.4. Spec §1.2 does not override this test's chapter.

## 3. Prerequisites and dependencies

- Phase 6 frame, status service, and handler interface.
- Phase 5 storage, without Textract on these images.
- Phase 8 purposes `BENDER_COPY` and `BENDER_RECALL`.
- Backfill an empty `BenderTest` row on first read if it is missing.

## 4. Architecture and design decisions

**Decision.** Two image slots, `copy` and `recall`. JPEG, PNG, or WEBP, up to 15 MB. No PDF.

**Decision.** `copyScore` and `recallScore` are integers from 0 through 4 or null. The check constraint from phase 2 is the backstop. The service rejects anything else with `422` `SCORE_OUT_OF_RANGE`.

**Decision.** The AI may propose a score inside its conclusion payload. Phase 8 defines the structured reply. This phase applies a proposal only when the therapist saves the test. Opening the conversation does not overwrite a saved score. The save body carries the score the therapist leaves in the field, whether or not they changed the proposal.

**Decision.** The system does not count shapes and does not know the age-to-card table. Add a nullable integer `shapesRecalled` so the recall conversation can receive a therapist-entered count. Check constraint: null or `0` through `30`. The upper bound is a sanity limit, not a manual rule. Spec §7.2 treats the remembered count as an input to the second conversation, and the original table has no column for it. This column is a documented schema addition. If it is rejected before implementation, put the count only in the note and say in the prompt that no separate count was collected.

**Decision.** `isDataComplete` is true when both image keys are present. Status becomes `AWAITING_CONCLUSION` at that point. `COMPLETED` requires both scores and both conclusions to be non-null. A score of 0 is valid and counts as present.

**Decision.** Score label is `copy / recall` when both scores exist, otherwise null so the list shows a dash. Do not show a single average.

**Recommendation.** Do not show per-shape error marks. The schema has no place for them, and the manual's item map is missing.

## 5. Implementation tasks

1. Add the `shapesRecalled` migration unless that column was rejected.
2. Add `BenderHandler`, service, and controller.
3. Implement the two uploads, two scores, two conclusions, and the recalled-count field.
4. Ignore any AI score that is outside 0–4. Show a Hebrew validation message and do not save it.
5. Wire two conversation buttons.
6. On save of both approved pairs, call `markCompleted`.
7. Build the form in the internal frame.
8. Write the tests in section 11 with a generated image.

## 6. Expected files and modules

```text
Server/prisma/migrations/<timestamp>_bender_shapes_recalled/migration.sql
Server/src/tests/bender/bender.module.ts
Server/src/tests/bender/bender.controller.ts
Server/src/tests/bender/bender.service.ts
Server/src/tests/bender/bender.handler.ts
Client/src/tests/bender/BenderForm.tsx
Shared/src/bender.ts
```

## 7. API contracts

Base `/api/v1/patients/:patientId/tests/:patientTestId`. Code must be `BENDER`.

### `GET /bender`

```json
{
  "copyImagePresent": true,
  "recallImagePresent": false,
  "copyScore": 3,
  "recallScore": null,
  "shapesRecalled": 6,
  "copyConclusion": "<p>…</p>",
  "recallConclusion": null
}
```

### `PUT /bender`

Body may include `copyScore`, `recallScore`, `shapesRecalled`, `copyConclusion`, and `recallConclusion`. Scores are integers or null. Conclusions are HTML or null. Success `200` with the GET body.

`422` `SCORE_OUT_OF_RANGE` for a score outside 0–4. `422` `SHAPES_RECALLED_OUT_OF_RANGE` outside 0–30.

### `POST /bender/images/:slot`, `DELETE`, and `GET .../file`

`slot` is `copy` or `recall`. Same file rules as HTP.

Conversation create uses purposes `BENDER_COPY` and `BENDER_RECALL`. The copy button is enabled when the copy image exists. The recall button is enabled when the recall image exists. The buttons do not wait for a score. The score is an output the therapist confirms.

## 8. Data model

`BenderTest` plus `shapesRecalled`.

Storage keys: `patients/{patientId}/tests/{patientTestId}/bender/{slot}`.

No per-item table.

## 9. UI behavior

Inside the internal frame:

- Two upload panels: דף ההעתקה and דף הזיכרון.
- After a conversation, the matching score field shows the proposal and remains editable. Label the source as הצעת AI until the therapist saves.
- Conclusions are editable rich text.
- `shapesRecalled` is a number field on the recall panel, optional.
- The frame's score area shows both numbers once saved, consistent with the list's `3 / 4`.
- Saved scores are labeled ציון שאושר על ידי המטפל. Do not call them official manual scores while the manual is missing.
- Notes, delete, back, and save behave as in phase 6.
- Do not display a rubric, a shape list, or age-based card counts.

If the manual is supplied later, a new plan should add the item map. This screen should not be designed as if that map already exists.

## 10. Security and privacy

- Logs record slot, byte length, and whether a score was saved. They do not record the image or the conclusion text.
- `BENDER_COPY` context: background fields, note, age, and the copy image. No recall image and no recall score.
- `BENDER_RECALL` context: background fields, note, age, `shapesRecalled`, the recall image, and the saved copy score and copy conclusion. It does not include the copy image. Spec §7.2 describes the second conversation as the memory sheet.
- Age is included because the specification says the number of shapes depends on age. The prompt must not invent the age table.
- The instruction template says the 0–4 manual text was not provided. The model must not pretend it has the official item scores. The therapist can still type a score.

## 11. Testing strategy

- Both images present moves status to `AWAITING_CONCLUSION`.
- Saving scores 0 and 4 with both conclusions sets `COMPLETED`.
- Score 5 is rejected and the stored score is unchanged.
- Score label for 3 and 4 is `3 / 4`. Score label with a null recall score is null.
- Copy context fixture contains no recall image. Recall context contains `shapesRecalled` and does not contain the copy image bytes.
- Delete removes both objects.
- A proposal of 9 from a fake AI client is not written unless the therapist submits it, and that submit is then rejected by the range check.

No test should expect a score derived from pixels.

## 12. Definition of done

- Both sheets can be uploaded, replaced, and downloaded.
- The therapist can save two in-range scores and two conclusions and see `3 / 4` in the list.
- The system never calculates a Bender score from the image.
- The missing manual is stated in the prompt source and in this plan.
- Section 11 tests pass.

## 13. Risks and open decisions

- Without the manual, AI scores are not clinically valid. The UI copy in section 9 is the mitigation.
- `shapesRecalled` is not in spec §10.2.8. Decide before the migration is shared. The default in this plan is to add it.
- The upper bound 30 is not from the manual. It only blocks nonsense.
- Age-based administration happens on paper. The software does not present stimuli.
