# Phase 7d — CAT/TAT

## 1. Objective and scope

Implement one internal test named CAT/TAT. The therapist selects up to 12 cards from a catalog of about 40, enters the patient's story or marks a refusal, runs one AI conversation per card, and then runs one integrative conversation.

The product name is CAT/TAT by decision. Spec tables `CATGAT*` and the Figma label "CAT / GAT" are not used in the schema, the API, or the UI.

This phase does not include a score. It does not include copyrighted card images or sample stories until the clinic supplies them under license.

## 2. Specification requirements

- Spec §7.4, read with the naming decision. About 40 images. The therapist selects the cards that were shown, up to 12. For each card she enters the story, including the case where the patient refuses some or all cards. One AI conversation per card, using a manual that includes a sample story for that image. After those conversations, one integrative conversation receives all stories and card conclusions.
- The manual is not in the repository. Sample stories must not be written from memory.
- Spec §10.2.10 through §10.2.12, renamed to CAT/TAT.
- Figma screen 06 shows the test as internal, not started, with no score.
- Master plan sections 4 and 6.4.

## 3. Prerequisites and dependencies

- Phase 6 frame and status service.
- Phase 2 `CatTatImage`, `CatTatTest`, and `CatTatStory`.
- Phase 5 storage only if licensed images are uploaded into the catalog. The application does not ship those files.
- Phase 8 purposes `CAT_TAT_CARD` and `CAT_TAT_OVERALL`.
- Backfill an empty `CatTatTest` on first read.

## 4. Architecture and design decisions

**Decision.** The catalog is `CatTatImage`. A card can be selected only when `storageKey` is non-null and `representativeStory` is non-null. An empty catalog means the selection UI explains that the card set is not installed. Stories cannot be typed against a placeholder card, because the conversation is defined as being about a specific image and its sample story.

**Decision.** At most 12 `CatTatStory` rows per test. The 13th insert returns `422` `TOO_MANY_CARDS`. Removing a card deletes its story row and its `CAT_TAT_CARD` conversation by cascade.

**Decision.** A card is either refused or has a story. `refused: true` requires an empty story. `refused: false` requires non-empty `patientStory` before that card's conversation can open. An in-progress card may have both empty; it is not ready.

**Decision.** Card conversation context is that card's image, the manual sample story, the patient story or the refusal flag, the note, and the background fields. It does not include other cards. The integrative conversation includes every selected card's story or refusal and its saved conclusion. It does not include image bytes again if the conclusions are already saved. Recommendation: include image ids and titles, not the bytes, in the integrative call, to limit payload size. Phase 8 can attach bytes later if a trial shows the model needs them. Default: no bytes on the integrative call.

**Decision.** `isDataComplete` is true when at least one card is selected and every selected card is either refused or has a story, and every selected card has a non-empty conclusion. The integrative conversation opens only then. `COMPLETED` requires `overallConclusion`.

**Decision.** There is no system score. Score label is null.

**Recommendation.** Card titles and sort order come from the catalog rows the clinic loads. The seed remains empty.

## 5. Implementation tasks

1. Add an administrator import script, not a public upload screen, that reads a local folder of images and a JSON manifest `{ "code", "title", "storyFile" }`. It writes `CatTatImage` rows and stores objects under `catalog/cat-tat/{code}`. Refuse to run if a story file is missing. Document that the folder must not be committed.
2. Add the handler, service, and controller for selection, story text, refusal, and conclusions.
3. Enforce the 12-card limit and the refusal rule.
4. Wire per-card AI and the integrative AI.
5. Build the form: catalog picker, selected cards, story or refusal, conclusion, then the integrative action.
6. Tests use two tiny generated images and the sample stories "synthetic story A" and "synthetic story B". The import script test points at a temp directory.

## 6. Expected files and modules

```text
Server/src/tests/cat-tat/cat-tat.module.ts
Server/src/tests/cat-tat/cat-tat.controller.ts
Server/src/tests/cat-tat/cat-tat.service.ts
Server/src/tests/cat-tat/cat-tat.handler.ts
Server/src/tests/cat-tat/import-catalog.ts
Client/src/tests/cat-tat/CatTatForm.tsx
Shared/src/cat-tat.ts
```

## 7. API contracts

Base `/api/v1/patients/:patientId/tests/:patientTestId`. Code must be `CAT_TAT`.

### `GET /cat-tat/catalog`

Returns installed cards: `{ "id", "code", "title", "selectable" }`. `selectable` is false when the image or sample story is missing. Any holder of the patient lock.

### `GET /cat-tat`

Returns `overallConclusion` and `cards`: `{ "storyId", "imageId", "title", "refused", "patientStory", "conclusion", "conversationReady" }`.

### `POST /cat-tat/cards`

Body `{ "imageId": "uuid" }`. Success `201`. `422` `TOO_MANY_CARDS`. `409` `CARD_NOT_INSTALLED`. `409` `CARD_ALREADY_SELECTED`.

### `DELETE /cat-tat/cards/:storyId`

Success `204`. Deletes the conversation as well.

### `PUT /cat-tat/cards/:storyId`

Body `{ "refused": false, "patientStory": "…" }` or `{ "refused": true, "patientStory": "" }`. `422` `REFUSAL_CONFLICT` when `refused` is true and the story is non-empty, or when `refused` is false and the story is empty on an explicit save. Max story length 20_000 characters.

### `PUT /cat-tat/cards/:storyId/conclusion` and `PUT /cat-tat/overall-conclusion`

Body `{ "html": "<p>…</p>" }`. Overall conclusion returns `409` `CAT_TAT_CARDS_INCOMPLETE` until every selected card has a conclusion and there is at least one card.

### `GET /cat-tat/cards/:storyId/image`

Streams the catalog image. Lock required. Catalog images are clinical stimuli, not public assets.

Conversation create uses `CAT_TAT_CARD` with `catTatStoryId`, and `CAT_TAT_OVERALL` without it.

## 8. Data model

Phase 2 tables only. No rename is left to do if phase 2 followed the master plan.

Catalog object key: `catalog/cat-tat/{code}`. These objects are not deleted when a patient is deleted.

A patient story does not copy the image. It points at `imageId`.

## 9. UI behavior

Internal frame, CAT/TAT region:

- If the catalog is empty, a banner says the card set is not installed and selection is disabled. The rest of the case still works.
- Picker lists titles. Selected count is shown as `n / 12`.
- Each selected card: image preview, story textarea, refusal checkbox, conclusion, and a conversation button enabled when the story rule passes.
- Refusal clears and disables the textarea.
- After all card conclusions exist, show the integrative conversation action and the overall conclusion editor.
- No score field.
- Save, back, delete, and notes follow phase 6.
- Figma has no dedicated CAT/TAT layout. Use the internal screen chrome and the structure above. Confirm labels in the Make file during the UI pass. The visible test name is CAT/TAT, not CAT/GAT.

## 10. Security and privacy

- Stimulus images and sample stories are licensed clinical material. They stay in the private bucket. They are not bundled into the client build.
- Patient stories are clinical. Do not log them.
- Card context allow-list is in section 4. Do not add other tests' conclusions.
- The import script reads a local path supplied by the operator. It does not accept a remote URL.

## 11. Testing strategy

- Selecting a 13th card fails.
- Selecting the same card twice fails.
- Refusal with a non-empty story fails.
- A card conversation is rejected by the service when the story is empty and the card is not refused.
- Integrative save is rejected before card conclusions exist, then sets `COMPLETED`.
- Context for card A does not contain "synthetic story B".
- Integrative context contains both stories and neither image byte array, under the default in section 4.
- Deleting a card removes its conversation row.
- Empty catalog: `CARD_NOT_INSTALLED` and the UI banner condition is a pure function of `selectable`.

Use synthetic strings only.

## 12. Definition of done

- With a two-card synthetic catalog, a therapist can select, refuse or write, save conclusions, and complete the integrative step.
- With an empty catalog, the form explains that cards are unavailable and does not crash.
- The UI says CAT/TAT.
- No sample story from a real manual is in the repository.
- Section 11 passes.
- There is no score.

## 13. Risks and open decisions

- The clinic must supply about 40 licensed images and the sample stories. Until then the test cannot be used for a real case. That is a release blocker for this test only, tracked again in the release plan.
- Whether the integrative call needs image bytes is a recommendation, not a spec sentence. The spec says the integrative conversation receives the stories and the conclusions. Bytes stay out unless that proves insufficient.
- CAT and TAT are not separate test codes. A later split would be a new decision and a migration.
- The Figma label CAT/GAT will look different from the implemented name. The UI pass should not "correct" it back to GAT.
