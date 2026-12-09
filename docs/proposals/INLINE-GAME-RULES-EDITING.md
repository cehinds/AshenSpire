# Edit game rules where they are used

Owner request (2026-12-09): change Game rules (wording, triggers) from Properties and the other
menus that use them, instead of hunting for them in Game rules.

## Done in this branch

- The Game rules search box searches **text**, not just keys: "lose" finds the Wording rows that
  say "Lose {x} HP".
- An **Everywhere** group searches every Game rules section at once; picking a row opens that
  section at that entry.

## Suggestions, in order of value

1. **Hover a word, edit its rule.** In Properties → Card text, keywords and tokens (Block,
   Damage, Bleed, `{block}`) become links. Hover shows the Wording row and keyword rule; click
   opens a small popover editor for that row (Short / Full / Tooltip), saved through the same
   Wording store.
   - Why: the card text is where the wording shows up wrong, so that is where it gets fixed.
2. **"Edit rule" on every rules-driven dropdown.** Target, SP/MP cost, effect kind, tag,
   trigger event: a ⋯ item "Edit this rule" opens the Game rules entry that defines that option
   (in a side pane, not replacing Properties). The field menu already jumps to a section
   (`fieldMenuNavigation.js` `OpenGameRules`); extend it to pass the entry key.
3. **Searchable everywhere.** Every rules-driven dropdown in Properties and Triggers becomes the
   same type-to-filter picker (the Triggers editor already uses `ValuePicker`); one component,
   so search works the same in every menu.
4. **Triggers: save as template, edit template in place.** From a card's trigger, "Save as
   template" writes it to the trigger templates rule; templates in the Templates menu get an
   edit pencil that opens the template inline. Changing a template shows "used by N cards".
5. **Where-used on every rule.** In Game rules, each Wording row and trigger template lists the
   cards that use it, each a link back to the card's Properties (Wording rows have no where-used
   today: `wordingSection.js` hides the panel).
6. **Promote a custom card text to wording.** When Card text is Custom (as on Blight Bolt I,
   "Lose 2 HP"), offer "Make this a rule": it creates or reuses a Wording row and a matching
   effect, so the text and the number stop drifting apart.

## Open choice

- Popover editing (1) vs. side pane (2) for quick edits: recommend popover for wording, side pane
  for anything with more than three fields.
