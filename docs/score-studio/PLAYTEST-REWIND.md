# Playtest: Step back and Restart from here

Both rebuild the fight by deterministic replay: the game is loaded again at the fight's seed and setup, the recorded commands run in order, and the game stays paused at the point asked for.
The recording is the same one Replays uses ([PLAYTEST-WATCH.md](PLAYTEST-WATCH.md)); debug actions ([PLAYTEST-ACT.md](PLAYTEST-ACT.md)) are commands in it, so they come back too.

## Step back

- The button sits beside Step in the Playtest toolbar. It undoes the last command, a debug action included.
- It replays every recorded command but the last. The game is paused afterwards, so the same pause gate holds.
- It is off, with the reason in its tip, when no game is connected, no command has run, the fight is being rebuilt, the fight is longer than `limits.maxCommands`, or it has been pressed `limits.maxStepsBack` times in a row. Playing a command starts the count again.
- Output gets one row, `debug: step back`; the replayed commands are not written again (identical rows fold into one with a count).
- Limits and words are `studio/playDebug/playRewind.json` and `workspaceHosted.rewind` in studioText.

## Live edits stay coherent

- Every live edit (a card changed in Studio, a value set in Watch) is journaled with the number of commands that had run when it was made.
- A replay carries those edits as steps between its commands (`{ patch }` in the replay message, played at their place by `ReplaySteps`).
- Stepping back to a point drops the edits made after it, puts the cards back in Studio as they were there (inside Studio's own edit, so Undo works), and replays the edits made before it in order.
- Debug actions made after the point are simply not replayed, and the live-change bar forgets them.
- A card Studio fills in when it opens it (its kind tag) is not an edit: both sides are normalized before they are compared.

## Restart from here

- A button in the sandbox bar. It saves the fight as it stands as a replay (commands, digests and live edits) named `From here (N commands)`, and rebuilds the fight from its start to that point.
- Play the saved replay again later from the Replays pane; it plays the edits in place the same way.

## How long it takes

- The game keeps a checkpoint (a combat snapshot, as a save writes one) at the start of the fight and every `checkpoints.everyCommands` commands (5), at most `rewind.maxCheckpoints` of them.
- Step back asks the game to restore the checkpoint at or before the target, play the few commands after it with no screen, and mount the result once (`rewindRestore`; the game answers `rewindRestored` or `rewindNone`). The page is not reloaded.
- Measured end to end in the browser (button press to the fight showing and paused): 320 to 360 ms, the same for 6, 14 and 30 commands (459 ms on a cold first press). Before, a reload cost 2.7 s plus 70 ms per command (30 commands took 5.2 s).
- Inside the game: restoring the checkpoint about 90 ms, playing the commands after it 5 to 15 ms, mounting the screen 110 to 170 ms. The restore skips re-checking the 1.2 MB game profile the snapshot carries (`trustedProfile`), and the mount reuses the replayed fight instead of restoring it again.
- That is just over the 300 ms aim. What is left is the screen mount and the restore's copy of the snapshot.
- With checkpoints off, or when the game has none at the point, Step back falls back to reloading and playing the fight from its start.
- Checkpoint edits: the records the game holds are put as they were at the checkpoint (the last edit up to it, else the baseline) before the commands are played.

## Gaps

- After Keep the journal starts again, so stepping back past a Keep replays without the kept edits (the game loads deployed content).
- A game started from a fight setup replays from that setup (the reload fallback); a fight that was not started by address cannot be rebuilt.
- Replay forward is an API (`ReplayForward`) and the Replays pane, not a button.
