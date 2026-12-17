# Score Studio implementation checklist

**85 of 85 complete locally.** Based on 0.7.5.844. A check means there is a working path in Studio. The [workbench guide](WORKBENCH-GUIDE.md) explains the scope of each tool. The [source inventory](COVERAGE.md) tracks configuration separately.

## P0 · Workspace and selection

- [x] Search objects, content and settings by name or path. Use Ctrl+Shift+K to find commands.
- [x] Remember favorites and recent destinations. Arrange and restore working layouts.
- [x] Dock, float, resize and pin supported panels.
- [x] Gallery Edit follows the target through pinned selections and filters.
- [x] Keep independent instances of any panel for cards, characters and scoring profiles.
- [x] Preserve context, navigation and history between all editors.
- [x] Open substantial editors as persistent documents. Switch without losing local drafts.
- [x] Compare two documents side by side. Swap sides, resize and return to a single document.
- [x] Dock, float, maximize and restore a document without reconstructing its contents.
- [x] Remember placement and workspace defaults. Support keyboards and narrow windows.

## P0 · Inspector and property controls

- [x] Configure section order, visible fields and column counts by object kind.
- [x] Explain signed SP, MP and rarity contributions and total rounding.
- [x] Offer Essential, Advanced and Developer views globally and per section.
- [x] Share a schema-driven property menu with capability checks across editors.
- [x] Reset values and copy or paste with validation.
- [x] Convert a literal to a supported formula and bind to another property.
- [x] Inspect dependencies, references, definitions and source locations.
- [x] Explain the evaluated value and expose its runtime inputs.
- [x] Favorite individual properties and navigate back to them.
- [x] Show inherited, overridden, calculated and local values with individual revert.

## P0 · Design system and access

- [x] Shared dark theme tokens and control styling independent of the game world.
- [x] Apply a consistent type scale, spacing, control heights, icons and numeric columns.
- [x] Configure Compact, Comfortable and Spacious densities across the main application.
- [x] Configure contrast, accent, text scale and reduced motion independently.
- [x] Provide meaningful labels, help text, shortcuts, focus return and keyboard equivalents.
- [x] Verify desktop and mobile layout with no clipping or overlapping controls.

## P1 · Visual customization

- [x] Edit layout in place with drag and keyboard movement across sections.
- [x] Resize columns and create custom groups and sections.
- [x] Choose input, slider or stepper from compatible field types.
- [x] Assign conditional visibility using other fields.
- [x] Edit labels, descriptions and tooltips.
- [x] Save, restore, import and export named layouts. Retain the precise configuration dialog.
- [x] Build a new Inspector from a schema and validate it before use.

## P1 · Editing surfaces

- [x] Use inline rename, weight popovers, searchable pickers and expandable formulas consistently.
- [x] Open Rule Lab, World styles and Project systems as independent documents.
- [x] Keep confirmation dialogs for destructive actions. Guard dirty editors on close.
- [x] Preserve local undo, selection, focus, scroll and edits while switching.
- [x] Restore the originating editor when a nested picker or confirmation closes.

## P1 · Creation and inheritance

- [x] Create or duplicate supported content in existing authoring tools.
- [x] Create inherited presentation variants and independent duplicates.
- [x] One Create command for cards, characters, equipment, enemies, abilities and statuses.
- [x] Extend Create to resources, attributes, damage types, rules, formulas and encounters.
- [x] Extend Create to worlds, themes, components and object types.
- [x] Offer blank, template, selection, duplicate, import and inherited origins where supported.
- [x] Validate references and cycles. Preview affected descendants before applying parent edits.
- [x] Persist child overrides and verify resolved content in the running game.

## P1 · Diagnostics

- [x] Inspect project health, broken links, draft storage errors and missing providers.
- [x] Export backups and make a separate repaired copy of supported broken links.
- [x] Keep errors, warnings and suggestions available while editing.
- [x] Explain cause, affected objects, remedies and automatic repair availability.
- [x] Jump directly to the offending field or source from each finding.
- [x] Preview safe repairs, apply them as an undoable change and revalidate.

## P2 · Visual programming

- [x] Edit a common trigger list through Guided, Graph and Advanced JSON.
- [x] Simulate a chosen event with a seed, inspect its trace and replay.
- [x] Check typed graph connections, show live node values and edit node properties.
- [x] Add an interchangeable Formula view with completion, syntax feedback and documentation.
- [x] Create reusable functions and subgraphs with variables and expressions.
- [x] Debug with breakpoints, watches, stepping and execution history.
- [x] Profile actual execution and inspect time per node.

## P2 · Balancing

- [x] Stage changes to shared weights and compare scores in Card tuning.
- [x] Show balance impact and tier crossings in supported Game content editors.
- [x] Work from a sortable spreadsheet with bulk edits and atomic undo.
- [x] Compare current and proposed contributions and affected counts before applying.
- [x] Plot distributions and identify outliers and class differences.
- [x] Select configurable scoring profiles and edit formulas.
- [x] Review historical changes and restore previous values.
- [x] Run reproducible gameplay simulations and compare performance reports.

## P2 · World design

- [x] Switch between Dark Fantasy · Original and High Fantasy · Daybreak.
- [x] Edit scene assignments, typography, lighting, terms and palettes. Preview contrast and screen sizes.
- [x] Configure resource rules, progression, encounter selection and audio in their dedicated settings.
- [x] Compose presentation, game mechanics and content profiles independently.
- [x] Include lore, creatures, maps, music, rules, progression, economy and availability in a world.
- [x] Validate cross-profile dependencies and show an impact review before applying.
- [x] Save, reload and play mixed profiles without rewriting base definitions.

## P2–P3 · Extensions, profiling and new games

- [x] Register versioned Studio providers and reject duplicate or incompatible dependencies.
- [x] Import, export and play Workshop projects with installed module packages.
- [x] Author extensions in Studio with schema, code, test, diagnostics and packaging tools.
- [x] Design components and editor interfaces visually with live previews.
- [x] Inspect runtime performance and deterministic simulation results across saved runs.
- [x] Build a new class, resource system, mechanic, world and progression loop entirely through Studio.
- [x] Demonstrate a second playable game with the same editor and reusable modules.

## Acceptance and delivery

- [x] Baseline repair PRs [#3541](https://github.com/cehinds/AshenSpire/pull/3541) and [#3542](https://github.com/cehinds/AshenSpire/pull/3542) reached dev and review.
- [x] Verify each completed workflow with focused tests and isolated browser evidence.
- [x] Check undo, redo, cancel, invalid inputs, save, reload and runtime use where applicable.
- [x] Recheck configuration coverage, accessibility, style, layering, generated outputs and the regression suite.

## Verification notes

### Final five items · December 13, 2026

- **Independent panels.** Tools → Independent panel and Compare objects → Open as independent panel start a private session. All 42 standalone choices rendered with content. Git subviews remain in Git. Card, character and scoring profile copies opened against the selected object. Verified independent edits, undo and redo, apply, project undo and redo, and reload. Merge checks cover competing edits and stale deletions. Apply before reloading to retain private edits.
- **Context and history.** Back and Forward restored filtered Game Rules, workspace selection, pinned Inspector context, focus and scroll. Checked document switching, split comparison and the guard for unsaved changes.
- **Editing controls.** Verified Gallery and Explorer rename, invalid input and cancel, signed weights, searchable long lists and expandable formulas. See [keyboard shortcuts and private drafts](WORKBENCH-GUIDE.md#try-a-change-privately).
- **Browser workflows.** All 14 automated Chromium flows passed, including local project save, intercepted export and a real temporary Playtest overlay. An isolated world save reached the running game with Daybreak, four paths, seven shop cards, four reward choices, retreat off and boss shuffling off. The existing game was not converted.
- **Quality checks.** The 10 development checks, 294 focused integration cases and 169 core checks passed. Checked all 12 document types at 1280 × 800 and 390 × 844 for named regions, control labels or hints and page overflow. This targeted check does not establish full accessibility conformance. CSS and code style, types, separation, UI strings, game configuration, test registry and coverage freshness passed. The inventory contains 1,073 sources including 563 editable sources.

### Verification limits

The wider review initially reported 7,471 passing cases, 11 failures and 18 skips. All 11 failures passed in focused reruns after corrections. The standard review excluded eight slow files. The whole suite was not rerun after the fixes. The browser evidence covers representative editing and runtime paths across the implementation passes. Other combinations of options remain untested.

Two existing project health findings remain. One deck has 106 cards with a maximum of 40, and another has none with a minimum of 10. Both were left unchanged. This pass is local only.
