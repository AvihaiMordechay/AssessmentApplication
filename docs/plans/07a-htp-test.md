# Phase 7a — HTP

## 1. Objective and scope

Implement the HTP test: four drawing uploads, an optional story for each, three separate AI conversations, and the therapist-approved conclusions.

This phase includes the detail handler, the internal-test screen for HTP, file upload through the phase 5 storage port, status transitions, and the calls into the phase 8 conversation API. It does not include a numeric score. It does not include OCR of the drawings.

## 2. Specification requirements

- Spec §7.1. The therapist uploads drawings of a house, a tree, a boy, and a girl. Each drawing may have a story. Three conversations: images only, stories only, then images and stories together.
- Spec §7.1 says the manual is available and scoring is not. The manual is not in the repository. Do not invent interpretation rules or a fifth drawing.
- Spec §10.2.7 columns.
- Spec §5.7 internal test screen, adapted to uploads because HTP is an internal test that still has files. It does not use the external-test screen.
- Figma lists "HTP — בית, עץ, אדם" as an internal test with no score.
- Master plan section 6.4 and the four-image resolution of the five-page conflict.

## 3. Prerequisites and dependencies

- Phase 6 handler interface, status service, test frame, and mutability rules.
- Phase 5 storage port. Extraction is not used.
- Phase 8 conversation API for purposes `HTP_IMAGES`, `HTP_STORIES`, and `HTP_OVERALL`. The form can be built against that API's contract before the live Claude call is switched on. Do not add a second HTTP client for Claude here.

If a `PatientTest` exists without an `HtpTest` row, create the empty detail row on first read.

## 4. Architecture and design decisions

**Decision.** Four slots, fixed: `house`, `tree`, `boy`, `girl`. Each slot has an optional image and an optional story. There is no free-form extra page.

**Decision.** Images are JPEG, PNG, or WEBP, up to 15 MB, same magic-byte rules as phase 5. PDF is not accepted for a drawing slot. A multi-page PDF is not split into drawings.

**Decision.** Data is complete for the image conversation when all four image keys are non-null. Data is complete for the story conversation when at least one story is non-empty. The overall conversation can start only after both `imageConclusion` and `storyConclusion` are non-empty. The test becomes `AWAITING_CONCLUSION` when all four images are saved. It becomes `COMPLETED` only when `overallConclusion` is non-empty and the therapist has saved it.

**Decision.** Stories are plain text, max 10_000 characters each. They are not rich text. Conclusions are sanitized HTML, same allow-list as phase 5.

**Decision.** Replacing an image deletes the previous object after the new one is stored. Clearing a story does not delete the image.

**Decision.** The image conversation's context is the four images and the background fields allowed in section 10. It must not include the stories. The story conversation includes stories and must not include image bytes. The overall conversation includes both. Phase 8 enforces this. This phase passes `purpose` and does not assemble the Claude payload itself.

**Recommendation.** Show the four slots in the order house, tree, boy, girl, with Hebrew labels בית, עץ, ילד, ילדה.

## 5. Implementation tasks

1. Add `HtpHandler` implementing create, storage keys, score label `ללא ציון`, and `isDataComplete` when all four images exist.
2. Add get and put endpoints for the detail payload.
3. Add per-slot upload and delete.
4. On save of images or stories, call `markInProgress` or `markAwaitingConclusion` according to section 4.
5. Wire three AI entry points to phase 8. Each shows its own saved conclusion.
6. Saving a conclusion writes only that field. Saving the overall conclusion calls `markCompleted`.
7. Delete uses the shared delete path and returns all four image keys.
8. Build the screen in section 9.
9. Tests in section 11. Use a generated PNG, not a real child's drawing.

## 6. Expected files and modules

```text
Server/src/tests/htp/htp.module.ts
Server/src/tests/htp/htp.controller.ts
Server/src/tests/htp/htp.service.ts
Server/src/tests/htp/htp.handler.ts
Client/src/tests/htp/HtpForm.tsx
Shared/src/htp.ts
```

Register the handler and the form in the phase 6 registries.

## 7. API contracts

Base path `/api/v1/patients/:patientId/tests/:patientTestId`. The test's catalog code must be `HTP`. Otherwise `409` `WRONG_TEST_TYPE`. Lock and mutability rules match phase 6.

### `GET /htp`

Returns the four slots `{ imagePresent, story }`, the three conclusions, and status. `imagePresent` is boolean. Do not return storage keys to the client.

### `PUT /htp/stories`

Body: `{ "house": "", "tree": "", "boy": "", "girl": "" }`. Omitted fields stay unchanged. Empty string clears. Success `200` with the GET body.

### `POST /htp/images/:slot`

`slot` is `house`, `tree`, `boy`, or `girl`. Multipart `file`. Success `201` with `imagePresent: true`. Same file errors as phase 5.

### `DELETE /htp/images/:slot`

Success `204`. Deletes the object and nulls the key.

### `GET /htp/images/:slot/file`

Returns the image bytes. Lock required.

### `PUT /htp/conclusions/:which`

`which` is `images`, `stories`, or `overall`. Body `{ "html": "<p>…</p>" }`. The overall conclusion is rejected with `409` `HTP_PARTIAL_CONCLUSIONS` until the other two conclusions exist. Success `200`.

AI conversation routes are phase 8: `POST /api/v1/patients/:patientId/tests/:patientTestId/conversations` with `purpose` set to one of the three HTP purposes. This phase only places the buttons.

## 8. Data model

`HtpTest` from phase 2. No migration expected. If a column is missing, stop and add a migration rather than overloading `houseStory`.

Storage keys: `patients/{patientId}/tests/{patientTestId}/htp/{slot}`.

## 9. UI behavior

Internal test frame from phase 6, HTP detail region:

- Four cards. Each card has an upload, a preview, a remove control, and a story textarea.
- Status and the note field stay in the frame.
- No score control.
- Three actions, enabled only when their gate in section 4 passes: שיחה על הציורים, שיחה על הסיפורים, שיחה מסכמת. Each opens the phase 8 screen and returns the matching conclusion into the card.
- The therapist can edit each conclusion on the test screen after it exists.
- Save returns to the test list, as in spec §5.7. Autosave covers stories and notes.
- Delete confirms and returns to the list.
- Incomplete upload shows which slots are missing, in Hebrew.

Figma does not include a dedicated HTP layout beyond the list row and the generic internal screen. Follow the internal screen's structure and use the four-slot layout above. Check the Make file again before polishing.

## 10. Security and privacy

- Image bytes are clinical content. Logs record slot name and byte length only.
- Claude context for `HTP_IMAGES`: gender, age, birth year, background narrative, approved background-document text, the four images, the test note. No stories.
- `HTP_STORIES`: the same text fields and the four stories. No images.
- `HTP_OVERALL`: both, plus the two saved conclusions.
- Do not send another test's data.
- Download requires the patient lock.

## 11. Testing strategy

- Saving four images sets `AWAITING_CONCLUSION`.
- Saving three images stays `IN_PROGRESS`.
- Story conversation gate stays closed when all stories are empty.
- Overall conclusion is rejected before the other two exist.
- Overall save sets `COMPLETED` and the patient can move toward `READY_FOR_REPORT` through the phase 6 service.
- Replacing an image calls delete on the old key.
- Deleting the test calls delete for every stored key.
- A WECHSLER id presented to the HTP controller returns `WRONG_TEST_TYPE`.
- Context builder test, if it lives in this module as a pure function the phase 8 service calls: image purpose output contains no story field. Use a fixture string "synthetic story" and assert it is absent.

No scoring test, because there is no score.

## 12. Definition of done

- A therapist can upload four drawings, add stories, save, leave, and return without losing files or text.
- The three conversations are separate entry points with the gates above.
- The list shows ללא ציון and the correct status.
- Tests in section 11 pass.
- No fifth slot and no interpretation rubric were added.
- The manual is still recorded as missing.

## 13. Risks and open decisions

- Spec §7.1 says five pages. This plan implements four images. If the clinic confirms a fifth page, add a nullable slot in a new migration and a fifth card. Do not guess its subject.
- The Figma name says house, tree, person. The schema says boy and girl. The plan keeps both person drawings and labels them ילד and ילדה.
- Drawing quality and photograph angle are the therapist's responsibility. The system stores the file as uploaded.
- The HTP manual is unavailable. Prompt text in phase 8 must say that scoring rules were not supplied, and the model must not invent a numeric HTP score.
