# Schema gaps

Deliberate differences between product specification §10 and the Phase 2 schema. The schema itself is specified in [plans/02-database-schema.md](plans/02-database-schema.md).

## Patient

Specification §10.2.2 stores `age` and `birth_year`. The schema stores `birthDate` as a date. Age is calculated from the birth date and the case creation date. Birth year is not stored.

`backgroundNarrative` is nullable text. The specification's Patients table has no narrative column.

Three lock columns are stored on `Patient`:

- `lockedByUserId`: nullable foreign key to `User`, `onDelete: Restrict`.
- `lockExpiresAt`: nullable `timestamptz`.
- `backgroundLockedAt`: nullable `timestamptz`.

`lockedByUserId` and `lockExpiresAt` are the 15-minute edit lock only. `backgroundLockedAt` is set later, when test selection is confirmed. Phase 2 only stores that column.

## Documents

Specification §10.2.3 stores a storage key and extracted text. The schema also stores `originalFilename`, `mimeType`, and `sizeBytes` (0 through 15,728,640).

There is no `approvedAt` and no `updatedAt`. Approved text is `extractedText`. Phase 4 stores `""` in that column until phase 5 writes the approved text.

## Catalog

Specification §10.2.4 has a display name, one `diagnosis_type`, and `has_score`. The schema adds a unique `code`, `kind` (`INTERNAL` or `EXTERNAL`), and `diagnosticTypes` as a `DiagnosticType[]`. One test belongs to more than one type, so a check requires `cardinality("diagnosticTypes") >= 1`. `COMMUNICATION` has no catalog row.

## CAT/TAT

Specification §10.2.10–10.2.12 names the tables `CATGATImages`, `CATGATStories`, and `CATGATTests`. The schema uses `CatTatImage`, `CatTatStory`, and `CatTatTest`.

`CatTatImage` adds `code`, `title`, and `sortOrder`. `storageKey` and `representativeStory` stay nullable.

`CatTatStory.refused` is a required boolean, default false. The specification only said the patient's story text can be empty.

## Rorschach

Specification §10.2.13 stores extracted text and scores in `extracted_text`. The schema keeps `extractedText` and adds `structuredScores` as JSON, default `{}`.

## Bender

`shapesRecalled` is a nullable integer. The database accepts null or 0 through 30. It is how many shapes the patient remembered. It is not `recallScore`. Specification §10.2.8 has no column for it. The column is already in the Phase 2 migration.

## Deferred tables

Phase 2 does not create:

- AI templates, conversations, or messages. They belong to phase 8. Specification §10.1 lists them and §10.2 does not define them.
- Diagnostic reports or report sections. They belong to phase 9.
- Draft or staging records.
- Audit-event tables.

Test `conclusion` fields store approved conclusions. They are not AI conversation history.

## Empty copyrighted catalogs

The seed inserts the eight `TestCatalog` rows and nothing else. It does not insert CAT/TAT images, Esther story text, or Rey auditory words. Those catalogs stay empty until the copyrighted material is supplied.

## Decimal scores

Rey visual `firstCopyScore`, `secondCopyScore`, `thirdCopyScore`, and `overallScore`, and Rey auditory `normalizedScore` on both the round and the recognition stage, are `Decimal(5, 2)`. The specification says `NUMERIC` and does not give a scale.

## Column names

Prisma field names stay camelCase. Columns are not mapped to the specification's snake_case names. There is no `@map`.

## Notes

One `TestNote` row per patient test. `patientTestId` is unique. The specification's notes table does not say that a test has only one note.

## HTP images

Four image keys are stored: house, tree, boy, and girl. Specification §7.1 allows up to five pages. Specification §10.2.7 has four images. The schema does not add a fifth image.
