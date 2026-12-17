# Playtest debugger: Breakpoints, Watch and Replays

Three Studio panes read the game's debug stream ([PLAYTEST-DEBUGGER.md](PLAYTEST-DEBUGGER.md)).
They are in Window and in the Playtesting layout. Messages are the `watch` block of `src/dev/studioDebugProtocol.json`.

## Messages (the `watch` block)

| Direction | Kind | Payload | Meaning |
| --- | --- | --- | --- |
| game to Studio | `fight` | `{ seed }` | A fight screen showed. The seed is the address's `shotSeed`, else the game's default. |
| game to Studio | `snapshot` | `{ seq, state }` | The fight's live state, after every command and once when the fight shows. |
| game to Studio | `replayDone` | `{ played }` | A replay's last command ran; the game stays paused. |
| Studio to game | `snapshot` | none | Ask for a snapshot now. |
| Studio to game | `replay` | `{ commands }` | Pause, then play these commands in order as released ones. |

- The snapshot is `{ turn, phase, result, sides, piles }`. `sides` lists the player and each enemy as `{ id, role, name, hp, maxHp, block, alive, resources, statuses, intent }`. `piles` maps draw, hand, discard and exhaust to card ids.
- Where each value sits on the combat is `watch.snapshot` in the protocol file, so the snapshot names no card, status or enemy.
- `src/engine/dispatchObserver.js` gained `ScreenReady(combat)`, the twin of `ScreenGone`. An observer installed after the screen showed is told at once.
- The bridge posts `ready` before it installs the observer, so Studio resets before the first `fight`.

## Breakpoints

- A rule is `{ id, kind, value, side?, enabled, hits }`. The kinds are `studio/playDebug/breakpointKinds.json`; their words are `workspaceWatch.breakpoints.kinds.<id>`.
- Event kinds match the game's events after a command: card played, trigger fires, tag involved, status applied or removed, any event type.
- State kinds match the snapshot and fire when the state becomes true: HP below N (player or any enemy), turn N reached. A rule that is already true when the fight shows waits for a fresh change.
- A hit adds to the count, writes a highlighted `breakpoint: <rule>` row to Output (level `breakpoint`), then Studio sends `hello` with the reason and `pause`. The game's Paused badge says why: `Paused: card played: <id>`.
- The badge goes back to `Paused` the next time the game runs.
- Replays never trip breakpoints.
- Rules are kept in the browser, per Studio (`ashenspire:scoreStudioBreakpoints:v1` plus the Studio's scope).
- The text boxes suggest what the game has shown so far (card ids from the piles and events, tags, statuses, event types, trigger sources).

## Watch

- Groups: the fight (turn, phase), the player, each enemy (HP with its maximum, block, resources, statuses with stacks, intent) and the four piles with counts and names.
- Every row has a path (`<fighter id>.hp`, `<id>.statuses.<name>`, `piles.hand.count`). The pin button on a row pins that path.
- A typed pin can be a path, a number, `+ - * /` and brackets: `player.hp + player.block`. A path with no value counts as 0 inside a sum. There is no `eval`; a typo is an error line.
- A value that differs from the snapshot before is lit. Pins are kept per Studio.

## Replays

- The recorder keeps the fight on screen: its seed, the address parameters (`setup` is the `fightSetup` value, `params` the rest) and each non-housekeeping command with a digest of the events it gave.
- Save replay stores `{ id, name, notes, created, seed, setup, params, commands, checks }`. Nothing in it names a card or an enemy.
- Play replay reloads the game with that seed and setup, waits for the `fight` message, sends the first N commands and leaves the game paused at step N. The step box chooses N.
- The player compares the digest of each replayed command with `checks`. Output says "matched" or names the first command that differs.
- Replays are listed in the Replays pane, exported and imported in File > Import / export (Playtest replays), and Copy as text puts a heading, the notes and the JSON on the clipboard for feedback.
- Known gaps: a card choice or reaction answer replays as its recorded command (untested); an intent cut by the bridge's depth cap (a large `settings` object) replays cut; the default fight deals the deployed deck, so a replay is exact only while the deployed content is the same.

## Proof of determinism

- `tests/studio-play-replay.test.mjs` plays a recorded seeded fight again through the bridge and compares the digest of every command.
- `tests/studio-debug-watch-bridge.test.mjs` does the same at the message level.
