# Playtest causes: the "caused by" chain

The Playtest debugger can show why an event happened, as a call stack:
End turn, enemy attack, damage, trigger "when you take damage", Block +5.
This page is the contract for that data. The code is `src/engine/causeTracking.js`.
The Playtest bridge protocol is in PLAYTEST-DEBUGGER.md; this page is linked from it.

## What is recorded

Four kinds of record, each with a sequence id and a `causedBy` id.

| Kind | Made when | Label |
| --- | --- | --- |
| `command` | the host dispatches an intent | `type`, `cardInstanceId?` |
| `action` | an action is queued | `op`, `sourceId`, `targetId`, `moveId?`, `cardId?` |
| `event` | an event is emitted | `type`, `sourceId?`, `targetId?` |
| `trigger` | a trigger, hook or phase fires | `key`, `originKind`, `originId` |

- An action is caused by what was running when it was queued: the command, another action, or a trigger.
- An event is caused by the action or command running when it was emitted.
- A trigger is caused by the event it reacted to, or by the turn hook that fired it.
- The trigger `key` is the trigger's gate key (for example `card:<owner>:<instance>:<index>`).
- The trigger `originKind` is the carrier kind (`card`, `status`, `stance`, `relic`, `phase`) and `originId` its id.

Ids count up from 1 inside one combat. They use no RNG and no clock, so two identical runs give identical ids.

## Debug only, never in the game state

- Nothing is written to the combat, its events, its snapshot or its save.
- The records sit in a side table keyed by the combat, the event objects and the action objects.
- Tracking is off until the Playtest bridge calls `EnableCauseTracking(combat)`.
- Off, every hook is one null check.
- A fight is byte-identical with tracking on and off (`tests/cause-tracking-determinism.test.mjs`).
- A command the engine rejects leaves no records and uses no ids.

## Read API

All read functions take the combat first and return plain copies.

- `EnableCauseTracking(combat, options?)` turns tracking on and returns the limits in use.
- `DisableCauseTracking(combat)` turns it off and drops the records.
- `CauseTrackingEnabled(combat)` is the on or off flag.
- `CauseIdOf(combat, eventOrAction)` is the id of an event or action object, or `null` when it was not tracked.
- `CauseRecord(combat, id)` is one record `{ id, kind, causedBy, label, children }`, or `null`.
- `CauseChain(combat, eventOrId)` is the records from the root command down to the event, root first.
- `CauseChildren(combat, eventOrId)` is the records caused directly by an event, action, trigger or command.

If the first record of a chain has a `causedBy` that is not `null`, the older causes were dropped by the cap.

## Limits

Both live in `balance.combatRules.causeTracking` and can be overridden in `options`.

- `maxRecords` is the most records kept per combat; the oldest go first (default 4096).
- `maxChainLength` is the most records `CauseChain` lists (default 128).

Memory is bounded by `maxRecords`.
Recording one event costs O(1), about 1.7 microseconds with tracking on.

## Known gaps

- Events from before `EnableCauseTracking` have no id (the opening draw, for one).
- A paused queue (a card choice or a reaction) keeps its causes across commands; the candidate copy carries them. A save and restore does not, so a restored combat starts with no causes.
- Previews and detached copies are not tracked; only the live fight is.
- Tag triggers are recorded like any other trigger once the engine fires them through the trigger gate.
