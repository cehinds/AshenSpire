# Playtest: boss tools

Three tools for fights against bosses that have phases (`phases` on the enemy: a threshold, effects and the moves it unlocks).
The messages are the `boss` block of `src/dev/studioDebugProtocol.json` and the `def` patch kind in its `patch` block.

## Phases in Watch

- The watch snapshot gives each enemy its `phases`: `{ on, pct, unlockMoves, fired }`, read from its definition and the fight's trigger state (`watch.snapshot.phases`).
- Watch lists three rows for each phase: the scrubber row, the threshold (`Phase 1 below 50% HP`) and the cards it unlocks.

## The scrubber

- A phase that has fired shows `fired at command N` and a Jump to start button.
- Jump rebuilds the fight just after that phase began, with the same checkpoint rewind Step back uses (in the page, no reload), and writes one `debug: jump to the start of phase N` row.
- Studio finds N from the snapshots: the command count when a phase was first seen fired. A phase the fight has gone back past is forgotten.
- The button is off, with the reason in its tip, when the phase has not started, the fight is already at its start, or a rewind could not run (Keep wrote edits after it, the fight is being rebuilt).
- Jumping forward to a phase the fight has not reached is not possible; play to it.

## Live phase edits

- Click a threshold or a card list in Watch to change it for the rest of the fight. A card list is comma separated.
- A `def` patch changes one field of a definition in the fight's registry (`patch.defs`: which paths, and how a value is checked: a threshold is a whole number from 1 to 100, the moves must be moves of that enemy). The engine reads `phases` from the definition each time, so the change counts at once.
- It is a live change like the others: orange in Watch, counted in the bar, put back by Revert all. Keep writes the changed fields into the boss's own file (`playBoss.json` `enemyFile`) through the Game rules editor's store and saves it.
- Edits are in the journal, so Step back and the scrubber put them back at their place when the fight is rebuilt (`DefPatchAt`).
- A changed definition stays changed in later fights of the same Playtest session until the game reloads.

## Save as Fight setup

- A button in the sandbox bar. The game describes the fight (`fightDescribe` and `fightDescription`): class, deck lines, hand, pools, statuses, enemies with their current HP and statuses, combat and reaction versions.
- Studio adds the seed (fixed) and the scene, time and weather from the fight's address, and builds the record (`bossSetup.js`).
- The record goes into `games/ashenspire/studio/fightSetups.json` through the Game rules editor's draft, so it is in Game rules, Fight setups and in the Playtest chooser, and Save writes it.
- A setup is a fresh start with these cards, enemies and states, not a snapshot; Restart from here ([PLAYTEST-REWIND.md](PLAYTEST-REWIND.md)) keeps the exact fight.
- It names the cards and enemies as the fight holds them; a setup with an id the game does not know is refused with the reason.

## Also fixed

- A Fight setup played from Game rules now carries the debug flag, so the debugger connects to it.
- The bridge's `limits.maxDepth` is 8, so a snapshot's phases are not cut.
