---
name: studio-edit
description: "Make every game content or value change through Score Studio, not by hand-editing JSON: cards, upgrades, stance and combat rules, balance numbers, items, wording, decks. Use for any change to what the game plays or shows. If Studio cannot make the edit, use studio-extend first, then come back here."
---

# studio-edit: change the game through Score Studio

Owner rule (2026-11-29): every change goes through Score Studio. The number Studio shows is
the number the game plays (1:1, no hidden multipliers). Hand-editing a JSON file that Studio
can edit is not allowed; a script edit is allowed only for bulk work Studio cannot do, and
only after studio-extend has been tried.

## 1. Start Studio on the branch you are changing

- Work in the branch's own worktree, never in another session's checkout.
- Add a `.claude/launch.json` entry (or reuse one) that runs
  `node tools/score-studio/launch.mjs --no-open --port <free port>` from that worktree.
  The launcher always passes `--editor-write`, so saves reach the repo files.
- Open it with the built-in browser (`preview_start` by name), viewport 1600x1000.

## 2. Find where the value lives

| Change | Studio place |
| --- | --- |
| Card name, cost, type, effects, tags, upgrade values | Cards tab: search, select the card, edit its rows |
| Card scoring weights, rank bands, tag weights | Cards tab, editor pane, Weights view |
| Card and item art layers | Cards tab, editor pane, Design view |
| Weapons, armour, relics | Items tab |
| Statuses and any other JSON config (stances, combat rules, shops, decks, pools, wording) | Game content tab: pick the section, edit the entry |
| Effect timing preview (read-only) | Effects tab |

- Search by name, tag (`trait:reaction`) or effect. The field shows the played number.
- If the value has no control anywhere, stop and run **studio-extend**.

## 3. Edit and save

- Change the value in its row. Check the live preview (card face, CP, rank) shows what you expect.
- Save with File > Save (Ctrl+S); it saves the Cards tab, or the Game content tab while that tab
  is shown. Card saves write `games/ashenspire/packs/core/cards.json` and rebuild the game.
- Wait for the "Saved" state. A refused save names the problem: fix it in Studio, not in the file.

## 4. Prove it

- `git diff` shows only the intended values changed (untouched entries byte-identical).
- Regenerated files are current: `node tools/game-config.mjs check` and `npm run combat-power:check`.
- `node --test tests/card-studio-parity.test.mjs` passes (game value equals the JSON value).
- Screenshot the edited control before and after Save; attach both to the report or PR.
- Do not pin the new number in a test: card-value tests stay parity-only.

## 5. Commit

- One commit per logical change, message naming what changed in the player's words.
- Push the branch right away. Follow CONTRIBUTING.md for the PR, receipt and review.

## Traps

- A Studio Save also rewrites generated files (lock, profiles, combat power). Commit them with
  the content change; never commit built HTML or `buildordinal.json`.
- A Studio server started from the wrong worktree writes into the wrong branch. Check the
  launch path before editing.
- Stop the preview server when done so it does not hold files.
