# Score Studio Inspector audit, 2026-12-04

Branch `refactor/StudioMockupBase`. First pass at `84d1c3b2c0`, full retest at `b795faf8c4`
(section tools landed), failure recheck at `aaf8fc1a3a`. Rows describe the latest result.

Method: headless Chrome (Playwright), 1600x1000, plus a header check at 1280x800 and 390x844.
Every non-GET request was blocked, so no repo file was written; Apply-to-file and starter-copy
saves are verified only up to the request. Tested on Acid Splash, Strike, Advance, Ashen Vigil
(armour), Arbalest (weapon), Ascetic's Cord (relic). Nothing was downloaded or promoted.
Screenshots are local only, in `qa-sandbox-out/inspector-audit/`.

Results: PASS, FAIL, NO-FEEDBACK (does nothing and says nothing).

## Failures first

| # | Control | What happens | Result |
|---|---------|--------------|--------|
| 1 | Card ⋮ > Reset to default (edited card) | Modal shows raw keys `workspaceInspector.menu.confirmReset.heading` / `.note` / `.confirm`; the `confirmReset` block is missing from `studioText/workspaceInspector.json` | FAIL |
| 2 | Item ⋮ > Delete | Two confirm modals in a row; for a built-in item both are shown before the toast says it cannot be deleted | FAIL |
| 3 | Studio section right-click > Open beside Properties / Open in C / Open floating | The new pane is empty; no Upgrades rows anywhere in it (checked with Upgrades) | FAIL |
| 4 | Design view | Tool column squeezed to about 26px; Combat Cards and Equipment & Relics tabs sit under other panes and cannot be clicked | FAIL |
| 5 | Card ⋮ > Edit card art | Nothing happens (it drives the old pane's view, not the Inspector's) | NO-FEEDBACK |
| 6 | Card text > type custom words > Apply | Toast says "Card text is as typed", the words are stored, but the section line and card face keep showing the generated text | FAIL |
| 7 | Starter: <class> copies (Appearances) | Writes the file at once, no confirm modal, no Undo. When the save fails, a second toast still says "Starter: Shared: 1 copies." | FAIL |
| 8 | Tag weight picker: type `2`, Enter | Picks -2 (first match), same for 1 and 3 | FAIL |
| 9 | Item section ⋮ > Undo, nothing to undo | Nothing, no toast (card sections now toast) | NO-FEEDBACK |
| 10 | Item section ⋮ menus | Headed CARD BASICS / EFFECTS / TAGS / CARD TEXT under ITEM BASICS / TRAITS / SCORE OVERRIDE / SCORE BREAKDOWN | FAIL |
| 11 | Add to Loadout dialog > Escape | Dialog stays open | FAIL |
| 12 | Header CP chip (card and item) | Click folds the whole Inspector, no hint; it looks like a value | FAIL |
| 13 | Header CP at 0 (Strike) | CP is hidden; gallery tile says CP 0 | FAIL |
| 14 | Play view > Desktop / Mobile | Button highlights, game frame stays 304x154 | FAIL |
| 15 | Keyboard: any ⋮ or view menu | Opens with Enter, but arrows and Enter do not move or pick; Tab leaves the menu open behind | FAIL |
| 16 | Keyboard: + ADD, weight chips, effect rows, tag weights, card text, Auto/Custom mark | Not focusable (tabindex -1), so effect details cannot be opened without a mouse | FAIL |
| 17 | Keyboard: confirm modal | Tab walks out of the modal into the page behind | FAIL |
| 18 | Keyboard: after Escape or a pick in a dropdown | Focus drops to the page, not back to the control | FAIL |
| 19 | Drag a section onto another section's header | Dragging Effects onto Card basics moves Effects to the bottom | FAIL |
| 20 | Art layers: Background "Shown", "Reset to default layers" when disabled | Tooltip only, click says nothing | NO-FEEDBACK |
| 21 | Card ⋮ > Add to deck > a built-in deck | Adds to a copy, then switches the Inspector to Deck lists without being asked | FAIL |

## Effect detail fields (owner's question)

| Field | Editable? | Look |
|-------|-----------|------|
| Status | Yes, dropdown | Plain text, no caret or border (the mockup is the same) |
| Stacks / Amount | Yes, dropdown, typed numbers accepted | Plain text |
| Target | Yes, dropdown | Plain text |
| Effect (non-status, e.g. Damage) | No; toast "not available" | Dimmed |
| Multiplier | No; toast "not available" | Dimmed |
| Points | No; toast "not available" | Dimmed |
| Duration, Trigger, Condition | Missing; the mockup has all three, and edits Multiplier and Points | FAIL |

The "not available" toast uses the whole tooltip sentence as the control's name, so it reads badly.

## Header

| Control | Action | Expected | Actual | Result |
|---------|--------|----------|--------|--------|
| Name box | type + Enter / Tab | rename | Renamed, gallery follows, toast | PASS |
| Name box | Escape / empty + Enter | keep old name | Kept | PASS |
| Name box | Ctrl+Z after rename | undo | Old name back | PASS |
| Class, Type | open, pick, toast Undo, Escape | edit and revert | Works; face and CP follow | PASS |
| CP chip | click | nothing or explanation | Folds the Inspector | FAIL |
| CP chip, CP 0 | look | "CP 0" | Hidden | FAIL |
| Lock | click / Enter | pin card | Pins, other clicks ignored, unlock follows again, toasts | PASS |
| Lock | select equipment while locked | item or card | Shows the item; a card click then returns to the locked card | PASS |
| Narrow (390) | ⋮ | Class, Type move into menu | They do | PASS |
| Name at 1280-1600 | look | whole name | Truncated ("Acid Spl...") | PASS (cosmetic) |
| Item name | Enter / Escape / Ctrl+Z | rename, keep, undo | Works | PASS |
| Item kind, type | look | in header | Hidden at the default dock width; type is in ⋮ | PASS (cosmetic) |
| Item ⋮ > type | pick, Undo | edit | Works | PASS |

## View menu

| Control | Actual | Result |
|---------|--------|--------|
| Open, Escape, pick by mouse | Works, current view ticked | PASS |
| Pick by keyboard | Arrows do nothing | FAIL |
| Properties | Card or item sections return | PASS |
| Design | Preview draws; editor column crushed (see #4) | FAIL |
| Design > Save Layers to Repo / Download JSON (clicked from script) | Save request and toast; file offered | PASS |
| Design > + Add Layer (clicked from script) | Nothing visible in the crushed column | NO-FEEDBACK |
| Weights > Save, Open saved, Export, Weights menu, Accept new ranks | Toast, menu or modal | PASS |
| Weights > Apply, Discard with nothing staged | Disabled with a tip | PASS |
| Card icons > Save template, Save as, Load, Delete | Toast, modal or tip; preview is wider than the pane | PASS |
| Game rules > Save, Revert, Check, Changes, Load JSON, Select all | Each answers; buttons and labels are clipped | PASS (layout cramped) |
| Play > Reload build, Open in tab | Frame loads; tab opens | PASS |
| Play > Desktop, Mobile | No size change | FAIL |
| Deck lists > Manage, + New deck, row ⋮, row click | Modal, menu or selection | PASS |

## Card ⋮ menu

| Item | Actual | Result |
|------|--------|--------|
| Auto-name | Toggles, renames, toast, Undo works | PASS |
| Duplicate | New card, toast; the copy gets a generated name ("Brittle Blight Rite I") | PASS (check naming) |
| Save as template | Modal; Escape closes | PASS |
| Delete, built-in card | Toast "Only cards you added can be deleted" | PASS |
| Delete, added card | One modal; Escape cancels; confirm deletes | PASS |
| Reset to default, no edits | Toast | PASS |
| Reset to default, edited | Works, but modal shows raw keys | FAIL |
| Add to deck, custom deck / Remove from deck | Menu of decks, toast, count changes | PASS |
| Add to deck, built-in | Copies, adds, jumps to Deck lists | FAIL |
| Rebalance | Modal; Escape closes | PASS |
| Edit card art | Nothing | NO-FEEDBACK |
| View or edit JSON | Modal; Escape closes | PASS |
| Export card JSON | Offers `core.acidSplash.json` (blocked by the audit); no toast | PASS |

## Section labels (Card basics, Effects, Tags, Card text)

| Control | Actual | Result |
|---------|--------|--------|
| Click label | Folds and unfolds | PASS |
| ↶ Undo (after an edit) | Steps back, toast, shows "Undone" | PASS |
| ✓ Apply (after an edit) | Marks the section applied, toast; writes no file | PASS |
| Undo / Apply tools after reload | Edit is kept, but tools and section history are gone | PASS (check intent) |
| ⋮ Undo, Apply, Back to applied with nothing to do | Dimmed, toast explains | PASS |
| ⋮ Back to applied (after an edit) | Drops the changes, no confirm modal | PASS (check: destructive) |
| ⋮ Save card to its file | Sends the save; failure toast shown | PASS (write blocked) |
| `</>` | Opens the card in Code with the section's keys selected | PASS |
| ✎ | Parts menu: hide/show, ▲▼ order, Reset to default; persists | PASS |
| ✎ > Layout (Card basics) | Modal, columns persist over reload | PASS |
| Pin | Hides the pane to the edge with a toast | PASS |
| ⋮ Left, Right, Bottom drawer, Floating, Document tab, Auto hide | Pane moves | PASS |
| ⋮ Reset all panels | Restores; silent when already default | PASS |
| Drag to reorder | Lands at the bottom, not where dropped (#19); layout is not kept over reload | FAIL |

## Card basics

| Control | Actual | Result |
|---------|--------|--------|
| Class, School, Type, Rarity, Target, SP, MP dropdowns | Edit, face and CP follow, toast Undo, Escape closes, persists | PASS |
| SP/MP typed number | 14 accepted | PASS |
| Weight chips | Popover; Apply updates chip and CP; Ctrl+Z reverts | PASS |
| Weight popover, Enter | Nothing visible until Apply is clicked | NO-FEEDBACK |
| × remove field | Removed with a toast | PASS |
| + ADD | Offers hidden fields; adds with a toast | PASS |
| Field label | Tooltip only, as expected | PASS |

## Effects

| Control | Actual | Result |
|---------|--------|--------|
| Name, count, target dropdowns (row and details) | Edit, face and CP follow, toast Undo | PASS |
| Name of a non-status effect, ×multiplier, points | Dimmed, "not available" toast | PASS |
| Click row / click again | Expands and collapses; mouse only | PASS |
| × remove effect | Removes with Undo toast | PASS |
| + ADD, search, Enter | Adds; "Nothing matches." for no hit | PASS |

## Tags

| Control | Actual | Result |
|---------|--------|--------|
| + ADD, search, arrows, Enter, Escape, folding headings | Works; persists | PASS |
| × remove chip | Removes with Undo toast | PASS |
| Weight number, pick from list | Stages the weight, toast; no Undo, Ctrl+Z does not revert | PASS (check undo) |
| Weight number, type + Enter | `2` picks -2 | FAIL |
| × button tooltip | Has an aria-label, no tooltip | PASS (cosmetic) |

## Card text

| Control | Actual | Result |
|---------|--------|--------|
| Words > modal, Escape, Cancel | Closes without change | PASS |
| Words > Apply | Stored; display and face unchanged | FAIL |
| Stale `{token}` | Amber warning | PASS |
| Auto / Custom mark | Toggles both ways, toast (fixed at `aaf8fc1a3a`) | PASS |

## Upgrades, Appearances, Art layers, Override, Score parts

| Control | Actual | Result |
|---------|--------|--------|
| Upgrade effect counts, targets, SP, MP cost | Edit, toast, Undo | PASS |
| Custom decks, Card pools, Score parts rows | Read-only text | PASS |
| Starter copies | See #7 | FAIL |
| Art thumbnail (asset picker), Shown/Hidden | Edit with toast; Escape closes | PASS |
| Art grip drag and Alt+Up/Down | Reorders, focus stays on grip | PASS |
| Reset to default layers (enabled) | Resets with a toast; no modal | PASS (check: confirm) |
| Disabled Background toggle / Reset | Tooltip only | NO-FEEDBACK |
| Override On/Off, Rank, CP | Edits, header and tile follow, persists; toast reads "Override Override: On." | PASS (copy) |
| Section label fold | Works | PASS |
| Right-click > Open beside / in C / floating | Empty pane | FAIL |

## Equipment item

| Control | Actual | Result |
|---------|--------|--------|
| Rarity, Armour group, poise, Weapon type, Poise damage, Range | Edit, CP follows, Undo | PASS |
| ✦ Use convention name | Renames with a toast; Ctrl+Z reverts | PASS |
| Base trait chip | Tooltip says it cannot be removed | PASS |
| Trait name, points | "not available" toast | PASS |
| Trait amount, × remove | Edit and remove, Undo | PASS |
| Trait + ADD | Adds, persists; can add a second "Card Block" row | PASS (check duplicates) |
| Score override On, Rank, CP | Edit, header follows | PASS |
| Score breakdown rows | Read-only | PASS |
| Section fold | Works | PASS |
| Section ⋮ Undo with nothing to undo | Silent | NO-FEEDBACK |
| ⋮ Duplicate | Copy added, toast; Inspector stays on the original | PASS |
| ⋮ Add to Loadout | Dialog; Escape ignored | FAIL |
| ⋮ Copy JSON | Clipboard and toast | PASS |
| ⋮ Export JSON | File offered (blocked), no toast | PASS |
| ⋮ Delete | Double confirm (#2) | FAIL |

Items have no lock, `</>`, ✎ or Apply controls.

## Seen outside the scope

- Console shows many 404s on load; gallery cards show a broken-image icon.
- The Equipment gallery filter is not kept over reload.
