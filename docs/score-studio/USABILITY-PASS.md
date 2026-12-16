# Score Studio usability pass

[Workbench guide](WORKBENCH-GUIDE.md) · [Studio coverage](COVERAGE.md)

## P0 · Workspace and feedback

- [x] Keep Gallery and Code controls contextual. Use one tab stop for the Gallery, a visible cursor, F6 pane navigation and Escape to return from menus.

- [x] Group shortcuts by task. Overflow tools stay accessible under More. Preserve existing layouts, favorites and panel pins.
- [x] Fold idle diagnostics. Keep Problems, Review changes and the save destination within reach.
- [x] Show the active Inspector target. Keep explicit Edit actions tied to the chosen object.
- [x] Distinguish the signed weight from its actual CP contribution. Flag conflicting ratio notes without changing game balance.
- [x] Respect the project save destination. Preserve private changes and show how to apply them.

## P1 · Everyday editing

- [x] Connect search, recent objects, command prefixes, Inspector categories, range selection and spreadsheet edits.

- [x] Find objects, commands and properties from the keyboard. Support shortcut changes, collision warnings and restoring defaults.
- [x] Offer numeric dragging, property actions, score details and shared-property previews for cards and equipment.
- [x] Apply a batch in one undo step. Preserve independent copies, comparisons and Inspector access from the same selection.
- [x] Compare fields against the opening or saved checkpoint. Follow references, preview weight impact, revert and undo.
- [x] Keep configurable toolbars, appearance, favorite commands and named layouts available.

## P2 · Authoring and small screens

- [x] Support toolbar placement and visibility per task, Gallery gesture swaps, section categories and project-specific quick actions.

- [x] Synchronize guided controls, graph and validated JSON in Rule Lab. Suggest values and keep invalid edits recoverable.
- [x] Compare original and proposed combat behavior with identical inputs. Follow a trace back to its node.
- [x] Save reusable components locally, insert controls, preview and export declarative modules.
- [x] Provide phone navigation and full-width diagnostics. Keep comparisons usable with larger type.

## P3 · Verification

- [x] Exercise keyboard navigation, pointer selection, context menu focus return and a mixed card and equipment spreadsheet change with one undo.

- [x] Run `npm test` for the ten daily checks and `npm run test:studio:workflows` for the 14 isolated journeys.
- [x] Check the review checkpoint after saving a separate project, then reload and confirm the saved name. Renaming the project leaves unsaved edits intact.
- [x] Exercise keyboard search, shortcut conflict handling, persistence and reset. Check cancel, revert, undo and redo.
- [x] Check 13 editor types at 390, 768, 1024 and 1440 CSS pixels. Check 20 px editor text on the phone comparison.
- [x] Check a real local build in Playtest and verify the export request against the isolated handler.

### Interaction counts

The browser harness records actions explicitly, including some field entries. Counts describe the tested route. They are not timing data or minimum click counts.

| Journey | Recorded clicks | Top menus | View switches |
| --- | ---: | ---: | ---: |
| Edit basics and inspect upgrade targets | 3 | 0 | 0 |
| Undo and redo | 2 | 0 | 0 |
| Create and delete a card | 5 | 0 | 0 |
| Create, bulk delete and undo | 11 | 1 | 0 |
| Create, edit and save a deck | 6 | 2 | 0 |
| Adjust weights through View | 6 | 1 | 2 |
| Save a project and inspect configuration | 6 | 2 | 0 |
| Open Sandbox | 2 | 1 | 1 |
| Build and play locally | 4 | 1 | 1 |

### Scope and remaining content decisions

Review tracks undoable edits since opening, draft restoration or successful project save. Private copies and tool drafts require Apply. Direct file editors manage their own saves. Rule Lab supports the engine’s declarative rules. Executable modules require registration in trusted code.

The responsive checks cover Chromium viewport emulation, named editor regions, control labels and document width. They do not certify screen reader behavior, physical devices or WCAG conformance. Game writes were isolated. The two existing deck-size findings and the discrepancy between MP’s explanatory note and its active weight remain visible for the game designer.
