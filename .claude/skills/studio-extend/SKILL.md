---
name: studio-extend
description: "Add the Score Studio control, section or tool that a change needs when Studio cannot make it yet, then make the change with studio-edit. Use whenever a value, rule or workflow has no Studio control, or a Studio save/check is missing."
---

# studio-extend: give Studio the control, then use it

Owner rule (2026-11-29): if Score Studio cannot make a change, extend Studio first and make the change through it.
Never fall back to hand-editing the JSON.

## 1. Pick the smallest way in

Prefer config over code, in this order:

1. **Game content tab, config only.**
   - Add a section or field in `tools/score-studio/contentEditor/contentEditor.json` (words and classes in `contentEditorUi.json`).
   - Field types, option sources and section options are listed in `tools/score-studio/contentEditor/README.md`.
   - Adding a section or field needs no code.
2. **A new field type or form-kit part** in `tools/score-studio/contentEditor/formKit/` when no existing type fits, then use it from config.
3. **A tab-level control** (Cards, Weights, Items, Effects, Art) in its module under `tools/score-studio/`.
   - Use this only when the value belongs to that tab's model (for example card upgrade rows in `cardEditorDock.js`).
4. **A server endpoint** in `tools/serve.mjs` only when Save must write a new file.
   - Keep the `--editor-write` gate, the build lock and the rollback the card save uses (`tools/score-studio-pack-cards.mjs`).

## 2. Build it the owner's way

- Dense one-line rows; details on hover; values right-aligned; no scroll bars or extra buttons.
- Every word, class name, size and option list lives in JSON config, not in code.
- The control shows the number the game plays (1:1).
- Read and write the same JSON the game reads.
- Follow CODE-STYLE.md: Allman braces, one declaration per line, lists over 2 items vertical, no magic values.
- Keep functions about 40 lines and lines at most 100 characters.

## 3. Test it

- Add a node test that the new section or control loads the file, edits a value and saves only that value (untouched entries byte-identical).
- The test uses a temp copy, never the real file, and reads its cases from a JSON fixture.
- Open Studio in the built-in browser and use the control once: edit, Save, confirm the diff and the game value.
- Screenshot before and after Save.
- `node tests/run-node.mjs --no-selftests --no-discovered` passes.

## 4. Then make the change

- Commit and push the Studio extension on its own.
- Run **studio-edit** to make the actual content change through the new control.
- The PR shows both: the control (with screenshots) and the content change it made.
