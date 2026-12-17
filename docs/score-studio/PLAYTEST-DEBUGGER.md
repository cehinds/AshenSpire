# Playtest debugger: the Studio debug bridge

The game in Score Studio's Playtest pane talks to Studio over `postMessage`.
Studio shows every command and engine event in Output and can pause the game.
The messages are data in `src/dev/studioDebugProtocol.json`.
Why events happened (the cause chain) is in [PLAYTEST-CAUSES.md](PLAYTEST-CAUSES.md).
Breakpoints, the Watch panel and replays are in [PLAYTEST-WATCH.md](PLAYTEST-WATCH.md).

## When it exists

- Studio adds `?studioDebug=1` (the protocol's `flag`) to the Playtest game address.
- The game installs the bridge only with that flag and only when its parent page has the same origin.
- A normal game load fetches and runs nothing of it.
- Messages are checked both ways: right window, same origin, right channel and version.

## The engine hook

- `src/engine/dispatchObserver.js` holds one observer: `{ Before, After, Failed }`.
- `dispatch` runs every command through `ObserveDispatch`; a transaction's inner call is not observed twice.
- `Before` may return an `Error` to refuse a command before it starts; nothing has changed then.
- A throwing observer is ignored, so it can never break a fight.
- A seeded fight is byte-identical with and without an observer (`tests/dispatch-observer.test.mjs`).

## Messages

Every message is `{ channel, version, kind, payload }`.

| Direction | Kind | Payload | Meaning |
| --- | --- | --- | --- |
| game to Studio | `ready` | `{ mode }` | The bridge is installed; Studio answers `hello`. |
| game to Studio | `command` | `{ seq, intent, housekeeping, stepped, eventCount, error? }` | A command ran (or failed). |
| game to Studio | `events` | `{ seq, events }` | The events that command emitted. |
| game to Studio | `held` | `{ intent }` | Pause refused a command before it started. |
| game to Studio | `state` | `{ mode, permits, held }` | Pause state changed. |
| game to Studio | `key` | `{ key, code, ctrlKey, ... }` | A key in `keys.forward` was pressed in the game. |
| Studio to game | `hello` | `{ badgeText }` | Words for the Paused badge. |
| Studio to game | `pause` | none | Hold every command before it starts. |
| Studio to game | `step` | none | Allow one command; a held click is replayed. |
| Studio to game | `run` | none | Resume; held commands are dropped. |

## Pause, Step, Run

- Paused, a command is refused with the protocol's `heldMessage`; the game's own error path handles it.
- `ungatedIntents` (the engine's housekeeping commands) always run and are hidden in Output.
- Step allows exactly one command.
  If the held command began with a DOM event in `replayEventTypes`, Step starts it again.
  Otherwise Step arms one permit and the next command you play runs.
- Run resumes and drops the held commands.
- The game shows a small Paused badge.
- Keys: F8 pause or resume, F10 step. They are rows of `studio/workspace/config/keys.json`.
- Pausing is between commands, not inside one: a command's actions still run to the end of its queue.

## Output rows

- Config: `tools/score-studio/studio/playDebug/playDebug.json`; words: `workspaceHosted.debug` in studioText.
- Each event goes to a chip by the words of its type (`categories`): Commands, Events, Triggers, Damage/Block, Statuses, RNG.
- A row's summary is the type and the first plain values (`summary.firstKeys` first).
- The row's raw payload opens with the arrow.

## Adding a message kind

1. Add its name under `toGame` or `toStudio` in `studioDebugProtocol.json`.
2. Game side: send it with `post` or handle it in `handlers` in `src/dev/studioDebugBridge.js`.
3. Studio side: handle it in `handlers` in `playDebug/playDebugChannel.js`; rows go through `playDebugRows.js`.
4. Add its words to `workspaceHosted.debug` and a row to the table above.
5. Test it in `tests/studio-debug-bridge.test.mjs`.

## Inspect

- Hover in the Playtest pane outlines the game object under the pointer and shows its kind, id and live values.
- It works while paused, with the Inspect button on, or any time with Alt held.
- Right-click while inspecting opens Studio's menu: Open in Inspector, Open in Code, Find references, Copy label.
- The game finds the object; Studio draws the outline and tip at full size, so a scaled game stays readable.
- What counts as an object, and which values show, is data: `src/dev/studioDebugTargets.json`.
- Which Studio record an object opens is data: `tools/score-studio/studio/playDebug/playDebugInspect.json`.
- A kind Studio has no record for shows the menu entries greyed, with the reason.

| Direction | Kind | Payload | Meaning |
| --- | --- | --- | --- |
| Studio to game | `inspect` | `{ on }` | The Inspect button: inspect without Alt or Pause. |
| game to Studio | `inspectHover` | `{ hit, rows, rect, point, viewport }` | The pointer is over `hit`, or `hit` is null when it left. |
| game to Studio | `inspectMenu` | `{ hit, rows, point, viewport }` | A right-click while inspecting. |

- `hit` is `{ kind, id, instance, owner, name }`; `rect` and `point` are in the game's own pixels, `viewport` is its size.
- `rows` are `{ label, text }` lines of live values.

## The Causes pane

- The pane shows the whole cause tree of one event: the root command, the actions it queued, the events they emitted and the trigger firings.
- It opens from an Output row's "caused by" link or from right-click, Show cause chain.
- Each node has a one-line summary and expands to the records it caused directly.
- A node selects its Output row; a node that is a card, trigger source or status opens in the Inspector.
- Children load a page at a time (`causes.pageSize` in `playDebug.json`), with a "show more" for the rest.

| Direction | Kind | Payload | Meaning |
| --- | --- | --- | --- |
| Studio to game | `causePath` | `{ requestId, id }` | The records from the root command down to `id`. |
| Studio to game | `causeChildren` | `{ requestId, id, offset, limit }` | One page of the records `id` caused. |
| game to Studio | `causePath` | `{ requestId, id, nodes }` | The path, root first. |
| game to Studio | `causeChildren` | `{ requestId, id, nodes, total, offset }` | One page and the total. |

- A node is `{ id, kind, name, summary, rowId, childCount, target }`; `target` is `{ kind, id }` or null.

## The Playtest frame never moves

- The game frame lives in one persistent layer on the page (`hosted-persistent-layer`), never inside a pane body.
- The pane body is only a slot: the layer's host is placed over it, clipped to its scrolling parents and stacked with its pane (`studio/workspace/hosted/persistentLayer.js`).
- A slot that is gone or tabbed away hides the host; it is not removed, so the fight keeps running.
- Open in Code, switching tabs, floating and docking elsewhere therefore never reload the game.
- `tests/score-studio-workspace-keep-fight.browser.mjs` plays a card, runs each move and compares the hand, energy, health and turn.

## Selection sync

- A press on a game object (a card, and later an enemy, status or relic) selects its record in Studio and lights its row in Watch.
- A record selected in Studio (gallery, Solution Explorer, Inspector) is outlined on every live instance in the fight.
- It never takes focus from the game: Studio only changes what it shows. `revealInspector` in `playDebugInspect.json` (off) would also bring the Inspector forward.
- The Link selection button in the Playtest toolbar turns both directions off, for when the game needs the pointer and keyboard to itself.
  It is on by default and kept per browser.
- Which Studio record a kind opens is `kinds.<kind>.studioKind` in `playDebugInspect.json`; `studioKind: null` means no record yet.
  Setting it (an enemy kind, say) is all a new kind needs.
- Which Watch row shows an object is `live.<kind>.watchPath` in `src/dev/studioDebugTargets.json`, a template like the tip rows.
- How an outlined object is marked is `selection.mark` in the protocol: an attribute on its element and one style rule.

The `selection` block of `src/dev/studioDebugProtocol.json`:

| Direction | Kind | Payload | Meaning |
| --- | --- | --- | --- |
| Studio to game | `selectionLink` | `{ on }` | Link selection changed; the game stops reporting and clears its outlines when off. |
| Studio to game | `selectionHighlight` | `{ targets }` | Outline these objects, `[{ kind, id }]`; an empty list clears. |
| game to Studio | `selectionPick` | `{ hit, watch }` | A primary press on a game object: the hit as in `inspectHover`, and its Watch row path or null. |

- The game keeps the outline on new elements as the fight redraws (a mutation observer, only while something is highlighted).
- `ignoreKinds` (the HUD) are not reported.
