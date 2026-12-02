# Card Design workflow audit

## Baseline

The audit followed Arcane Ward from the Cards gallery into Design, applied Runesilver, created a shared rule that overlays Runic ring on cards applying Ward, saved the rule, and opened Card trim designs. Native art stayed visible while selecting Runesilver. The card menu offered Reset, Rebalance and JSON actions. The trim catalog opened as a single JSON field.

| Before task | Observed interaction |
| --- | --- |
| Find the card and reach Design | Focus card search, enter the name, select the result, then choose Design. |
| Apply an existing trim in Design | Open the trim list and choose Runesilver. |
| Add and persist the shared overlay | Seven pointer clicks and two field entries. Ward had to be typed as the exact match value. The rule editor displayed artwork on the preview but gave no count of affected cards. |
| Reach trim definitions | Three navigation clicks from Design opened the JSON form. The baseline ended there, before creating a trim. |

The complete baseline ledger records 17 interactions, including one scripted name-field fill. Its total mixes pointer and form actions. The rule-task count above includes Add, opening and selecting the condition, focusing its value, opening and choosing the artwork, and Save. The two field entries were the rule name and condition value. The desktop capture measured 1230 × 769 CSS pixels at 1.3 device scale, approximately 1600 × 1000 image pixels. [Recorded actions](../qa/studio-design-workbench/before-actions.json)

[Card workspace](../qa/studio-design-workbench/01-before-workspace.jpg) · [Design](../qa/studio-design-workbench/02-before-design.jpg) · [Applied trim](../qa/studio-design-workbench/03-before-trim-applied.jpg) · [Card menu](../qa/studio-design-workbench/04-before-card-menu.jpg) · [Rule fields](../qa/studio-design-workbench/05-before-rule-form.jpg) · [Applied overlay](../qa/studio-design-workbench/06-before-rule-applied.jpg) · [Saved rule](../qa/studio-design-workbench/07-before-rule-saved.jpg) · [Trim JSON](../qa/studio-design-workbench/08-before-trim-json.jpg)

## Design findings

- Per-card choices and global assignments shared a Design context and wrote to different files. The selected card, edit scope and save action need to stay visible together.
- The asset grid searched individual cutouts. Composite presets were available in other controls. A catalog view can expose the complete layered image along with the editable parts.
- Free-text condition values made spelling a prerequisite to selecting a valid rule. Matching the card under review and counting the rest of the gallery make the scope visible before saving.
- Trim authoring required leaving Design and editing catalog JSON. Keeping creation, duplication, preview and assignment alongside the selected face lets a designer verify the result on the intended card.
- The existing native face, shared session, undo history and repository save routes already implement the editor workbench’s core contracts. The pane can reuse these and keep local card edits distinct from presentation rules. [Editor specification](../EDITOR-SPEC.md)

## Follow-up browser checks, 2026-12-02

These are observed checkpoints, not full acceptance. Chrome was used through CUA after
the in-app browser accumulated a viewport/input scale mismatch. Chrome measured
1463 × 780 CSS pixels, device scale 1.75. A separate audit tab preserved the user's
existing tabs. Typed filter entries and drag gestures are counted separately from clicks.

| Task and starting point | Observed steps | Result |
| --- | --- | --- |
| Configure scenario, from gallery | Play options; Configure scenario; enter name; Save scenario; Launch | Four clicks, one text entry. Real sandbox combat started. First version opened the wrong pane; fixed and retested. Project/export persistence was subsequently added and needs its own reload/export check. |
| Copy encounter, from gallery | Rules; filter section to Weald; choose Weald encounters; Copy; Revert | Four clicks, one search entry. Unique `loneSoldierCopy` appeared; Revert removed the draft copy. No gameplay source was saved in this test. |
| Rotate, from This card | Select visible effect; type 30 degrees; Tab; Undo | One selection click, one numeric edit, one Undo click. Native barrier rotated; Undo restored zero. A separate direct artwork drag also changed position and undid correctly. |
| Lock top slot, from This card | Lock layer 0; select Object; Up; Up again | Four clicks. Element cue remained locked at 0; Object moved to 1 and could not displace slot 0. Two Undo actions restored the original card. |
| Match authored description, selected card | Choose Properties through pane filter; choose Authored description through wording filter; Save this card; reload | Three selection/save clicks, two filter entries, one reload. Arcane Ward displays `Gain 1 Block. Gain 1 Ward.` and survives reload. |
| Drag Library artwork | Choose Art preset / Health; drag Library preview onto card; return to This card | Failed initial check: thumbnail showed stale Ward artwork and no layer was added. Revised thumbnail/payload implementation is awaiting another actual drag check. |

The first encounter layout squeezed fields to unusable widths. It was changed to
expandable, labeled rows and passed a subsequent readability check at the same pane width.
The component selectors were initially unthemed; shared dropdown styling was corrected.
Layer lock/select placement and preview centering were refined after screenshot review.

The first real card Save was refused because the development server still held the old
schema in memory. No source was written by that refusal. After restarting the verified
port-4898 server, the Save completed, its rebuild completed, and reload retained the mode.
The card-source diff adds only `faceWording.mode = authored` to `core.arcaneWard`.
`node tools/game-config.mjs check` and the Core card Studio parity test passed afterward.

That card Save also exported four Studio workspace files under `content/source/studio/`.
They are preserved separately, not included with the card-source checkpoint. A scoped
card Save correction is in progress so other workspace drafts do not save incidentally.
The preexisting/generated `buildordinal.json` remains excluded from task commits.

Outstanding acceptance includes final Library drag/drop, component create/save/reload,
shared-rule matching and overrides, portable scenarios, narrow layout, top toast failure
reasons, and the gameplay/visual trigger builder. Do not treat unit tests or the isolated
rebuild report as substitutes for these GUI flows. See the workbench and scoped handoffs.

## Subsequent verified workflows

The following supersedes the outstanding items only where explicitly verified below.
These checks used the same Chrome audit tab and 1463 × 780 CSS viewport.

| Workflow | Actual interactions and outcome |
| --- | --- |
| Library trim drop | One drag from the Runesilver thumbnail to the card applied the trim and reported success after the pointer-path repair. Undo restored the assignment. |
| Library artwork drop | From This card: filter/select Library, filter/select Art preset (Health selected), drag onto the card, filter/select This card. Three selection clicks, three filter entries, one drag. Health appeared as layer 0 and as three rendered parts. Earlier attempts stored the layer but showed stale UI after Undo; `c74679b835` repaired the stale selected-card closure. |
| Numeric and pointer rotation | Enter 35 degrees, then drag the on-card rotation handle. The resulting transform was 85.4239 degrees in both preview and gallery. One numeric edit and one drag. |
| Reserved layer slot | Lock Health at 0, drag Object from 3 to 1, then drag Object over 0. One click and two drags. Health remained locked at 0; Object remained at 1 after the blocked move. |
| Layer persistence and cleanup | Contextual card Save, browser reload. Health, its rotation, order and lock all survived. Properties > Reset to default layers > contextual Save removed the temporary art. Source and generated game diffs were empty afterward; authored face wording remained. |
| Scenario persistence | Configure QA Ward portable with Starseer, Save scenario, export, Launch. Real combat reported Starseer against Wandering Soldier with Arcane Ward injected. Reload retained the scenario name/class/seed. Explicit Save project cleared project dirty state. Export reported success, but the browser download event timed out and the file was not independently recovered: portable file roundtrip remains unverified. |
| Reference max | Rules > HUD bars showed HP, Mana and Stamina in a three-column grid, labels above fields, descriptive hover help and no repeated raw property key. |
| Trigger persistence | In Triggers, filter/select status Retreat, check Once per combat, add a Visual, filter/select ward, Save reaction. Five clicks and two filter entries from the open pane. Canonical Reload reset selection to New; selecting the saved reaction showed Once, Gain Block 1 and ward intact. Delete reaction rebuilt successfully and restored all canonical/generated sources with no remaining diff. Retaining selection and accurate deletion feedback were sent for correction. |

Evidence: `15-reference-grid.jpg`, `16-art-drop-rotation.jpg`,
`17-locked-layer-stack.jpg`, `18-trigger-gameplay-visual.jpg` under the audit capture
directory. The captures demonstrate intermediate desktop workflows, not complete
responsive acceptance. The test reaction was temporary and was removed through Studio.

The primary contextual Save initially stayed disabled after a card edit even when the
card's local Save enabled. The correction in `56e7f54d65` refreshes it through the existing
dirty-status path; a fresh browser check remains necessary. The project fallback readiness
and final Project saved feedback were also corrected following the scenario check.
