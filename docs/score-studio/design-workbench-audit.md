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
