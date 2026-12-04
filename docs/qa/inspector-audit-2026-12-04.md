# Score Studio Inspector audit, 2026-12-04

Build: `origin/refactor/StudioMockupBase` at `8e88409190`. Seven auditors, one component each, in
headless Chrome (1600x1000, plus 1280x800 and 390x844 checks); the coordinator then re-tested each
distinct failure. Non-GET requests were answered with 503, so no repo file was written and no real
save was verified. Audit only: nothing was fixed. Screenshot names point at local, uncommitted files
under `qa-sandbox-out/inspector-audit/<component>/`.

Priority: **P1** broken or missing, **P2** no feedback, **P3** polish.

## Summary

Distinct, re-tested failures (each counted once, in one component).

| Component | FAIL | NO-FEEDBACK | P1 | P2 | P3 |
|-----------|------|-------------|----|----|----|
| Header, views, card menu | 12 | 1 | 5 | 1 | 7 |
| Card basics | 8 | 0 | 3 | 0 | 5 |
| Effects and Tags | 12 | 0 | 6 | 0 | 6 |
| Card text, Upgrades, Appearances | 9 | 0 | 5 | 0 | 4 |
| Art layers, Override, Score parts | 6 | 2 | 1 | 2 | 5 |
| Equipment inspector | 7 | 3 | 2 | 3 | 5 |
| Section tools, docking, keyboard, tooltips | 14 | 0 | 9 | 0 | 5 |
| **Total** | 68 | 6 | 31 | 6 | 37 |

### Fix first

1. Enter on any section-label button folds the section.
2. Section Undo / Back to applied leave card text broken.
3. Popped-out Studio sections are empty.
4. Typed card text never shows; starter copies write unconfirmed and claim success on failure.
5. Weights "Open saved" blanks the view; the Design view is unusable.
6. Reset modal shows raw keys; item Delete confirms twice.

### Reported but not confirmed on re-test (not counted)

- Class / Type picker ignores ArrowDown + Enter: it picks.
- Add to Loadout ignores Escape (first pass of this audit): the first Escape closes the list, the second the dialog.
- Dragging a section onto a header drops it at the bottom (first pass): off a guide it floats, as in the mockup.
- Turning Auto text back and undoing leaves the mark wrong: not reproduced.

Counts inside the component tables are per auditor row, so they differ from the summary.

## Header, views, card menu

### Failures and suggested fixes

| P | Result | Control / repro | What happens | Suggested fix | Likely file |
|---|--------|-----------------|--------------|---------------|-------------|
| P1 | FAIL | View > Weights > Open saved | Toast shows, then the view is blank until you switch views | Re-mount the hosted element after the redraw | inspector/dViews.js, studio/weightsPanel.js |
| P1 | FAIL | View > Design (card or item) | Tool column about 16-26px; Combat Cards / Equipment tabs are covered; with an item the preview shows Acid Splash | Stack editor above preview in a narrow pane; preview the inspected item or say it is per card | inspector/dViews.js, config/inspector.json views.mountedStyle |
| P1 | FAIL | Edit a card, ⋮ > Reset to default | Modal shows raw `workspaceInspector.menu.confirmReset.*` keys | Restore the `menu.confirmReset` block | studioText/workspaceInspector.json |
| P1 | FAIL | View > Play > Mobile / Desktop | Frame stays 304x154 | Apply the size to the mounted frame | studio/playView.js, inspector/dViews.js |
| P1 | FAIL | View > Game rules | Columns crushed, buttons clipped past the pane edge | Single column under a width threshold | studio/gameRulesHost.js, views.mountedStyle |
| P2 | NO-FEEDBACK | Card ⋮ > Edit card art | Nothing happens | SetCurrentView('design') | inspector/cardMenu.js, studio/cardJsonDialog.js |
| P3 | FAIL | View > Card icons | Preview grid 795px wide in a 419px pane | Wrap or scale the grid | card icons CSS |
| P3 | FAIL | View menu at 390x844 | Play and Deck lists open below the screen | Flip or clamp the menu | kit/menu.js |
| P3 | FAIL | Name box at 1280 | Name cut while Class and Type stay in the header | FitDHead should also test the input overflow | inspector/dHeader.js |
| P3 | FAIL | Click the CP chip (card or item) | Folds the whole Inspector | Stop the click on the chip | inspector/dHeader.js, itemHeader.js |
| P3 | FAIL | Card at CP 0 (Strike) | Header hides CP; tile shows CP 0 | Test for a number, not truthiness | inspector/dHeader.js |
| P3 | FAIL | ⋮ > Duplicate (Advance) | Toast says Duplicated "Advance"; copy is named "Swift Technique" | Name "<name> copy" or say the new name | studio/cardJsonDialog.js |
| P3 | FAIL | ⋮ > Add to deck > a built-in deck | Copies the deck, then jumps the Inspector to Deck lists | Stay on Properties | inspector/cardDeckMenu.js, studio/cardJsonDialog.js |

### All controls tested

| Control | Action | Expected | Actual | Result | Screenshot |
|---|---|---|---|---|---|
| Name box | type + Enter | rename, gallery follows | Renamed, toast, tile renamed | PASS | 10-name-after-reload |
| Name box | type + Tab | rename | Renamed, toast; focus drops to body | PASS | - |
| Name box | type + Escape | keep old name | Kept | PASS | 11-name-escape |
| Name box | empty + Enter | keep old name | Kept, no toast | PASS | - |
| Name box | Ctrl+Z after rename | undo | Old name back (no toast) | PASS | - |
| Name box | rename to "Strike" (exists) | warn or allow | Allowed silently; 3 "Strike" tiles | PASS (check intent) | - |
| Name box | reload | kept | Kept | PASS | 10-name-after-reload |
| Name box | look at 1280 / 1600 | whole name or tight mode | "Acid Sp…" cut, Class/Type still shown (not tight) | FAIL | 41-1280-head, 03-card-menu |
| Class dropdown | open / pick Starseer | edit, face follows | Picker with search; header, face, toast Undo | PASS | 20-class-open, 21-class-picked |
| Class dropdown | toast Undo | revert | Reverted | PASS | - |
| Class dropdown | type "war" | filter | "Nothing matches." | PASS | - |
| Class dropdown | Escape | close | Closes; focus to body, not the button | PASS (focus P3) | - |
| Class dropdown | ArrowDown + Enter | pick | Picks (re-tested) | PASS | - |
| Type dropdown | open / pick Attack | edit, face, CP | Works; tags and face follow | PASS | 22-type-open, 23-type-picked |
| Class / Type | reload | kept | Kept | PASS | - |
| Header vs gallery words | look | same words | Header "Colorless · Spell", tile "Classless · Skill" | PASS (mockup maps Colorless; note) | 03-card-menu |
| CP chip | look | CP shown | "CP 15" | PASS | 01-head-crop |
| CP chip | click | nothing / explain | Folds the whole Inspector, no hint (cursor: grab) | FAIL | 30-cp-click |
| CP chip, Strike (CP 0) | look | "CP 0" like the tile | Hidden | FAIL | 31-strike-head |
| Lock | click | pin card, toast | Pinned, toast, icon on | PASS | 32-locked-head |
| Lock | click another card while locked | Inspector stays | Stays on Acid Splash | PASS | 33-locked-click-other |
| Lock | unlock | follow selection | Toast, jumps to current tile | PASS | - |
| Lock | Enter / Space | toggle | Both toggle | PASS | - |
| Lock | reload | (session state) | Not kept | PASS (check intent) | - |
| Header | Tab order | name, class, type, view, lock, ⋮ | In that order | PASS | - |
| Narrow 390 | look | Class/Type move to ⋮ | `tight`; hidden in header | PASS | 41-390-head |
| Narrow 390 | ⋮ > Class: / Type: | picker, edit | Picker opens, edit works, face follows | PASS | 42-390-more-menu, 43-390-tight-class-picker |
| Narrow 1280 | ⋮ | no tight items | None (but name cut, see above) | PASS | 42-1280-more-menu |
| View menu | click open | menu of views, current ticked | 7 views, ✓ on current (mockup has 6; Deck lists extra) | PASS | 02-view-menu |
| View menu | Enter opens | open | Opens | PASS | - |
| View menu | ArrowDown + Enter | move, pick | Nothing; menu closes | FAIL | - |
| View menu | Escape | close, focus back | Closes, focus on button | PASS | - |
| View menu | Tab while open | close | Menu stays open, focus moves on | FAIL | - |
| View menu | click outside | close | Closes | PASS | - |
| View menu at 390 | open | fits screen | Play and Deck lists below the viewport (bottom 900 > 844) | FAIL | 44-390-view-menu |
| Properties | pick | sections back | Back | PASS | - |
| Design | pick | layer editor + preview | Editor column ~16-26px wide, text clipped | FAIL | 50-view-Design, 60b-design-crop |
| Design > Combat Cards / Equipment & Relics tabs | click | switch | Covered by other elements, unclickable | FAIL | 60b-design-crop |
| Design > + Add Layer | click | layer added | "#2 New Layer" added (not visible in crushed column) | PASS | 60-design-after |
| Design > Save Layers to Repo | click | save | POST sent, "Save failed" toast (blocked) | PASS | - |
| Design > Download JSON | click | file | Download triggered (stubbed), no toast | PASS | - |
| Design > preview card select | pick Advance | preview follows | Follows | PASS | - |
| Weights | pick | weights page | Shows, fits pane | PASS | 50-view-Weights |
| Weights > Apply / Discard (nothing staged) | look | disabled with tip | Disabled, title tip | PASS | - |
| Weights > edit a number | change | staged | "Apply (1)", ↺, live total | PASS | - |
| Weights > Discard | click | drop edits | Toast, value back | PASS | 63-weights-discard |
| Weights > Save | click | save | "Save failed" toast (blocked) | PASS | - |
| Weights > Open saved | click | stage saved config | Toast, then the whole Weights page goes blank | FAIL | 61-weights-open-saved |
| Weights > Export ▾ / Weights ▾ | click | menu | Menus open | PASS | 73-, 74-weights-* |
| Weights > Accept new ranks… | click | modal | Confirm modal | PASS | 62-weights-accept |
| Weights > search / group select | type / pick | filter | Filters | PASS | - |
| Card icons | pick | icon templates | Shows; preview grid 795px wide in a 419px pane, controls off the edge | FAIL | 50-view-Cardicons |
| Card icons > Save template | click | save | PUT sent, "Save failed" toast | PASS | - |
| Card icons > Save as template… | click | modal | Modal | PASS | 64-icons-saveas |
| Card icons > Load template | click | load | Toast "Loaded template Minimal." | PASS | 65-icons-load |
| Card icons > Delete template… | click | confirm modal | Modal | PASS | 66-icons-delete |
| Card icons > Game uses select | pick | mark unsaved | "Unsaved edits" | PASS | - |
| Game rules | pick | rules editor | List takes the width; detail column ~90px, words wrap per line; 6 controls right of the pane edge | FAIL | 50-view-Gamerules, 67-rules-Changes |
| Game rules > section select | pick Card types | list changes | Changes | PASS | - |
| Game rules > Save / Revert / Check / Changes | click | answer | "Nothing to save." / "Nothing to revert." / check error / Changes panel | PASS | 67-rules-* |
| Game rules > search | type "acid" | filter | Rows vanish, no "nothing matches" | PASS | - |
| Play | pick | game frame | Frame loads, 304x154 | PASS | 50-view-Play |
| Play > Reload build | click | reload | Reloads, no message | PASS | - |
| Play > Desktop / Mobile | click | frame size changes | Stays 304x154 | FAIL | 68-play-mobile, 69-play-desktop |
| Play > Open in tab | click | new tab | Tab opened | PASS | - |
| Deck lists | pick | deck lists | Shows | PASS | 50-view-Decklists |
| Deck lists > Manage decks… | click | modal | Modal | PASS | 70-decks-manage |
| Deck lists > row ⋮ | click | menu | Open, Duplicate, Test deck, Export deck | PASS | 71-decks-row-menu |
| Deck lists > row click | click Reaver | select deck | Selected, list below changes | PASS | - |
| Deck lists > + New deck | click | modal | Modal | PASS | 72-decks-new |
| ⋮ menu | click / Enter open | menu | Opens | PASS | 03-card-menu |
| ⋮ menu | ArrowDown + Enter | pick | Nothing | FAIL | - |
| ⋮ > Auto-name | click | toggle, rename, toast | On, renamed "Brittle Blight Rite I", toast Undo | PASS | - |
| ⋮ > Auto-name | toast Undo / Ctrl+Z | revert | Name and switch back | PASS | - |
| ⋮ > Duplicate | click | copy, toast | Copy added, Inspector moves to it; copy gets a generated name ("Swift Technique") while toast says Duplicated "Advance" | FAIL | 80-duplicate |
| ⋮ > Save as template… | click / Escape / Enter | modal, save | Modal; Escape closes; Enter saves with toast | PASS | 81-save-template |
| ⋮ > Delete, built-in | click | refuse with reason | Toast "Only cards you added can be deleted" | PASS | 82-delete-builtin |
| ⋮ > Delete, added card | click / Escape / Cancel / Delete | modal confirm | One modal; Escape and Cancel keep; Delete removes, toast; Ctrl+Z restores | PASS | 90-delete-modal, 91-after-delete |
| ⋮ > Reset to default, unedited | click | say so | Toast "No edits to reset" | PASS | - |
| ⋮ > Reset to default, edited | click | modal in words | Modal shows raw keys `workspaceInspector.menu.confirmReset.*`; confirm works | FAIL | 86-reset-modal |
| Confirm modals | Tab | focus stays in modal | Tab walks to the menu bar behind | FAIL | - |
| ⋮ > Add to deck…, custom deck | pick | add, toast | Toast, deck list in Card basics follows | PASS | 87-add-to-deck |
| ⋮ > Add to deck…, built-in | pick Reaver | add to copy | Adds to "Reaver (copy)", then switches the Inspector to Deck lists | FAIL | 89-add-builtin |
| ⋮ > Add to deck… | look | distinct names | Two rows both "New deck" | PASS (note) | 87-add-to-deck |
| ⋮ > Remove from deck… | pick | remove, toast | Removed, toast | PASS | 88-remove-from-deck |
| ⋮ > Rebalance… | click / Escape | modal | Modal; Escape closes | PASS | 83-rebalance |
| ⋮ > Edit card art | click | open Design view | Nothing, no toast | NO-FEEDBACK | 84-edit-art |
| ⋮ > View or edit JSON… | click / Escape | modal | Modal; Escape closes; focus not moved into it | PASS (focus P3) | 85-json |
| ⋮ > Export card JSON | click | file | Download triggered (stubbed), no toast | PASS | - |

Counts: PASS 69, FAIL 18, NO-FEEDBACK 1.

### Not tested

- Real file writes (Save Layers, Weights Save, Save template, Game rules Check): blocked by the harness; verified only to the request and the failure toast.
- Accept new ranks, Delete template, Manage decks and New deck: opened only, not confirmed (would write or change shared data).
- Play game contents beyond the title screen.
- Lock while switching to equipment items (item header belongs to another auditor).
- Mouse drag on the header (dock drag, owned by another component).

## Card basics

### Failures and suggested fixes

| P | Result | Control / repro | What happens | Suggested fix | Likely file |
|---|--------|-----------------|--------------|---------------|-------------|
| P1 | FAIL | MP cost: type -3 or 2.5, Enter (also effect amount -2, upgrade cost 99) | -3 toasts -3 but stores 0; 2.5 is stored; amount -2 stores 0 damage; upgrade 99 stores 10 and toasts 99 | Min, max and step per field in config; toast the stored value | kit/valuePicker.js, inspector/inspectorUi.js, effectRow.js, studioSections.js |
| P1 | FAIL | Change Target or HP cost | No change dot (Rarity gets one) | Compare derived `@target` / `@hpCost` | inspector/basicsChanges.js |
| P1 | FAIL | Weight chip popover: enter 4, then 6 | Chip lags one edit; Enter looks like it did nothing | Refresh after the input stages (bubble phase) | inspector/fieldWeightChip.js |
| P3 | FAIL | Pick the value already set (also override switch) | Toast and a wasted undo step | Return early when unchanged | inspector/inspectorUi.js, studioSections.js, itemSections.js |
| P3 | FAIL | Reload with unapplied edits | Dots, Undo/Apply and section history are gone | Persist section memory | inspector/sectionMemory.js |
| P3 | FAIL | × a field, then + ADD it | Returns at the end, not its old place | Insert in config order | inspector/basicsSection.js |
| P3 | FAIL | Value column vs mockup | 100px vs 124px; "Single Enemy" is cut | Collapse the empty weight column | css/40-inspector.css, config/inspector.json |
| P3 | FAIL | Weight popover title | "common weight" | Capitalise | studio/fieldWeightPopover.js |

### All controls tested

| Control | Action | Expected | Actual | Result | Screenshot |
|---|---|---|---|---|---|
| Class dropdown | open, Escape | list, closes | Colorless ✓, Herald, Reaver, Rogue, Starseer; Escape closes | PASS | menu-class.png |
| Class dropdown | pick Herald | edit, toast Undo, face, dot | Toast "Class: Herald. Undo", face "Herald · Skill", dot on | PASS | - |
| School dropdown | open, pick Martial | edit, Type follows | Martial; Type goes Spell→Skill; both show dots | PASS | dot-after-many.png |
| Type dropdown | open, pick Attack | edit, face | Attack; School goes Martial; face ATTACK | PASS | - |
| Rarity dropdown | pick Uncommon / Rare | edit, chip, CP | Chip +10 / +20, CP updates, dot | PASS | dot-after-rarity.png |
| Target dropdown | pick All Enemies | edit, CP, card text | CP 15→30, text "to all", Rank II | PASS | - |
| Target dot | change Target only | dot shows | No dot (Undo/Apply do appear in label) | FAIL | target-no-dot.png |
| SP cost | pick from list | edit | Works | PASS | menu-spCost.png |
| SP cost | type 14, Enter | "Use 14", edit | Applied 14, dot, toast | PASS | typed-14.png |
| MP cost | type 2, Enter | edit | Applied 2 | PASS | - |
| MP / SP cost | type -3 / -2, Enter | refused or clamped with honest toast | Offers "Use -3", toast "MP cost: -3", stored 0 | FAIL | typed-neg3.png, after-neg3.png |
| MP cost | type 2.5, Enter | refused or rounded | Stored 2.5 (weight -37.5) | FAIL | - |
| Any dropdown | type "abc" | empty list | "Nothing matches.", Enter does nothing | PASS | - |
| Any dropdown | ArrowDown x2, Enter | moves from current | Rare→Special | PASS | - |
| Any dropdown | click again while open | closes | Closes | PASS | - |
| Any dropdown | Escape | closes, focus back on button | Closes; focus goes to body | FAIL | - |
| Any dropdown | pick the current value | nothing changes | Toast "Rarity: Common. Undo", label shows Undo/Apply | FAIL | - |
| Dropdowns, × | Tab | reachable | Tab goes value → × → next value | PASS | - |
| Focused dropdown | Enter | opens | Opens with current ticked | PASS | - |
| Toast Undo | click | reverts, dot clears | Reverts, dot clears | PASS | - |
| Ctrl+Z | after an edit | reverts, dot clears | Reverts, dot clears | PASS | - |
| ⋮ Apply | after Rarity edit | dot clears | Dot clears, toast "Applied ... 1 changed" | PASS | after-apply.png |
| ⋮ Undo | after edit past Apply | back to applied, dot clears | Rare restored, no dot | PASS | - |
| Change dots | several edits | only changed fields | Only changed fields (incl. coupled School/Type) | PASS | dot-after-many.png |
| Change dots | reload with unapplied edits | dot stays until Apply/save | Values kept, all dots gone | FAIL | - |
| Edits | reload | persist | Values and face persist | PASS | - |
| Weight chip | click | popover, input focused | "common weight" popover, input focused | PASS | weight-popover.png |
| Weight popover | type 4 Enter, 6 Enter | chip follows each edit | Chip lags one edit: ±0 then +4 (real 6) | FAIL | weight-after-enter.png |
| Weight popover | Apply | chip, CP, toast | Chip +7, toast "Applied 1 weight change(s)…" | PASS | weight-after-apply.png |
| Weight popover | Ctrl+Z after Apply | revert | Chip back to ±0 | PASS | - |
| Weight popover | Escape, Close, outside click | closes | All close it | PASS | - |
| Weight popover | Multiply toggle + Apply | stage multiply | Chip ×0, CP 20; Ctrl+Z reverts | PASS | weight-multiply.png |
| Weight popover | heading | field name | Lower-case "common weight", "SP weight" | FAIL | weight-popover.png |
| Weight chip | Tab / Enter | reachable | tabindex -1, no role; mouse only | FAIL | - |
| × remove | click | row hides, toast | "Removed Class." | PASS | after-remove-class.png |
| × remove | Ctrl+Z | (view preference) | Not undone; re-add via + Add | PASS | - |
| × remove all | click every × | empty state | "No fields. + Add picks one." | PASS | all-removed.png |
| Field choice | other card, reload | kept | Kept across cards and reload | PASS | - |
| + Add list | open, search "sp" | free fields | Class, HP cost, Price; "sp" → SP cost, Price | PASS | add-menu.png |
| + Add | pick a removed field | row returns in place | Returns, but at the end of the list | FAIL | all-fields-1600.png |
| + Add | all fields shown | feedback | Toast "Every field is already shown." | PASS | - |
| HP cost (+ Add only) | pick 1, type 25 | edit, text | "Pay 25 HP." added to text, toast | PASS | hp-costrule-edited.png |
| HP cost dot | change HP cost | dot shows | No dot | FAIL | - |
| Price (+ Add only) | Formula / Set | edit, dot | "Formula (1 SP, 0 MP)", dot, Undo restores | PASS | price-formula.png |
| Duplicated card | add fields, Rarity Rare | edit | CP -4→-24, dot | PASS | dup-rarity.png |
| Advance | open | rows show | All 7 rows, values right | PASS | - |
| Layout | carets per column, 1600 / 1280 | aligned | Aligned (x 151/364 and 149/358) | PASS | layout-app-1600.png, layout-app-1280.png |
| Layout | value width vs mockup | as mockup | 24px narrower (100 vs 124, 97 vs 110); "Single Enemy" cut to "Single E…" at both widths | FAIL | layout-app-1280-hover.png, layout-mock-1280.png |
| Layout | rows, labels, heights | as mockup | 2 columns, 56px labels, 28px rows, same x for keys and × | PASS | layout-mock-1600.png |
| Dots vs mockup | look | change-only design | Mockup always shows source dots; app shows only changed ones (the new design) | PASS | - |

Counts: PASS 38, FAIL 12, NO-FEEDBACK 0.

### Not tested

- **Card with upgrades:** none of the 119 card tiles shows an upgrade. Upgrade counts belong to Effects anyway.
- **Section label buttons** (+ Add chrome, </>, ✎, ⋮, pin): another auditor owns them. I used ⋮ Apply/Undo and + Add only to drive dots and fields.
- **Saving to file:** writes are blocked (503), so "Save card to its file" clearing dots was not exercised.

## Effects and Tags

### Failures and suggested fixes

| P | Result | Control / repro | What happens | Suggested fix | Likely file |
|---|--------|-----------------|--------------|---------------|-------------|
| P1 | FAIL | Effect row > Multiplier, Points | Not editable ("not available" toast); the mockup edits both, Points has Auto | Add the mockup's pickers | inspector/effectRow.js, featureEdits.js |
| P1 | FAIL | Expanded effect row | No Duration, Trigger, Condition (mockup has them) | Add the fields or say why not | inspector/effectRow.js |
| P1 | FAIL | Tag weight picker: type 2, Enter (also 1, 3) | Picks -2 | Make the exact number the active row | kit/valuePicker.js |
| P1 | FAIL | Add `retain`, set a tag weight, Ctrl+Z | Removes `retain`; the weight stays; its toast has no Undo | Give the staged weight its own Undo | inspector/tagsSection.js |
| P1 | FAIL | + ADD > Block on Acid Splash | New row targets Enemy; text says "Gain 5 Block" | Default target per effect | studio/cardFeatureEdits.js, cardInspectorEdits.json |
| P1 | FAIL | + ADD > Gain Ward Guard | Row shows 0 points while CP goes 15 to 30 | Fix row points | inspector/effectsViewModel.js |
| P3 | FAIL | Effect values look | Editable values read as plain text (as the mockup); locked ones dimmed | Add the ▾ or a hover border as in Card basics | inspector/inspectorUi.js, css |
| P3 | FAIL | Click a locked effect name or trait name | Toast glues a full tooltip to ": not available in Studio yet." | Separate short name for the toast | kit/notWired.js |
| P3 | FAIL | Effects + ADD list | Raw ids ("Status: crimsonBlight"), no per-stack hints | Use status names and hints | inspector/featureChoices.js |
| P3 | FAIL | Tags + ADD picker | Weight column cut off; 448 rows under 192 headings; no Recent group | Ellipsis names, fold headings, record recents | inspector/tagPicker.js, tagsViewModel.js |
| P3 | FAIL | Tag weight look | Normal cursor, no ▾ | Style as a control | inspector/tagsSection.js |
| P3 | FAIL | Keyword weight | ×-0.3333333333333333 | Round for display | inspector/tagsViewModel.js |

### All controls tested

| Control | Action | Expected | Actual | Result | Screenshot |
|---------|--------|----------|--------|--------|------------|
| Effect row body | click / click again | unfold details / fold | Unfolds, folds | PASS | e3-open-acid.png |
| Effect row | Tab to it, Enter | unfold by keyboard | Row has tabindex -1; cannot be reached | FAIL | - |
| Details panel | look | Status, Stacks, Target, Multiplier, Points, Duration, Trigger, Condition + math | Duration, Trigger, Condition missing | FAIL | e3-open-acid.png |
| Status name | click | searchable status list | List with +n/stack hints, current ✓ | PASS | status-picker.png |
| Status name | type `weak`, Enter | change status | Frail is now Weak, Undo toast, face follows | PASS | - |
| Status name | type `xyz`, Enter | no pick | "Nothing matches.", Enter does nothing | PASS | - |
| Stacks | pick 5 from list | stacks 5, CP follows | Toast with Undo, CP 15 -> 20 on face | PASS | - |
| Amount (Damage) | type `4` / `37`, Enter | set any number | Set; "Use 37" row offered | PASS | strike-count-picker.png |
| Amount | type `abc` | no pick | "Nothing matches." | PASS | - |
| Amount | type `-2`, Enter | refuse a negative | Accepted; card text becomes "0 damage." | FAIL | - |
| Amount / Stacks | Tab + Enter on button | open list | Opens | PASS | - |
| Any value list | Escape | close, focus back on the button | Closes; focus drops to `<body>` | FAIL | - |
| Target | click, ArrowDown, Enter | pick next | "Damage target: All enemies", text follows | PASS | strike-target-picker.png |
| Target | type `self`, Enter | pick Self | Picked | PASS | - |
| Target | pick Ally, toast Undo | revert | Reverted to Self | PASS | - |
| Any value edit | Ctrl+Z | revert | Reverts the last edit | PASS | - |
| Effect name (non-status) | click / Enter | locked with a reason | Toast "not available" | PASS | locked-toast.png |
| Multiplier ×n | click / Enter | edit (mockup) | Toast "not available" only | FAIL | locked-toast.png |
| Points | click / Enter | edit, Auto or number (mockup) | Toast "not available" only | FAIL | locked-toast.png |
| Formula amount (Backstep, Evade) | click | locked with reason | Toast "Worked out by a formula…" | PASS | e3-backstep-formula.png |
| "shared" points (Cleansing Embers) | click | locked with reason | Toast | PASS | - |
| Locked-control toast | read | short clear words | "Damage. To use another effect, remove this one and add it.: not available in Studio yet." | FAIL | locked-toast.png |
| Value buttons | look | readable as editable | Plain text like the mockup; Card basics has ▾; owner flagged | FAIL | e3-AcidSplash.png |
| × remove effect | hover, click | remove with Undo | Shown on hover; removes, Undo toast, CP 81 -> 61 | PASS | - |
| × remove effect | Ctrl+Z | restore | Restored in place | PASS | - |
| Effects + ADD | click / click again | open / close list | Opens searchable list, second click closes | PASS | add-picker.png |
| Effects + ADD | type `zzzz` | empty state | "Nothing matches." | PASS | - |
| Effects + ADD | ArrowDown x3, Enter | add the active row | Added Gain Ward Guard, Undo toast | PASS | - |
| Effects + ADD | Escape | close | Closes; focus to `<body>` | PASS | - |
| Effects + ADD | Tab to it | reachable | tabindex -1, cannot be reached | FAIL | - |
| Effects + ADD list | look | clear names with hints (mockup: "+n/stack") | Mix of "Damage" and raw "Status: bleed", "Status: crimsonBlight", "Status: Ward — Temp HP (ward)"; no hints | FAIL | add-picker.png |
| Add status (Burn) | search, Enter | status row | Burn 2 · Enemy, +5.3, CP follows | PASS | e3-many-kinds.png |
| Add Damage | search, Enter | damage row | Damage 6 · Enemy, CP follows | PASS | e3-many-kinds.png |
| Add Block / Heal HP / Gain Ward Guard | search, Enter | row targeting Self | Rows added, but target "Enemy" while text says "Gain 5 Block" | FAIL | e3-many-kinds.png |
| Add Draw Cards | search, Enter | row without target | Draw Cards 2, no target | PASS | e3-many-kinds.png |
| Add Gain Ward Guard | points | points match CP change | Row shows 0 points; CP rose 15 -> 30 | FAIL | - |
| Warning chip (Move Cards, Grant Roll Mode) | look, hover | amber chip with reason | "⚠ Needs config", tooltip gives the missing fields | PASS | e3-many-kinds.png |
| Effect edits | reload | kept | Kept (Strike amount 6, Acid Splash) | PASS | - |
| Effect edits on a duplicated card | edit, reload | copy changes, original not | Copy "Brittle Blight Rite I" changed and kept; Acid Splash unchanged | PASS | - |
| Tags + ADD | click | tag list, search focused | Opens, search focused, family headings | PASS | tag-picker.png |
| Tags + ADD | ArrowDown x2, ArrowUp, Enter | add active | Added ethereal, Undo toast, CP 15 -> 16 | PASS | - |
| Tags + ADD | type `exhaust`, Enter | add | Added, face text "Exhaust" | PASS | - |
| Tags + ADD | type `qqqq` | empty state | "No tag matches. Every match is already on the card." | PASS | - |
| Tags + ADD | Escape / click outside | close | Closes; focus to `<body>` | PASS | - |
| Tags + ADD | Tab to it | reachable | tabindex -1 | FAIL | - |
| Tag picker heading | click twice | fold / unfold | Folds and unfolds | PASS | - |
| Tag picker | look | weight hint per row (mockup) | Hints exist but are clipped past the menu's right edge; 449 rows, about 200 family headings | FAIL | tag-picker-zoom.png |
| Tag picker "Recent" | reopen after adding | Recent heading first (mockup) | No Recent heading | FAIL | - |
| Tag chip × | click | remove with Undo | Removed, Undo toast, toast Undo restores | PASS | - |
| Tag chip × | hover | tooltip | aria-label only, no title (mockup same) | PASS | - |
| Tag weight (tag chip) | click, pick +1 | stage weight with toast | "weight is now 1 (Apply it in Weights)", chip shows +1 | PASS | weight-picker.png |
| Tag weight | type `2`, Enter | weight +2 | Picks -2 (first match) | FAIL | weight-picker.png |
| Tag weight | type `7`, Enter | any number | "Use 7", staged +7 | PASS | - |
| Tag weight | Ctrl+Z after change | revert the weight | Weight stays; Ctrl+Z undoes the earlier card edit instead (removed `retain`) | FAIL | - |
| Tag weight | look | looks clickable | cursor auto, no ▾; only the tooltip tells | FAIL | e4-AcidSplash.png |
| Tag weight | Tab to it | reachable | tabindex -1 | FAIL | - |
| Keyword weight (×0.5 etc.) | click | read-only | Nothing, styled as text with no pointer; the chip's tooltip explains | PASS | - |
| Keyword weight | look | short number | `ash` shows ×-0.3333333333333333 in the picker | FAIL | - |
| Tag weight | reload, other card | global, kept | Kept; Arcane Bolt shows the same staged +7 | PASS | e4-after-weight.png |
| Tag add/remove | reload | kept | Kept | PASS | - |
| Tags empty card (Advance) | look | empty line | "No tags. + Add picks one." | PASS | - |

Counts: PASS 41, FAIL 20, NO-FEEDBACK 0.

### Not tested

- A card with upgrades: the Effects/Tags sections of an upgrade belong to the Upgrades auditor; base card only here.
- Section-label buttons other than + ADD (</>, ✎, ⋮, ↶ Undo, ✓ Apply): another auditor.
- Tag weight Apply/Discard in the Weights view: outside this pane.
- Ctrl+D did not duplicate in one run (gallery shortcut, not mine); the context-menu Duplicate was used instead.

## Card text, Upgrades, Appearances

### Failures and suggested fixes

| P | Result | Control / repro | What happens | Suggested fix | Likely file |
|---|--------|-----------------|--------------|---------------|-------------|
| P1 | FAIL | Card text > type words > Apply | Stored, but line and face keep the generated text; toast says "as typed" | Show the typed text, with "Face prints: …" under it | inspector/textSection.js |
| P1 | FAIL | Starter copies when the save fails | Row keeps the new value and a success toast sits beside the error; reload reverts | Await the save; revert on failure | studio/cardAppearances.js, inspector/studioEdits.js |
| P1 | FAIL | Starter copies pick | Writes the repo file at once: no confirm modal, no Undo | Confirm modal naming deck and file | inspector/studioSections.js, confirmAction.js |
| P1 | FAIL | Upgrades: preview | No upgraded card preview anywhere (old Studio had one) | Add a Preview upgraded toggle | inspector/studioViewModel.js |
| P1 | FAIL | Upgrades: edit | Cannot add or remove an upgrade effect or edit upgrade text | + ADD, ×, text row with Auto | inspector/studioViewModel.js, studioEdits.js |
| P3 | FAIL | Auto to Custom | Toast has no Undo | Use ToastWithUndo both ways | inspector/textSection.js |
| P3 | FAIL | Card text modal | Focus on Apply; 2-row box that clips | Focus the box, wrap, 4+ rows | kit/modal.js |
| P3 | FAIL | Upgrade rows look | Labels wrap, no caret | Ellipsis and caret | inspector/choiceRows.js |
| P3 | FAIL | Appearances wording | "1 copies"; pools as raw ids | Plural keys, pool labels | studioText/workspaceInspector.json, inspector/studioViewModel.js |

### All controls tested

| Control | Action | Expected | Actual | Result | Screenshot |
|---|---|---|---|---|---|
| Card text words | Click | Modal with the template | Modal "Card text", template prefilled | PASS | 10-text-modal |
| Text modal | Escape | Close, no change | Closes, no change | PASS | |
| Text modal | Cancel | Close, no change | Closes, no change | PASS | |
| Text modal | Open: focus | Focus in the text box | Focus on Apply button | FAIL | |
| Text modal | Long template | Wraps, readable | 2-row textarea, `white-space: nowrap`, end of text cut | FAIL | 10-text-modal |
| Text modal | Enter in textarea | Newline | Newline (Ctrl+Enter does nothing) | PASS | |
| Text modal | Apply custom words | Section shows the custom words (old Studio: template + "face prints" line) | Toast "Card text is as typed." + Undo; stored and survives reload, but line and gallery face keep the generated text | FAIL | 11-text-applied |
| Text modal | Ctrl+Z / Ctrl+Y after Apply | Undo / redo | Works (Undo/Apply chips follow) | PASS | |
| Text modal | Apply empty text | Generated words shown | Generated words shown | PASS | |
| Stale-token warning | Template with `{bogus}` `{block}` | Warning per stale token | Two amber lines, one per token | PASS | 41-stale-warnings |
| Auto/Custom mark | Click Custom | Auto, text rewritten, toast | Auto, template rewritten from effects, toast + Undo | PASS | 40-auto-on |
| Auto/Custom mark | Click Auto | Custom, toast with Undo | Custom, toast without Undo | FAIL | |
| Auto/Custom mark | Ctrl+Z / toast Undo after Auto on | Mark back to Custom | Template reverts, mark stays Auto | FAIL | |
| Auto/Custom mark | Scope | Old Studio: one global toggle | Global (Advance turns Auto too), as old Studio | PASS | |
| Auto/Custom mark | Reload | Kept | Kept | PASS | |
| Words + mark | Tab / Enter | Reachable by keyboard | No tabindex, not focusable | FAIL | |
| Card text look | vs mockup E5 | line-row, words + "Auto" right | Same | PASS | 50-e5 |
| Upgrade effect value (Frail) | Click | Picker, search focused, current ticked | As expected | PASS | 21-frail-picker |
| Upgrade effect value | Pick 4 | Row 4, toast + Undo | As expected | PASS | |
| Upgrade effect value | Type 7 + Enter | Row 7 | As expected | PASS | |
| Upgrade effect value | ArrowDown x2 + Enter | Picks | Picks 4 | PASS | |
| Upgrade picker | Escape | Closes | Closes, no change | PASS | |
| Upgrade edits | Ctrl+Z, toast Undo | Revert | Revert | PASS | |
| Upgrade target (Frail target) | Pick All Enemies, Ctrl+Z | Changes, toast, reverts | As expected | PASS | |
| Upgrade SP cost | Pick 0, then Same | Row 0, then Same | As expected | PASS | |
| Upgrade MP cost | Type 3 + Enter | Row 3 | As expected | PASS | |
| Upgrade SP cost | Type -1 / 99 + Enter | Rejected or toast shows stored value | Stored 0 / 10, toast says "-1" / "99" | FAIL | |
| Upgrade SP cost | Type abc | No pick | "Nothing matches." | PASS | |
| Upgrades | Reload | Kept | Kept | PASS | 22-upgrades-edited |
| Upgrades on card without upgrade (Strike) | SP cost 0 | Creates upgrade | Works | PASS | 23-strike-upgrade |
| Upgrades on duplicate | Copy, then edit | Copied, independent | Copied; edit leaves original | PASS | |
| Upgraded preview | Look in Properties, Design, Game rules, Weights, gallery | Some upgraded face (old Studio "Preview upgraded") | None anywhere | FAIL | 24-view-* |
| Upgrade add/remove effect, upgrade text + Auto | Find | Old Studio had them | Missing; only numbers, targets, SP, MP | FAIL | |
| Upgrade rows look | vs Card basics / mockup | One-line rows, dropdown look | "Vulnerable target" wraps to 2 lines; value buttons have no caret | FAIL | 51-studio-sections |
| Custom decks | Add to deck via ⋮ | Row updates | "NewStarSeer, New deck" at once | PASS | 60-appearances-decks |
| Custom decks | Look | Value aligned with column | Read-only value ~11px left of dropdown column | FAIL | 51-studio-sections |
| Starter copies | Click, Escape | Picker, closes | As expected | PASS | 30-starter-picker |
| Starter copies | Pick 2 | Confirm modal (writes a repo file), Undo | Writes `PUT /__content/file` at once, no modal, no Undo, Ctrl+Z nothing | FAIL | 31-starter-picked |
| Starter copies | Save fails | Row reverts, error only | Row keeps 2, "Starter: Shared: 2 copies." toast beside the error; reload shows 3 | FAIL | 31-starter-picked |
| Starter copies | Toast copy | Plain | "Starter: Shared: 2 copies."; code gives "1 copies" | FAIL | |
| Card pools | Read | Readable pool names | Raw ids, e.g. "counter default", "strike default" | FAIL | |
| Appearances on duplicate | Read | None | Custom decks None, starters 0 | PASS | |

### Not tested

- E5 label chrome (`</>`, ✎, ⋮, ↶ Undo, ✓ Apply) and Studio-section fold: these belong to the
  section-label component.
- A real successful starter-copies save: the harness blocks every write.
- The custom deck "Name ×N" text: Add to deck refuses a second copy ("already holds this card"),
  and no scanned card was in a deck twice.
- Upgrade text auto-sync (`SyncUpgradeText`): no upgrade text control exists to observe it.

## Art layers, Override, Score parts

### Failures and suggested fixes

| P | Result | Control / repro | What happens | Suggested fix | Likely file |
|---|--------|-----------------|--------------|---------------|-------------|
| P1 | FAIL | Score parts (e.g. Brace, Ember Wave) | Parts do not add up to CP (50 of 119 cards; 10 of 20 in my sample): rarity discount missing | Add a Rarity row | inspector/studioViewModel.js PartRows |
| P2 | NO-FEEDBACK | Art: disabled Background "Shown" | Click does nothing | Toast the tooltip reason | inspector/artLayerRows.js |
| P2 | NO-FEEDBACK | Art: disabled "Reset to default layers" | Click does nothing | Toast the tooltip reason | inspector/artLayerRows.js |
| P3 | FAIL | Score parts with Override on | CP row not marked as overridden; parts no longer sum | Mark "(override)" | inspector/studioViewModel.js |
| P3 | FAIL | Override switch toast | "Override Override: On." | Own wording for the switch | inspector/studioViewModel.js |
| P3 | FAIL | Art: Alt+Up/Down | No toast or Undo (drag has both) | Same toast | inspector/artSection.js |
| P3 | FAIL | Score part rows | Raw keys; some tooltips empty | Words and tips per key | inspector/studioViewModel.js |
| P3 | FAIL | Art layer labels | "Foreground effect" wraps; mixed capitals | Ellipsis, capitalise | studio/cardArtRows.js |

### All controls tested

| Control | Action | Expected | Actual | Result | Screenshot |
|---|---|---|---|---|---|
| Art: thumbnails | View (art served) | Each layer's art | Correct art per layer | PASS | 21-sections-with-art.png |
| Art: thumbnails | View (no art cache) | Fallback | Broken-image icon (env) | PASS (env) | 00-acid-overview.png |
| Art: thumbnail | Hover | Says what it shows | "Status glow shows cue.prepared.glow ... Click to pick" | PASS | 42-hover-thumb.png |
| Art: thumbnail | Click / Enter | Asset picker | Search picker, input focused, current ticked | PASS | 30-asset-picker.png |
| Art: picker | Type "effect.2" | Filters | 2 matches | PASS | |
| Art: picker | Pick Z.effect.2 | Layer art changes | Toast with Undo; thumb and gallery face change | PASS | 31-face-new-asset.png |
| Art: picker | Pick Default | Back to default | Toast; thumb and face back to Z.effect.1 | PASS | |
| Art: picker | Escape | Closes, focus back on thumb | Closes; focus lands on body | FAIL | |
| Art: picker (Status mark) | Open | Matching art kind | Lists object art + cue.prepared.mark (same rule as old Studio) | PASS | |
| Art: Shown | Click / Enter | Shown/Hidden menu | Menu, current ticked; arrows + Enter work | PASS | 10-shown-menu.png |
| Art: Shown | Pick Hidden | Hides layer on face | Toast "Object is now Hidden. Undo"; layer gone from face | PASS | 22-face-hide-Object.png |
| Art: Shown | Escape on menu | Closes | Closes, no change | PASS | |
| Art: Shown | Toast Undo / Ctrl+Z | Restores | Restored | PASS | |
| Art: Background Shown (disabled) | Click | Says it cannot hide | Nothing (tooltip only on hover) | NO-FEEDBACK | 40-hover-disabled-bg.png |
| Art: grip | Hover | Tip, grab cursor | "Drag to reorder ... Alt+Up or Alt+Down", cursor grab | PASS | |
| Art: grip | Alt+Down / Alt+Up | Moves one place, focus stays | Moves; focus stays on grip; face z-order follows | PASS | |
| Art: grip | Alt+Down / Alt+Up feedback | Toast with Undo like drag | No toast (drag shows "Art layers reordered. Undo") | FAIL | |
| Art: grip | Alt+Up at top, Alt+Down above Background | No move | No move | PASS | |
| Art: grip | Drag Object to top | Reorders | Toast with Undo; rows and face z-order follow | PASS | 32-drag-mid.png, 33-face-after-reorder.png |
| Art: Background grip | Hover / drag | Fixed | "The background stays at the bottom."; not focusable | PASS | |
| Art: rows | Tab | Grip > thumb > Shown > next row | That order | PASS | |
| Art: all edits | Reload | Kept | Hidden, asset, order kept; face same | PASS | 34-after-reload.png |
| Art: Reset to default layers | Click (customised) | Drops choices | Toast with Undo; rows and face back; button disables | PASS | 12-after-reset.png |
| Art: Reset | Ctrl+Z | Restores | Restored | PASS | |
| Art: Reset (disabled) | Click | Says why | Nothing (tooltip only on hover) | NO-FEEDBACK | 41-hover-disabled-reset.png |
| Art: layer labels | View | Readable | "Foreground effect" wraps to 2 lines; "weak effect", "entombed glow" lower case | FAIL | 80-brace-parts-mismatch.png |
| Art + Override on a duplicate | Hide Object, override CP 7, reload | Copy only | Copy changes, original untouched, kept on reload | PASS | 70-dup-face-hidden.png |
| Override switch | Click | On/Off menu | Menu | PASS | |
| Override switch | Off > On | Rank and CP rows appear | Rows "Scored"/"Scored" appear | PASS | 50-override-on-Advance.png |
| Override switch | Toast text | "Override: On." | "Override Override: On." | FAIL | 82-override-toast.png |
| Override switch | Pick the value it already has | No edit | New undo step and toast | FAIL | |
| Override Rank | Click | Scored, Unranked, Rank 1-5 | That list | PASS | |
| Override Rank | Pick Rank 3 | Rank changes | Face badge III, Score parts Rank 3, toast | PASS | |
| Override CP | Type 42, Enter | CP 42 | Header CP 42, gallery CP 42, Score parts CP 42 | PASS | 51-override-rank-cp-Advance.png, 52-face-override-Advance.png |
| Override CP | Escape | Closes | Closes, no change | PASS | |
| Override CP | Pick Scored | Back to scored CP | -2 back everywhere | PASS | |
| Override (all) | Reload | Kept | Kept | PASS | |
| Override | Ctrl+Z after CP / after Off | Restores | Restores | PASS | |
| Override switch | On > Off | Rows go, scored CP back | Yes, header/face back to -2 | PASS | |
| Header CP | Card at CP 0 (scored or override) | Shows "CP 0" | CP chip missing (Strike, Defend, Censure, Ward, 9 cards) | FAIL | 81-strike-header-no-cp.png |
| Score parts: CP row | 119 cards | Same as header and face | Same (except header CP 0 above) | PASS | |
| Score parts: Rank row | View | Scored or overridden rank | Correct | PASS | |
| Score parts: part rows | Do they add up to CP | Sum = CP | 50 of 119 cards are off by the rarity discount (10 or 20): Brace CP -9, parts +1 | FAIL | 80-brace-parts-mismatch.png |
| Score parts with override | View | Shows CP is overridden | CP row shows override value, parts sum to scored raw, no marker (Strike 0 vs -4) | FAIL | 81-strike-header-no-cp.png |
| Score parts: area cards | Battle Cry, Meteor | Area part split out, sum holds | Area part shown; sum holds apart from rarity | PASS | |
| Score parts: row tips | Hover | Explains part | Empty tip for effect count, area, HP cost, category:* | FAIL | |
| Score parts: labels | View | Readable words | Raw keys: pullRetreat, ramp.honed, category:sweep, maneuver:smash | FAIL | |
| Label right-click (Upgrades, Appearances, Art layers, Override, Score parts) | Right-click | Menu: name, Open beside Properties, Open in C, Open floating | Exactly that (matches mockup) | PASS | |
| Label menu | Escape | Closes | Closes | PASS | |
| Open beside Properties (all 5) | Click | Section in its own pane beside | Pane holds only its title; section gone from Properties | FAIL | 60-tear-ART_LAYERS-Open_beside.png |
| Open beside Properties | Look | Properties header readable | Narrow Properties: "Acid", "Properties", "CP 15" overlap | FAIL | 60-tear-ART_LAYERS-Open_beside.png |
| Open in C (all 5) | Click | Section as a C tab | Tab "Score parts" opens with an empty body | FAIL | 60-tear-SCORE_PARTS-Open_in_C.png |
| Open floating (all 5) | Click | Floating window with section | Empty floating window | FAIL | 60-tear-UPGRADES-Open_floating.png |
| Torn-off pane | Select another card | Fills | Stays empty | FAIL | |

Counts: PASS 37, FAIL 15, NO-FEEDBACK 2.

### Not tested

- Real art from the worktree: no `.art-cache` there; art checks used the main checkout's cache through a test route.
- Closing a torn-off pane to return its section: the empty panes had no close control I could find; reload
  (URL forces `layout=Default`) returns the section, so persistence of a torn-off layout was not checkable.
- Dragging a section out of its pane (drag tear-off): outside the right-click scope.
- Upgrades and Appearances rows themselves: only their label right-click is in this duty.
- Phone width (390x844).

## Equipment inspector

### Failures and suggested fixes

| P | Result | Control / repro | What happens | Suggested fix | Likely file |
|---|--------|-----------------|--------------|---------------|-------------|
| P1 | FAIL | Item ⋮ > Delete | Two confirm modals; a built-in item says it cannot be deleted only after both | Drop the extra confirm; refuse built-ins up front | inspector/itemHeader.js |
| P1 | FAIL | Item ⋮ > Add to Loadout | List spills out of the short modal and covers Cancel/Add; says "decks", "cards" | Let the modal grow; loadout wording | kit/modal.js, studioText/editorDock.json |
| P2 | NO-FEEDBACK | Relic header "Relic" button | Click does nothing | Plain text, or toast the reason | inspector/itemHeader.js |
| P2 | NO-FEEDBACK | Ctrl+D / Del (listed in ⋮; card too for Ctrl+D) | Nothing happens | Bind the shortcuts for the inspected object | keys/workspaceKeys.js |
| P2 | NO-FEEDBACK | Item section ⋮ > Undo with nothing to undo | Silent (card sections toast) | Same blocker toast | inspector/sectionChrome.js moreItems |
| P3 | FAIL | Item section ⋮ menus and pin toast | Use card names (EFFECTS on Traits) | Pass the item section title | inspector/sectionChrome.js, panels/panelsDockMenu.js |
| P3 | FAIL | Delete the inspected item | Empty panes titled CARD BASICS / EFFECTS… | Retitle in the no-entry branch | inspector/itemSections.js |
| P3 | FAIL | Trait chips | Raw code "(anyAttack.cardPierce=+1)" | Label and amount only | inspector/itemViewModel.js |
| P3 | FAIL | Traits + ADD > "+ Block" twice | Two Card Block rows; toast name differs from row | Raise the existing amount | inspector/itemSections.js |
| P3 | FAIL | Reload | Equipment filter and selected item are dropped | Persist them | studio/workingContext.js |

### All controls tested

| Control | Action | Expected | Actual | Result | Screenshot |
|---|---|---|---|---|---|
| Filter > Equipment, item tile | click | Inspector shows the item | Header + Item basics / Traits / Score override / Score breakdown | PASS | 01-Arbalest.png |
| Header name | type, Enter | rename, toast, tile follows | "Renamed to Arbalest Mk2", tile renamed | PASS | a-Arbalest-2200-renamed.png |
| Header name | type, Escape | revert | Reverts to old name | PASS | — |
| Header name | clear, Enter | keep old name | Old name kept | PASS | — |
| Header name | Ctrl+Z after rename | undo | Name restored | PASS | — |
| Header name | Tab | next control | Focus moves to the view button | PASS | — |
| Header kind (relic, disabled) | click | say why it cannot change | Nothing; only the hover tooltip | NO-FEEDBACK | i-relic-head.png |
| Header kind/type (weapon, armour) | look | shown or in ⋮ | Header is "tight" at every width; kind hidden, type moved to ⋮ | PASS | a-Arbalest-2200-head.png |
| ⋮ > Weapon type (tight) | pick | change type | Picker opens, pick changes type, toast | PASS | d-Arbalest-menu.png |
| Header CP chip | click | nothing / info | Folds the whole Inspector (looks like a value, not a fold handle) | FAIL | a-Arbalest-2200-cp-click.png |
| View menu | open | 7 views | Properties, Design, Weights, Card icons, Game rules, Play, Deck lists | PASS | a-Arbalest-2200-view-menu.png |
| View > Properties | pick | item sections | Item sections | PASS | — |
| View > Design | pick | item's design | Tool column squeezed to a ~25px strip; preview shows Acid Splash, not the item | FAIL | a-Arbalest-2200-view-Design.png |
| View > Weights / Card icons / Game rules / Play / Deck lists | pick | switch view | Each switches; header stays on the item | PASS | a-Arbalest-2200-view-*.png |
| ⋮ menu | open | item actions | Type, Duplicate, Add to Loadout, Copy JSON, Export JSON, Delete | PASS | d-Arbalest-menu.png |
| ⋮ > Duplicate | click | copy + toast | "Duplicated Arbalest", tile "Arbalest copy" (inspector stays on the original) | PASS | d2-Arbalest-dup.png |
| ⋮ > Copy JSON | click | clipboard + toast | JSON copied, "Copied Arbalest as JSON" | PASS | — |
| ⋮ > Export JSON | click | download | Download fired (stubbed), no toast | PASS | — |
| ⋮ > Add to Loadout | open | pick list | Modal opens; the list overflows the modal and covers Cancel/Add; reads "Select all decks", "1 card" for loadouts | FAIL | d-Arbalest-Add_to_Loadout_.png, d2-Arbalest-loadout-picked.png |
| Add to Loadout | pick, close list, Add | add + toast | "Added 1 to NewStarSeer", loadout shows 2 gear | PASS | j-loadout-added.png |
| Add to Loadout | Escape | close | 1st Esc closes the list, 2nd the modal | PASS | — |
| ⋮ > Delete (built-in) | click, confirm | one modal, or say it cannot be deleted | Two confirm modals in a row, then toast "comes with the game and cannot be deleted" | FAIL | d2-Arbalest-delete-builtin-modal1.png, -after1.png |
| ⋮ > Delete | Cancel / Escape | close, keep | Closes, item kept | PASS | — |
| ⋮ > Delete (duplicate) | click, confirm | one modal, delete, Undo toast | Two confirm modals, then deleted with Undo toast | FAIL | d2-Arbalest-delete-dup-modal.png, -modal2.png |
| Inspector after delete | look | empty item panes | Panes titled CARD BASICS / EFFECTS / TAGS / CARD TEXT saying "Pick equipment…" | FAIL | d2-Arbalest-delete-dup-after.png |
| Ctrl+Z after delete | key | restore | Duplicate restored | PASS | — |
| Ctrl+D, Del (shown in ⋮) | key with item selected | duplicate / delete confirm | Nothing happens, no message | NO-FEEDBACK | — |
| Item basics > Rarity (weapon, armour, relic) | pick, Ctrl+Z | edit, toast, CP and tile follow | Works; tile meta updates; Undo restores | PASS | b-Arbalest-E2-picker.png |
| Item basics > Weapon type | pick, Ctrl+Z | edit | Base traits, CP, convention name follow | PASS | — |
| Item basics > Poise damage, Range | pick, Ctrl+Z | edit | Works | PASS | — |
| Item basics > Armour group, Armour poise | pick, Ctrl+Z | edit | Works; base traits follow group | PASS | — |
| Value pickers | Escape | close, no change | Closes | PASS | — |
| ✦ Use convention name | click, Ctrl+Z | rename + toast | "Named Steadfast Mail I", Undo restores | PASS | c-Ashen_Vigil-convention.png |
| Traits > base chip | click / hover | read-only, says why | Tooltip "cannot be removed here" | PASS | — |
| Traits > base chip | look | readable label | Shows raw code, "Base: Pierce (anyAttack.cardPierce=+1)" | FAIL | 01-Arbalest.png |
| Traits > trait name | click | "not available" | Toast "Card Block: click to change the amount.: not available in Studio yet." (tip text inside the toast) | FAIL | — |
| Traits > amount | pick / type 3, Ctrl+Z | edit, CP follows | "Card Block: 3", CP 1 → 8; Undo restores | PASS | c-Ashen_Vigil-amount-picker.png |
| Traits > points | click | "not available" | "not available in Studio yet" toast | PASS | — |
| Traits > × | click, Ctrl+Z | remove + Undo toast | Removed, CP follows, Undo restores | PASS | — |
| Traits > + ADD | open, Escape | searchable list | Quick traits + fields; Escape closes | PASS | c-Ashen_Vigil-add-picker.png |
| Traits > + ADD | pick | add a row | Adds; same trait can be added twice (two "Card Block" rows; "Poise bonus" on top of the base one); toast says "+ Block" while the row says "Card Block" | FAIL | c-Ashen_Vigil-after-add.png |
| Traits (relic) | look | no add, explains | "Passive or trigger relic"; Ashen Grip shows raw "Property: ashenGrip" | FAIL | f-relic.png |
| Score override > Override | On | rank and CP rows | Rows appear; toast "Override Override: On." | FAIL | f-override-on.png |
| Score override > Override | pick the current value | nothing | Toast "Override Override: Off." and an empty undo step | FAIL | — |
| Score override > Rank | pick | header rank | "CP -7 · Rank 2" | PASS | — |
| Score override > CP | type 42 / -5 | header + breakdown CP | Both follow | PASS | f-override-set.png |
| Score override > Off | pick | scored values back | Back to scored CP | PASS | — |
| Score breakdown rows | click / hover | read-only, tips | Read-outs with tips; follow every edit | PASS | — |
| Inspector pane | wheel | reach Score breakdown | Pane scrolls | PASS | h-scrolled.png |
| Section label | click / Enter | fold / unfold | Works | PASS | — |
| Section ⋮ | hover, click | menu for the item section | Opens, but headed CARD BASICS / EFFECTS / TAGS / CARD TEXT and "DOCK TAGS"; tips "Card basics: undo, apply…" | FAIL | c-Ashen_Vigil-E3-more.png, f-E4-more.png |
| Section ⋮ > Undo | nothing to undo | "Nothing to undo" | Nothing, no toast | NO-FEEDBACK | — |
| Section ⋮ > Floating window | click | float pane | Score breakdown floats | PASS | f-E5-floating.png |
| Section pin | click | auto-hide + toast | Hides; toast says "Effects hidden to the edge" for Traits | FAIL | f-E3-pin.png |
| Switch item → card → item | click tiles | header and panes swap | Swaps both ways, values correct | PASS | e-switch-card.png, e-switch-item.png |
| Edits after reload | reload | kept | Rarity, added trait, rename, override CP kept | PASS | i-reload-renamed.png |
| Gallery filter / selection after reload | reload | Equipment filter and selected item kept | Equipment unticked, Acid Splash shown | FAIL | e-reload.png |

Counts: PASS 39, FAIL 15, NO-FEEDBACK 3.

### Not tested

- Header type button in its non-tight form: the header was tight for every weapon/armour tried (even
  Dagger at 2200px), so the type was exercised through ⋮ only.
- Section ⋮ > Left / Right / Bottom drawer / Document tab / Auto hide / Reset all panels: dock
  behaviour, shared with the panels audit; only Floating window was run.
- Duplicate opening the copy: the inspector stays on the original; whether it should switch was not
  judged.
- Phone width (390px) look of the item inspector: screenshot taken (g-390.png) but not judged.
- Item tiles do not show CP like card tiles; not judged against the mockup.

## Section tools, docking, keyboard, tooltips

### Failures and suggested fixes

| P | Result | Control / repro | What happens | Suggested fix | Likely file |
|---|--------|-----------------|--------------|---------------|-------------|
| P1 | FAIL | Strike: + ADD > Block, then Effects ↶ Undo or ⋮ Back to applied | Effect reverts; card text keeps `{block}` and warns; Ctrl+Z is clean | Restore the text template in the same step | inspector/sectionSliceEdit.js, sectionMemory.js |
| P1 | FAIL | Focus </>, ✎, ⋮, pin, Undo or Apply; press Enter | Folds the section instead; focus lost | Fold only when the target is the label | kit/fold.js |
| P1 | FAIL | Right-click a Studio section > Open beside / in C / floating | Empty pane; section leaves Properties | Draw Studio sections in the pane render | panels/panelsSectionsTearOff.js, inspector/studioSections.js |
| P1 | FAIL | Upgrades, Appearances, Art layers, Override, Score parts labels | No + ADD, Undo/Apply, </>, ✎ or ⋮ | Decorate them like card sections | inspector/studioSections.js |
| P1 | FAIL | Card section ⋮ | Export / Import this section missing (mockup has both) | Add both | inspector/sectionChrome.js |
| P1 | FAIL | Any ⋮ or view menu by keyboard | Arrows and Enter do nothing | Roving focus | kit/menu.js |
| P1 | FAIL | Tab to + ADD, weight chips, effect rows, tag weights, card text, Auto mark, ✎ checkboxes | Not reachable | Buttons or tabindex with Enter/Space | inspector/*Section.js, sectionPartsMenu.js |
| P1 | FAIL | Tab inside a confirm or layout modal | Focus walks behind it | Trap and restore focus | kit/modal.js |
| P1 | FAIL | Fold, dock, reorder sections, reload | All reset (mockup keeps them) | Persist panel state | panels/panelsStore.js |
| P3 | FAIL | Escape or pick in a dropdown; Enter on a section label | Focus drops to the page | Refocus the anchor | kit/menu.js, valuePicker.js, fold.js |
| P3 | FAIL | Tags / Card basics </> | Selects `keywords` but not `tags`; misses `damageSchool` | Select every key | inspector/sectionCode.js, code/codeView.js |
| P3 | FAIL | Layout modal: Enter in Label width | Does not submit | Enter submits | kit/modal.js |
| P3 | FAIL | Tooltips | Label tip omits drag/right-click; disabled ⋮ tips start lower case; tag × shows the tag description; label tip pops up again after Undo | Fix wording; no re-show without pointer move | kit/fold.js, tooltip.js, inspector/tagsSection.js, sectionTools.js |
| P3 | FAIL | Section label right end | ⋮ overlaps the pin by 4px | Spacing | css |

### All controls tested

| Control | Action | Expected | Actual | Result | Screenshot |
|---|---|---|---|---|---|
| + ADD (E2, E3, E4) | hover label | shows on hover (mockup) | opacity 0 to 1 on hover or focus-within | PASS | 01-acid-splash |
| + ADD | tooltip | names what it adds | "Add a field to Card basics" etc., not cut, not over control | PASS | - |
| + ADD | Tab | reachable by keyboard | `span`, tabindex -1, skipped by Tab | FAIL | - |
| Undo / Apply | edit a field (E2 Rarity, E3 + Add, E4 + Add) | show after a change, always visible | show at once, stay visible without hover | PASS | 03-e2-dirty-label |
| Apply (E2) | click | keeps state, says Applied, hides | "✓ Applied" 1.5 s + fade, toast "Applied Card basics for Acid Splash: 1 changed.", tools hide | PASS | 03-e2-applied-flash |
| Apply (E4, new card E3) | click | same | same | PASS | 07-E4-applied, 21-newcard-E3-applied |
| Undo (E2) | click after Apply + 2nd edit | step back one change | Rare back to Uncommon, CP and face follow, "↶ Undone" flash, toast | PASS | 03-e2-undone-flash |
| Undo (E3) | Strike: + Add Block, then Undo | effect and card text back | effect gone, text shows "1 damage." but warning "Card text mentions {block}…", Card text stays dirty; Ctrl+Z restores cleanly | FAIL | 09-section-after-undo |
| ⋮ Back to applied (E3) | after + Add effect | drop changes since Apply | effect dropped but same stale `{block}` / `{draw}` / `{damage}` warning (Strike, Advance, Acid Splash) | FAIL | 08-strike-back-to-applied |
| ⋮ Back to applied | no confirm modal | destructive needs modal or undo | no modal, but Ctrl+Z restores it | PASS | - |
| ⋮ Undo / Apply / Back | click with nothing to do | dimmed, says why | dimmed (aria-disabled), toast "Undo: nothing to undo, …" | PASS | 03-e2-more-clean |
| ⋮ Save card to its file | click (card unsaved) | saves; feedback | POST sent (blocked), "Save failed…" toast | PASS | - |
| ⋮ Export / Import this section | look for entries | mockup ⋮ has ⤓ Export this section…, ⤒ Import into this section… | missing | FAIL | 03-e2-more-dirty |
| ⋮ Left / Right | click | pane docks there | moves to left / right zone | PASS | 06-E3-dock-Left, -Right |
| ⋮ Bottom drawer | click | pane in drawer | becomes an "Effects" drawer tab (drawer closed) | PASS | 06-E3-dock-Bottom_drawer |
| ⋮ Floating window | click | floats | float at 322,82 | PASS | 06-E3-dock-Floating_window |
| ⋮ Document tab in C | click | tab in C | tab in the well | PASS | 06-E3-dock-Document_tab_in_C |
| ⋮ Auto hide this pane | click | edge tab, toast | edge tab, toast "Effects hidden to the edge…" | PASS | 06-E3-dock-Auto_hide_this_pane |
| ⋮ Into Inspector | click when docked left | back in Inspector | back in Inspector, slot last (as mockup slot 99) | PASS | 28-into-inspector |
| ⋮ Reset all panels | click from a moved pane | default layout | E3 back in Properties | PASS | 28-after-reset |
| E label right-click | right-click | dock menu | DOCK EFFECTS menu | PASS | 15-E3-rightclick |
| </> (E2, E3, E5) | click | Code opens at the section's keys | Code tab, keys selected, toast "Opened … in Code at …", pressed look | PASS | 07-E2-code, 08-E3-code, 08-E5-code |
| </> (E4) | click | selects tags and keywords | selects only `"keywords": []`; the `tags` array (what the section shows) is not selected. E2 also misses `damageSchool` | FAIL | 08-E4-code |
| </> (new card) | click | same | opens, toast | PASS | 21-newcard-code |
| ✎ (E2-E5) | click, click again | opens parts menu, second click closes | yes | PASS | 05-E2-pencil |
| ✎ part tick (E2 Class, HP cost) | click | hide/show, feedback | row hides/shows, toast "Class hidden in Card basics." | PASS | 05-E2-after-parts |
| ✎ ▲ ▼ | click School ▼ | reorders | order Type, School, …; ▲ disabled on first | PASS | 05-E2-after-parts |
| ✎ persistence | reload, other card | kept | kept after reload and on Strike | PASS | - |
| ✎ Layout… (E2) | set 1 column, width 90, Save | applies, toast | grid 90px + 1 column, toast "Updated Card basics settings." | PASS | 05-E2-layout-modal, 05-E2-layout-1col |
| ✎ Reset to default | click | default parts | default parts, toast (layout kept, as its tip says) | PASS | - |
| ✎ E3 / E4 / E5 parts | hide Multiplier, Points, Target, Weights, mark | each hides; Reset brings back | yes | PASS | 23-parts-hidden |
| Pin (section) | click; then pin in flyout | auto hide; docks back | toast, edge tab; flyout pin "Dock it again" restores | PASS | 20-E4-pinned-off, 20-E4-flyout |
| Fold (label click) | click E3, Upgrades | folds, kept across cards | folds; kept when switching to Strike | PASS | 19-E3-folded |
| Fold / section order | reload (with and without `?layout=Default`) | kept ("fold state saved", mockup keeps it in localStorage) | lost: every fold, studio order and dock move resets | FAIL | 18-after-noparam-reload |
| Drag E3 label | onto ▲ guide of Card basics | moves above | Effects above Card basics | PASS | 16-E3-on-up-guide, 16-E3-after-up-guide |
| Drag E3 label | drop off any guide | floats (VS / mockup) | floats | PASS | 15-E3-above-E2-after |
| Drag studio label | Appearances onto Upgrades | drop line, reorders | blue drop line, reordered | PASS | 17-studio-during, 17-studio-after |
| Studio label right-click | right-click | tear-off menu | Open beside Properties / Open in C / Open floating | PASS | 15-studio-rightclick |
| Studio tear-off | Open beside / Open in C / Open floating | section opens in its own pane | pane opens EMPTY (only title); section gone from Properties | FAIL | 25-*, 17-override-floating |
| Studio section labels | look, hover | same label tools as card sections (duty: + ADD, Undo/Apply, </>, ✎, ⋮) | name only, no tools | FAIL | 01-acid-splash |
| Tab order | Tab from E2 label | label, tools, fields, next label | label, </>, ✎, ⋮, pin, fields, next label (in order) | PASS | - |
| Enter / Space on </>, ✎, ⋮, pin, Undo, Apply | keyboard | acts like click | folds the section, focus drops to body, button never fires (regression: older audit had Enter open ⋮) | FAIL | 14-E3-pin-enter, 14-E4-apply-enter |
| Enter on label | keyboard | folds, focus stays | folds, focus drops to body | FAIL | 11-E3-folded-by-enter |
| ⋮ menu | ArrowDown, Enter | move and pick | nothing moves; Enter folds the section | FAIL | - |
| ✎ parts menu | Tab | reach checkboxes, ▲▼ | Tab skips the menu (goes to pin) | FAIL | - |
| Escape on ⋮ / ✎ menu | keyboard | closes, focus on button | closes, focus stays on ⋮ | PASS | - |
| Layout modal | open, Escape | focus inside, Escape closes | focus on Save, Escape closes | PASS | 05-E2-layout-modal |
| Layout modal | Tab x6, Escape | focus trapped; returns to ✎ | Tab leaves to body and menubar; after Escape focus stays on menubar | FAIL | - |
| Layout modal | Enter in Label width | submits | nothing | FAIL | - |
| Card text body | Tab | reachable | not focusable (span), Tab goes E5 pin to Upgrades | FAIL | - |
| Label tooltips (E2-E5, all buttons, pin) | hover 0.7 s | correct, not cut, not over control | all correct, inside viewport, beside control | PASS | - |
| Undo / Apply tooltips | hover | correct | "Step Card basics back one change (1 kept)", "Keep Card basics as it is now" | PASS | 26-apply-tip |
| E label tooltip | hover | mockup: fold, drag, right-click, size | "Click to fold or unfold" only | FAIL | - |
| ⋮ disabled entries' tooltip | hover | sentence | "nothing to undo, Card basics has …" (lower case start) | FAIL | - |
| Tag chip × (E4) | hover | "Remove <tag>" | shows the chip's long description | FAIL | - |
| Tooltip after re-render | click Undo/Apply, studio tear-off | tip goes | label's "Click to fold or unfold" re-shows over the rows below | FAIL | 09-section-after-undo, 17-override-floating |
| ⋮ and pin | layout | no overlap | ⋮ 1239-1261 px overlaps pin 1257-1273 px (label scrollWidth 418 > 414) | FAIL | 22-E2-dirty-hover-1280 |
| Narrow pane (900 px window) | dirty E2 | words drop, </> ✎ step aside | yes, ↶ ✓ ⋮ kept | PASS | 22-E2-dirty-hover-900 |

### Not tested

- ⋮ "Auto hide" (whole zone) entry: only shown when the pane is in a zone; not exercised.
- Dock persistence for the `?layout=Default` URL: that parameter resets the layout by design, so persistence was also checked without it (row above).
- Touch devices: hover-only tools (+ ADD, </>, ✎, ⋮) have no touch fallback check; the harness drives a mouse.
- Item (equipment) section ⋮: out of scope for card sections.
- Out of scope, seen in passing: adding keyword `costGrowth` breaks Acid Splash's face text ("import: unknown card … keyword costGrowth"); rarity letter on the face lagged one edit behind; Inspector header text overlaps after "Open beside Properties" (25-Upgrades-Open_beside_Properties).

File paths without a prefix are under `tools/score-studio/studio/workspace/`; those starting
`studio/` or `studioText/` are under `tools/score-studio/`.
