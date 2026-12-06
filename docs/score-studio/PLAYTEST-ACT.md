# Playtest: acting on the fight

Studio can do things to the running fight: set an enemy's HP, add or remove a status, force its next card, kill it, change a card in hand, add a card or a status by dragging, and run the sandbox toolbar.
Every one is a debug action: one message, one command, one Output row. The messages are the `act` block of `src/dev/studioDebugProtocol.json`.
Live edits of records are in [PLAYTEST-LIVE-EDITS.md](PLAYTEST-LIVE-EDITS.md); the bridge is in [PLAYTEST-DEBUGGER.md](PLAYTEST-DEBUGGER.md).

## One generic debug action

- Studio sends `debugActionRun { requestId, action, args }`. The game replies `debugActionResult { requestId, action, args, ok, message, revert }`.
- The game turns the action into the intent `{ type: "debugAction", action, args }` and releases it the way Step releases a held command, so it is gated, observed, recorded and replayed like any command.
- What each action does is `src/engine/debugActions.json`: `args`, `derive` (values worked out from the fight) and `steps`.
- A step is an `effect` (an existing opcode such as `loseHp`, `heal`, `applyStatus`, `removeStatus`, `addCard`, `draw`, `gainEnergy`, queued and drained by the engine), a `zoneMove` (the card-zone move the card opcodes use), a `call` (a named engine function: `forceMove`, `upgradeInstance`) or an `intent` (a plain command, as Skip turn runs `endTurn`).
- `src/engine/debugActions.js` runs them; `combat.js` handles the `debugAction` intent. A step is never a direct write to the fight's state, except a card's upgraded flag, which the engine's own upgrade opcode also sets.
- `capture` names what the fight holds that the action will change (a fighter field, the stacks of a status, the upgrade fields of a card). `revert` is a restore action that sets exactly those back (`setHp`, `restoreStatus`, `restoreCard`), never a fixed inverse. The game captures before the action runs and sends the revert with the result.
- Arguments are checked before an action runs: numbers are whole and inside the `min` and `max` of the action's `args`, and fighters, cards, statuses and piles must exist. A refusal comes back as `ok: false` with its reason and changes nothing.
- Upgrade calls the game's own upgrade service: with card ranks on (Core) it adds the next step, otherwise it switches on the single authored upgrade and refuses a card already upgraded.

## Menus and tables (`studio/playDebug/playActions.json`)

- A right-click on an enemy or a card in the game opens Studio's menu even while the game plays (`act.rightClickKinds`). Other objects still open it only while inspecting.
- Enemy: Set HP, Add status, Remove status, Force next card, Swap deck (grey: the game has no built deck mode yet), Kill.
- Card in hand: Open in Inspector (the Edit), Upgrade, Duplicate to hand, Discard, Exhaust, Move to top of draw.
- The same menu opens from a fighter's group in the Watch pane.
- An entry is grey, with its reason on hover, when there is nothing to pick (no status held) or no game is connected.
- A form asks only what the action needs; a number must be a whole number.

## Sandbox toolbar

- A collapsible bar over the game (kept per browser): Draw N, Refill (energy, mana, stamina), Heal player, Skip turn, Win fight, Lose fight. Win and Lose ask first.
- Controls are live only while a game is connected.

## Drops

- Dragging a card row from the Solution Explorer shows drop areas over the game: the hand, the draw pile, the discard pile. Dropping runs `addCard` there.
- Dragging a status from an effect's status picker onto a combatant runs `addStatus` on it.
- The game reports where its zones are (`dropTargetsAsk` and `dropTargets`, rects from `drops` in `studioDebugTargets.json`); Studio draws the areas, scaled to the game.
- A source marks itself with `data-play-drag` (a JSON `{ kind, id }`); a gallery tile is read from its own attributes. Which zone does what is `drop.kinds`.

## Output, live changes and replays

- Each action is an Output row `debug: <action> <args>`, followed by the engine's own event rows, which name the command as their cause.
- An action that has a revert counts as a live change in the Playtest bar and is taken back, newest first, by Revert all. Keep forgets them.
- Kill, Force next card, Discard, Exhaust, Move to top, Duplicate, add card, the sandbox actions and Skip turn have no revert: they are one way and are not counted.
- A debug action is a command, so a replay records it and plays it again; `tests/studio-play-replay.test.mjs` replays a fight with debug actions and compares every command's event digest.

## Things to know

- A card patched by a live edit stays patched in later fights of the same Playtest session until the game reloads. The bar's tooltip says so.
- Action ids and move ids are looked up by own keys, so a name like `constructor` is refused.
