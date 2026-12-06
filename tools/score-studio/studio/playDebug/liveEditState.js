// Live edits, Studio's half: what changed in Studio since the fight began, and sending each change
// to the running game. A card edited while a fight runs is swapped in the game at its next safe
// point; a value that needs a restart is only counted. Keep, Revert and the bar read this state.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import timing from './liveTiming.json' with { type: 'json' };
import { state } from '../studioState.js';
import { OnStudioEvent, StudioEventNames } from '../studioEvents.js';
import { OutputLog } from '../workspace/hosted/outputLog.js';
import { StudioText } from '../../studioText.js';
import { RecordedCount } from './replayRecorder.js';
import {
    ObservePlayDebug,
    PlayDebugState,
    RegisterPlayDebugHandlers,
    SendPlayDebug,
} from './playDebugChannel.js';
import {
    ChangedPaths,
    ChangeTiming,
    CountChanges,
} from './liveEditModel.js';

const { patch, watch } = protocol;
const KIND_CARD = 'card';
const KIND_RULES = 'rules';
const KIND_LIVE = 'live';
const TEXT_ROOT = 'workspaceHosted.live';
const NONE = 0;
const NO_TEXT = null;
const keyOf = (kind, id) => `${kind}:${id}`;
const listeners = new Set();
const store = {
    baseline: new Map(),
    changes: new Map(),
    sent: new Map(),
    liveValues: new Map(),
    acted: [],
    journal: [],
    rewinding: false,
    requests: 0,
    busy: false,
};

function clone(value)
{
    return structuredClone(value);
}

function ownRecord(record)
{
    return Object.fromEntries(Object.entries(record)
        .filter(([key]) => !key.startsWith(timing.ignoreKeyPrefix)));
}

function snapshotRecords()
{
    const records = new Map();
    (state.cards ?? []).forEach((card) => records.set(keyOf(KIND_CARD, card.id), {
        kind: KIND_CARD,
        id: card.id,
        label: card.name,
        record: card,
    }));
    Object.entries(state.gameContent ?? {}).forEach(([path, text]) => records.set(
        keyOf(KIND_RULES, path),
        {
            kind: KIND_RULES,
            id: path,
            label: path,
            record: { text },
        },
    ));
    return records;
}

function baselineEntry(entry)
{
    return {
        ...entry,
        record: clone(entry.record),
        json: JSON.stringify(ownRecord(entry.record)),
    };
}

function notify()
{
    listeners.forEach((listener) => listener());
}

function say(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function recordChanges()
{
    const found = new Map();
    snapshotRecords().forEach((entry, key) =>
    {
        const before = store.baseline.get(key)
            ?? (entry.kind === KIND_RULES
                ? baselineEntry({
                    kind: KIND_RULES,
                    id: entry.id,
                    record: { text: NO_TEXT },
                })
                : null);
        if (!before)
        {
            return;
        }
        if (JSON.stringify(ownRecord(entry.record)) === before.json)
        {
            return;
        }
        const paths = ChangedPaths(before.record, entry.record);
        if (paths.length === NONE)
        {
            return;
        }
        found.set(key, {
            key,
            kind: entry.kind,
            id: entry.id,
            label: entry.label,
            paths,
            timing: ChangeTiming(entry.kind, paths),
            before: before.record,
            record: clone(entry.record),
        });
    });
    return found;
}

function patchChange(change, record)
{
    return {
        kind: patch.kinds.record,
        record: change.kind,
        id: change.id,
        value: ownRecord(record),
    };
}

function send(changes)
{
    if (changes.length === NONE || !PlayDebugState().ready || store.rewinding)
    {
        return;
    }
    // Each change is kept with the number of commands run so far, so a rewind can put it back at its place.
    store.journal.push({
        at: RecordedCount(),
        changes: structuredClone(changes),
    });
    store.requests += 1;
    SendPlayDebug(patch.toGame.apply, {
        requestId: store.requests,
        changes,
    });
}

function isPatchable(change)
{
    return change.timing !== timing.timings.default && patch.records[change.kind];
}

// What the game must be told: each patchable change not yet sent as it stands, and the original of
// every record that went back to what it was.
function pendingPatches(found)
{
    const fresh = [...found.values()]
        .filter(isPatchable)
        .filter((change) => store.sent.get(change.key) !== JSON.stringify(ownRecord(change.record)))
        .map((change) =>
        {
            store.sent.set(change.key, JSON.stringify(ownRecord(change.record)));
            return patchChange(change, change.record);
        });
    const restored = [...store.sent.keys()]
        .filter((key) => !found.has(key) && store.baseline.has(key))
        .map((key) =>
        {
            store.sent.delete(key);
            const original = store.baseline.get(key);
            return patchChange(original, original.record);
        });
    return [...fresh, ...restored];
}

/** Reads what Studio holds now against the baseline and sends what the game does not have yet. */
export function RecomputeLiveChanges()
{
    if (store.baseline.size === NONE)
    {
        return;
    }
    const found = recordChanges();
    const patches = pendingPatches(found);
    store.changes = found;
    send(patches);
    notify();
}

/** The records as they are now become the baseline: nothing is a live change any more. */
export function CaptureLiveBaseline()
{
    store.baseline = new Map([...snapshotRecords()].map(([key, entry]) => [
        key,
        baselineEntry(entry),
    ]));
    store.changes = new Map();
    store.sent = new Map();
    store.liveValues = new Map();
    store.acted = [];
    store.journal = [];
    notify();
}

/** The baseline record of a card or file, for Revert. */
export function LiveBaselineOf(kind, id)
{
    return store.baseline.get(keyOf(kind, id)) ?? null;
}

/** Sets a live value on the fight (a fighter's HP) and remembers its old value for Revert. */
export function SetLiveValue(path, value, before)
{
    const known = store.liveValues.get(path);
    store.liveValues.set(path, {
        path,
        before: known?.before ?? before,
        value,
    });
    send([
        {
            kind: patch.kinds.live,
            path,
            value,
        },
    ]);
    notify();
}

/** Sends the old value of every live value, and forgets them. */
export function RestoreLiveValues()
{
    send([...store.liveValues.values()].map((entry) => (
        {
            kind: patch.kinds.live,
            path: entry.path,
            value: entry.before,
        }
    )));
    store.liveValues = new Map();
    notify();
}

/** Forgets the live values without restoring them: Keep on a fight value only drops the mark. */
export function ForgetLiveValues()
{
    store.liveValues = new Map();
    notify();
}

/** The changes now: { records, live, counts }. */
export function LiveChanges()
{
    const records = [...store.changes.values()];
    const live = [...store.liveValues.values()];
    const counts = CountChanges(records);
    const acted = store.acted;
    return {
        records,
        live,
        acted,
        counts: {
            total: counts.total + live.length + acted.length,
            applied: counts.applied + live.length + acted.length,
            restart: counts.restart,
        },
    };
}

/** The changed paths of one record, or none. */
export function ChangedPathsOf(kind, id)
{
    return store.changes.get(keyOf(kind, id))?.paths ?? [];
}

/** Calls the listener when the changes change; returns the remover. */
export function SubscribeLiveChanges(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function onResult(payload)
{
    (payload?.failed ?? []).forEach((failure) => OutputLog.Add({
        level: 'warn',
        source: 'game',
        message: say('notApplied', {
            id: failure.id,
            reason: say(`reasons.${failure.reason}`),
        }),
        time: Date.now(),
    }));
}

// A new fight starts from what the game loaded: a change still open is sent again, otherwise this
// is the baseline the next edits are measured from.
function onFight()
{
    if (store.rewinding)
    {
        return;
    }
    if (store.changes.size === NONE && store.liveValues.size === NONE)
    {
        CaptureLiveBaseline();
        return;
    }
    store.sent = new Map();
    store.liveValues = new Map();
    store.acted = [];
    RecomputeLiveChanges();
}

let installed = false;

/** Starts reading Studio's edits and the game's replies. Safe to call once at start. */
export function InstallLiveEdits()
{
    if (installed)
    {
        return;
    }
    installed = true;
    RegisterPlayDebugHandlers({ [patch.toStudio.result]: onResult });
    ObservePlayDebug((kind) =>
    {
        if (kind === watch.toStudio.fight)
        {
            onFight();
        }
    });
    OnStudioEvent(StudioEventNames.content, RecomputeLiveChanges);
}

export { KIND_CARD, KIND_LIVE, KIND_RULES };

/** True when this fight value (a Watch path like e1.hp) was set from Studio and not yet kept. */
export function IsLiveValue(path)
{
    return store.liveValues.has(path);
}

/** Marks a slow action (Keep writes files) as running, so the bar says so. */
export function SetLiveBusy(busy)
{
    store.busy = busy;
    notify();
}

/** True while Keep or Restart is working. */
export function IsLiveBusy()
{
    return store.busy;
}

/** Remembers an action done to the fight that can be taken back: { action, args, revert }. */
export function RecordActed(entry)
{
    store.acted = [
        ...store.acted,
        {
            ...entry,
            at: RecordedCount(),
        },
    ];
    notify();
}

/** The acted changes, newest first, and forgets them. */
export function TakeActedReverts()
{
    const taken = [...store.acted].reverse();
    store.acted = [];
    notify();
    return taken;
}

/** Forgets the acted changes without taking them back (Keep). */
export function ForgetActed()
{
    store.acted = [];
    notify();
}

/** The live edits so far, each with the number of commands that had run when it was made. */
export function LiveJournal()
{
    return structuredClone(store.journal);
}

function lastRecordValues(entries)
{
    const values = new Map();
    entries.forEach((entry) => entry.changes
        .filter((change) => change.kind === patch.kinds.record)
        .forEach((change) => values.set(keyOf(change.record, change.id), change.value)));
    return values;
}

/**
 * Starts a rewind to the point after `target` commands: edits made after it are dropped, edits
 * made before it stay, and nothing is sent to the game while the fight is rebuilt. Returns the
 * edits that stay and the record each changed card should hold at that point.
 */
export function PrepareRewind(target)
{
    store.rewinding = true;
    store.journal = store.journal.filter((entry) => entry.at <= target);
    store.acted = store.acted.filter((entry) => entry.at <= target);
    const liveKept = new Set(store.journal
        .flatMap((entry) => entry.changes)
        .filter((change) => change.kind === patch.kinds.live)
        .map((change) => change.path));
    store.liveValues = new Map([...store.liveValues].filter(([path]) => liveKept.has(path)));
    return {
        journal: structuredClone(store.journal),
        records: lastRecordValues(store.journal),
    };
}

/** The records Studio holds are at the rewound point: what the game will be told is what it is told. */
export function FinishRewind(records)
{
    store.sent = new Map([...records]
        .map(([key, value]) => [key, JSON.stringify(ownRecord(value))])
        .filter(([key, json]) => store.baseline.get(key)?.json !== json));
    store.rewinding = false;
    RecomputeLiveChanges();
}

/** True while a rewind is rebuilding the fight. */
export function IsRewinding()
{
    return store.rewinding;
}

/** True when the two records are the same apart from Studio's own bookkeeping keys. */
export function SameRecord(left, right)
{
    return JSON.stringify(ownRecord(left)) === JSON.stringify(ownRecord(right));
}
