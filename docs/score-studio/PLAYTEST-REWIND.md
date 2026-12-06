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

- Measured in the browser: a rebuild costs about 2.7 s (loading the game again) plus about 70 ms per recorded command with the replay retry at 25 ms (`gate.release.replayRetryMs`); 30 commands took about 5.2 s.
- That is over the 300 ms the brief names. Most of it is the game's load, which a checkpoint cannot save: the game cannot mount a fight from a snapshot yet, so `serializeCombatSnapshot` checkpoints would not shorten it.
- `checkpoints` in `playRewind.json` holds the interval (`everyCommands`) and is off. Turning it on needs a game that can resume from a snapshot.

## Gaps

- After Keep the journal starts again, so stepping back past a Keep replays without the kept edits (the game loads deployed content).
- A game started from a fight setup replays from that setup; a fight that was not started by address cannot be rebuilt.
- Replay forward is an API (`ReplayForward`) and the Replays pane, not a button.
