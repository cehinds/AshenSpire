# Playtest live edits

Edits made in Studio while a fight runs in Playtest reach that fight at its next safe point, through the debug bridge, with no reload.
The messages are the `patch` block of `src/dev/studioDebugProtocol.json`. The rest of the bridge is in [PLAYTEST-DEBUGGER.md](PLAYTEST-DEBUGGER.md).

## When an edit can apply (`studio/playDebug/liveTiming.json`)

Each record kind and field says when it can apply. A rule is `{ kind, field, timing }`; `field` is a path where `*` stands for any run of characters, and the first match wins.

| Timing | Meaning | Today |
| --- | --- | --- |
| `now` | Set on the live fight at once. | A fighter's HP, block and resources, edited in Watch. |
| `nextUse` | Applies to cards drawn or played from now on. | A card's effects, costs, text, name, tags and the like. |
| `restart` | Only a new fight reads it; the bar offers Restart fight with changes. | The default for any field no rule names, card id and class, and Game rules files. |

- A kind the game cannot patch yet (decks, say) is `restart` whatever its rule says. `applyKinds` lists the kinds it can: `card`.
- Studio's own keys (those starting with `_`) are not part of a record.
- Which Inspector fields light for a changed path is `fieldMarks`; an `effects.<n>` path lights effect row `n`.

## What a change is

- When a fight shows, Studio takes a baseline of every card and every Game rules draft.
- Each content change (Inspector, Code view, Weights, Game rules, Undo) is compared with the baseline, path by path.
- A changed card that can apply is sent as `{ kind: "record", record: "card", id, value }`; a card that goes back to its baseline is sent as the original, so the game follows.
- A value set in Watch is sent as `{ kind: "live", path: "<fighter>.<field>", value }`. Watch rows for HP, block and resources take a click to edit.
- The game replies `patchResult { requestId, applied, failed: [{ id, reason }] }`; a refusal is a warning line in Output.

## In the game

- A change waits until the screen has no command or animation running (`safePoint`), and applies at once while paused.
- A card is replaced in the fight's registries (`ReplaceRegistryRecord` drops the resolved cards derived from the old one) and, in a fight under a game profile, in the profile's content too.
- The game builds its own definition from what Studio authored (`buildCards` in `src/main.js`), through the same profile and settings steps as a normal start.
- The screen then draws again with its quotes dropped, and a snapshot goes to Watch.
- With nothing edited nothing changes: `tests/studio-debug-patch.test.mjs` plays a seeded fight with and without the patcher, and with a card patched to its authored self, and the outcomes are byte-identical.

## In Studio

- The Inspector marks a changed field and effect row in orange.
- The Playtest pane has a bar: `N live changes · Keep · Revert all`, and `M need a restart · Restart fight with changes` when some cannot apply.
- Keep writes through Studio's normal save (File > Save, and the Game rules export), then the records are the new baseline. It takes as long as a save and the bar says Saving.
- Revert all puts each card back inside Studio's own edit, so Undo takes the revert back, drops Game rules drafts and sets every live value back; the game follows through the same messages.
- Reloading or restarting the game with changes open (Reload, Start in a fight, Deploy's reload) asks Keep, Revert or Cancel in a modal.
- Restart fight with changes writes the Game rules drafts and plays a new fight; the open card changes are sent to it again.

## Known gaps

- Only cards are patched. Items, enemies, statuses, relics and decks become live by adding a builder and a `patch.records` row.
- A card change that needs a restart (its id or class) is counted but a new fight reads deployed content, so it needs Deploy.
- Revert all restores values and records, not what already happened: a card played with the edit stays played.
- Game rules files are reverted by restoring their drafts; the open Game rules editor is not redrawn.
