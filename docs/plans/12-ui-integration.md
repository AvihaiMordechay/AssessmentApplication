# Phase 10 — UI integration

The file is numbered 12 because the planning set already uses file 10 for AWS and file 11 for release. This is the UI consistency phase. Screens are built in earlier phases. This phase makes them one product.

## 1. Objective and scope

Bring every shipped screen onto the Hebrew RTL shell, align it with the Figma Make gallery, and finish the states the specification requires: loading, empty, error, and success.

This phase includes:

- the application shell: sidebar, user block, logout, and the נבדקים entry
- shared form, table, dialog, toast, and button components
- `lang="he"` and `dir="rtl"` on the document, with layouts that do not break when a label is long
- a pass over every route against the 11 screens
- keyboard access and visible focus for the main actions
- a short responsive check so the desktop design does not collapse into an unusable page on a narrower laptop

This phase excludes new clinical rules, new endpoints, and a native mobile app. The gallery is a 1440×900 desktop design. Support a width down to 1024 pixels by allowing the main column to scroll. Do not invent a separate phone layout.

## 2. Specification requirements

- Spec §5 every screen.
- Spec §9.5 Hebrew, RTL, clear messages for error, success, and long operations, and comfortable use of the main screens.
- Figma Make file `KpG3UR4xyzHOSxU7clmzng`, 11 screens, product name מַאֲרָג, June 2025 gallery.
- Deviations already decided: no case id on the create form, test name CAT/TAT, report badge נחתם rather than a qualified digital signature, no Bender rubric, no Wechsler "תקין" column, no invented OCR confidence percentage.
- Those deviations stay. This phase must not silently revert them to match a conflicting mock.

## 3. Prerequisites and dependencies

- The screens from phases 3, 4, 5, 6, 7, 8, and 9 exist and talk to their APIs.
- Figma must be opened again by the person implementing this phase. The planning pass could read the gallery text and could not recover spacing, color, or type. Do not guess tokens when the file is available.
- If the Make file is still unreadable, record that in the phase note and match the structure and copy already specified. Do not block the functional work on pixels, and do not claim a pixel match that was not checked.

## 4. Architecture and design decisions

**Decision.** One `AppShell` wraps every authenticated route. Login and forgot-password do not show the sidebar.

**Decision.** Visual styling uses the Tailwind and Radix setup from phase 1. Tokens for color, radius, and type go in `Client/src/styles/tokens.css`. Fill the tokens from Figma when they can be read. Until then, use a calm teal and neutral gray that can be replaced without editing components. Components consume tokens, not scattered hex values.

**Decision.** Shared components: `Button`, `TextField`, `Select`, `Dialog`, `DataTable`, `StatusBadge`, `Toast`, `EmptyState`, `FileDropzone`. Feature screens compose them. A one-off control is allowed inside a test form when the shared set cannot express it. Four drawing cards are an example.

**Decision.** Hebrew copy lives in `Client/src/copy/he.ts`, grouped by screen. JSX does not accumulate a second wording for the same button. Error codes from the API map to sentences in `Client/src/copy/errors.ts`.

**Decision.** Dates render with the Hebrew locale. Times use Asia/Jerusalem. The API stays UTC.

**Decision.** Focus states are visible. Dialogs trap focus. The delete confirmation is a dialog, not `window.confirm`. Icon-only buttons have Hebrew accessible names.

**Recommendation.** Target WCAG 2.2 AA for text contrast, focus, labels, and button names on the main path. The specification does not name WCAG. A full audit is not this phase. Fix issues found on the scripted path.

**Recommendation.** The sidebar items from the gallery are נבדקים and תיקים אחרונים. Recent cases can be the five most recently updated ids, stored only as a client query, not as a new table. If that query is awkward, show the nav item and link it to the list. Do not build a second list implementation.

## 5. Implementation tasks

1. Extract tokens and the shell. Move the phase 3 header into the shell.
2. Extract the shared components as screens are touched. Do not rewrite a screen that already matches.
3. Centralize Hebrew copy and error messages.
4. Walk the routes in section 9. For each one, check RTL alignment, the empty state, the loading state, the error state, and the primary success path.
5. Fix spacing, overflow, and inconsistent buttons found on that walk.
6. Check the create screen still hides the case id. Check CAT/TAT naming. Check the report badge.
7. Run the keyboard path: login, open a case, save, and close a dialog, without a mouse.
8. At 1440 and at 1024 widths, confirm the test table and the report chapters can be reached. Horizontal scrolling of a wide table is acceptable. A clipped primary button is not.
9. Write the deviation list into `Client/src/styles/FIGMA_DEVIATIONS.md` so the next pass does not "fix" an intentional difference.

## 6. Expected files and modules

```text
Client/src/app/AppShell.tsx
Client/src/styles/tokens.css
Client/src/styles/FIGMA_DEVIATIONS.md
Client/src/copy/he.ts
Client/src/copy/errors.ts
Client/src/components/Button.tsx
Client/src/components/TextField.tsx
Client/src/components/Select.tsx
Client/src/components/Dialog.tsx
Client/src/components/DataTable.tsx
Client/src/components/StatusBadge.tsx
Client/src/components/Toast.tsx
Client/src/components/EmptyState.tsx
Client/src/components/FileDropzone.tsx
```

Feature folders stay where earlier plans put them. This phase edits them. It does not relocate the API.

## 7. API contracts

None. If a screen cannot render because a field is missing, change the earlier phase's contract in that phase's plan and in the code together. Do not add an undocumented field from this phase.

## 8. Data model

None.

## 9. UI behavior

Route checklist:

| Route | Figma screen | Must show |
| --- | --- | --- |
| `/login` | 01 | Email, password, remember me, forgot password, Hebrew error |
| `/forgot-password` | 01 follow-on | Neutral confirmation |
| `/patients` | 02 | Counts, search, table, pagination, lock label, empty and error states |
| `/patients/new` | 03 | No final id, gender, age, birth year, narrative, documents, privacy warning |
| `/patients/:id/edit` | 03 | Id visible and not editable. Disabled when background is locked |
| Document review | 04 | Original, extracted text, progress, failure and retry, save |
| `/patients/:id` | 05 | Id, status, background, documents, tests card, report card |
| `/patients/:id/tests` | 06 | Columns, add, delete, freeze banner |
| Test frame | 07 or 08 | Shared chrome plus the test form from phase 7 |
| `/patients/:id/report` | 09 | Seven chapters, sign, unlock, export |
| Test AI | 10 | Transcript, disclaimer, conclusion pane |
| Report AI | 11 | Transcript, quick prompts, chapter navigator |

Global states on every data screen:

- Loading: a Hebrew status, not a blank page.
- Empty: a sentence that says what to do next.
- Error: the mapped Hebrew sentence and a way to retry when the action is safe.
- Success: a toast or an inline line. Save actions that navigate do not need a toast as well.

Long operations that need a visible wait: file extraction, AI start, PDF export.

The shell shows the signed-in user's name and role line only if a role string exists. The specification has no roles. Show the name. The mock's "פסיכולוגית קלינית" is sample data. Do not hard-code that profession. Omit the subtitle unless `User` gains a title field, which it does not in this plan.

## 10. Security and privacy

- The shell does not render the narrative in the sidebar or in recent items. Recent items show the case id and status only.
- Error toasts do not echo server `message` text if that text might contain clinical content. Map from `code`.
- Focus outlines are not removed. A custom outline must meet the contrast recommendation.
- External file viewers created from blob URLs are revoked when the screen unmounts.

## 11. Testing strategy

- Component tests: dialog labels, error-code map for `PATIENT_LOCKED`, `INVALID_CREDENTIALS`, and `TESTS_INCOMPLETE`, and the create form rendering without an id field.
- One RTL test: a known label is inside a document or container with `dir="rtl"`.
- Visual check is manual against Figma. Record which screens were compared and which tokens were read. A screenshot diff tool is optional and not required.
- Keyboard script from section 5.
- Widths 1440 and 1024 for the list, a test form, and the report.

Automated visual regression is out of scope unless it is already easy. Do not spend the phase installing one.

## 12. Definition of done

- Every route in section 9 is reachable in Hebrew, RTL, inside the shell, with loading, empty, and error states.
- Shared buttons and dialogs are the ones used by delete, sign, and the background-lock warning.
- `FIGMA_DEVIATIONS.md` lists the intentional differences from section 2.
- The create screen does not show a final case id.
- The test name reads CAT/TAT.
- A keyboard user can log in, open a case, and dismiss a dialog.
- The 1024-pixel width does not trap the primary actions.
- No API or schema change was required, or, if one was, the earlier plan was updated in the same change.
- Lint and the new component tests pass.

## 13. Risks and open decisions

- The Make file may still be hard to inspect programmatically. The implementer has to look at it in a browser where they are logged in. This plan's structural match is the fallback.
- Pixel parity and clinical correctness are different. Do not delay a safety fix for a spacing tweak.
- Adding a phone layout would be a new design. It is out of scope.
- The sample profession line and the "11 documents" marketing chips on the gallery cover are not product UI. Do not build a marketing home page.
- If Figma tokens conflict with contrast, prefer contrast and note it in `FIGMA_DEVIATIONS.md`.
