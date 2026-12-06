// Live edits, Studio's half: what changed in Studio since the fight began, and sending each change
// to the running game. A card edited while a fight runs is swapped in the game at its next safe
// point; a value that needs a restart is only counted. Keep, Revert and the bar read this state.
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import timing from './liveTiming.json' with { type: 'json' };
import { state } from '../studioState.js';
import { NormalizeStudioCard } from '../cardModel.js';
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
    BaselineKey,
    ChangedPaths,
    ChangeTiming,
    CountChanges,
    DefKey,
    IsDefBaseline,
    RewindJournal,
} from './liveEditModel.js';

const { patch, watch } = protocol;
const UNDO_LIVE = patch.kinds.live;
const UNDO_DEF = patch.kinds.def;
const KIND_CARD = 'card';
const KIND_RULES = 'rules';
const KIND_LIVE = 'live';
const TEXT_ROOT = 'workspaceHosted.live';
const NONE = 0;
const ONE = 1;
const NO_TEXT = null;
const keyOf = (kind, id) => `${kind}:${id}`;
const listeners = new Set();
const store = {
    baseline: new Map(),
    fightBaseline: new Map(),
    changes: new Map(),
    sent: new Map(),
    liveValues: new Map(),
    defValues: new Map(),
    acted: [],
    journal: [],
    sessionBaselines: new Map(),
    pending: new Map(),
    replayLoading: false,
    holding: false,
    rewinding: false,
    keptAt: 0,
    keptEntries: new WeakSet(),
    requests: 0,
    busy: false,
};

function clone(value)
{
    return structuredClone(value);
}

function ownRecord(record)
{
    return Object.fromEntries(
        Object.entries(record)
            .filter(([key]) => !key.startsWith(timing.ignoreKeyPrefix)),
    );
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
    Object.entries(state.gameContent ?? {}).forEach(([path, text]) =>
        records.set(
            keyOf(KIND_RULES, path),
            {
                kind: KIND_RULES,
                id: path,
                label: path,
                record: { text },
            },
        )
    );
    return records;
}

function normalized(kind, record)
{
    return kind === KIND_CARD
        ? NormalizeStudioCard(clone(record))
        : record;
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
        // Studio fills in a card's kind tag when it opens one; that is not an edit, so both sides
        // are normalized.
        const wasRecord = normalized(entry.kind, before.record);
        const nowRecord = normalized(entry.kind, entry.record);
        const paths = ChangedPaths(wasRecord, nowRecord);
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
            record: clone(nowRecord),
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
    if (changes.length === NONE || !PlayDebugState().ready || store.rewinding || store.holding)
    {
        return;
    }
    // An edit is journaled only when the game says it applied, so it waits here until then.
    captureSessionBaselines(changes);
    store.requests += 1;
    store.pending.set(store.requests, { changes: structuredClone(changes) });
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
    store.changes = found;
    // A replay being loaded plays its own commands: nothing open is sent until it is adopted.
    if (!store.holding)
    {
        send(pendingPatches(found));
    }
    notify();
}

// A record's fight-start value is kept the first time it is edited, for the whole session: a
// rewind that shortens the journal never drops it.
function captureSessionBaselines(changes)
{
    changes.forEach((change) =>
    {
        const entry = baselineOfChange(change);
        if (entry && !store.sessionBaselines.has(BaselineKey(entry)))
        {
            store.sessionBaselines.set(BaselineKey(entry), entry);
        }
    });
}

// What a change replaced as the fight began it: a record's baseline value, or a def field's
// original (every edit carries it as `before`).
function baselineOfChange(change)
{
    if (change.kind === patch.kinds.def)
    {
        return change.before === undefined
            ? null
            : {
                registry: change.registry,
                id: change.id,
                path: change.path,
                value: change.before,
            };
    }
    const value = change.kind === patch.kinds.record
        ? BaselineValueOf(change.record, change.id)
        : null;
    return value
        ? {
            record: change.record,
            id: change.id,
            value,
        }
        : null;
}

/** The fight-start value of every record this fight session has edited or adopted, for a save. */
export function SessionBaselines()
{
    return structuredClone([...store.sessionBaselines.values()]);
}

// The journal belongs to one fight, and the records that fight began with are what a rewind
// puts back before an edit's first point, whatever Keep has written since.
function startJournal()
{
    store.journal = [];
    store.sessionBaselines = new Map();
    store.pending = new Map();
    store.keptEntries = new WeakSet();
    store.fightBaseline = store.baseline;
}

/**
 * The records as they are now become the baseline: nothing is a live change any more. The journal
 * is what a rewind replays, so only a new fight clears it; Keep leaves it (keepJournal).
 */
export function CaptureLiveBaseline({ keepJournal = false } = {})
{
    store.baseline = new Map([...snapshotRecords()].map(([key, entry]) => [
        key,
        baselineEntry(entry),
    ]));
    store.changes = new Map();
    store.sent = new Map();
    store.liveValues = new Map();
    store.defValues = new Map();
    store.acted = [];
    if (!keepJournal)
    {
        startJournal();
    }
    store.journal.forEach((entry) => store.keptEntries.add(entry));
    store.pending.forEach((request) =>
    {
        request.kept = true;
    });
    notify();
}

/**
 * A replay was played in a new fight: its whole record starts this fight's session. Its edits up
 * to `count` commands are the journal, and the records it carries are the fight-start baseline, so
 * a step back and a save use the replay's originals, not what Studio holds now.
 */
export function AdoptReplay(record, count)
{
    const openDefs = [...store.defValues.values()];
    const openLive = [...store.liveValues.values()];
    startJournal();
    const carried = (record.baselines ?? []).filter((entry) => !IsDefBaseline(entry)).map((
        entry,
    ) => [
        keyOf(entry.record, entry.id),
        baselineEntry({
            ...store.baseline.get(keyOf(entry.record, entry.id)),
            record: entry.value,
        }),
    ]);
    store.fightBaseline = new Map([...store.baseline, ...carried]);
    (record.baselines ?? []).forEach((entry) =>
        store.sessionBaselines.set(
            BaselineKey(entry),
            structuredClone(entry),
        )
    );
    store.journal = structuredClone((record.patches ?? []).filter((entry) => entry.at <= count));
    store.keptAt = NONE;
    deriveValueMarks(store.journal);
    store.holding = false;
    keepOpenValues(openLive, openDefs);
    notify();
    RecomputeLiveChanges();
}

// The edits open before the load (a definition field, a fight value made during playback) stay
// open over the replay's own, and are sent now as ordinary changes, journaled where the game
// applies them.
function keepOpenValues(openLive, openDefs)
{
    openDefs.forEach((entry) =>
    {
        const key = BaselineKey(entry);
        const own = store.defValues.get(key);
        pushUndo({
            ...defChange(entry),
            before: own?.value ?? entry.before,
        });
        store.defValues.set(key, {
            ...entry,
            before: own?.before ?? entry.before,
        });
    });
    openLive.forEach((entry) =>
    {
        const own = store.liveValues.get(entry.path);
        pushUndo({
            ...liveChange(entry),
            before: own?.value ?? entry.before,
        });
        store.liveValues.set(entry.path, {
            ...entry,
            before: own?.before ?? entry.before,
        });
    });
    send([
        ...openLive.map(liveChange),
        ...openDefs.map(defChange),
    ]);
}

/** The next fight is a replay being loaded: it takes its edits from the replay, not from Studio. */
export function MarkReplayLoad()
{
    store.replayLoading = true;
    store.holding = true;
}

/** The load never reached a fight (the player gave up): the next fight is an ordinary one. */
export function ClearReplayLoad()
{
    store.replayLoading = false;
}

/** The load gave up: what was open is sent to the fight as it stands. */
export function ReleaseReplayHold()
{
    if (!store.holding)
    {
        return;
    }
    store.holding = false;
    send([
        ...[...store.liveValues.values()].map(liveChange),
        ...[...store.defValues.values()].map(defChange),
    ]);
    RecomputeLiveChanges();
}

/** Notes that Keep wrote the edits now: a rewind cannot go back past this many commands. */
export function MarkKeptNow()
{
    store.keptAt = RecordedCount();
}

/** The command count at the last Keep, or 0. */
export function KeptAt()
{
    return store.keptAt;
}

/** The baseline record of a card or file, for Revert. */
export function LiveBaselineOf(kind, id)
{
    return store.baseline.get(keyOf(kind, id)) ?? null;
}

function liveChange(entry)
{
    return {
        kind: patch.kinds.live,
        path: entry.path,
        value: entry.value,
        before: entry.before,
    };
}

/** Sets a live value on the fight (a fighter's HP) and remembers its old value for Revert. */
export function SetLiveValue(path, value, before)
{
    const known = store.liveValues.get(path);
    const original = known?.before ?? before;
    pushUndo({
        kind: UNDO_LIVE,
        path,
        before: known?.value ?? before,
        value,
    });
    store.liveValues.set(path, {
        path,
        before: original,
        value,
    });
    send([liveChange(store.liveValues.get(path))]);
    notify();
}

/** Sends the old value of every live value, and forgets them. */
export function RestoreLiveValues()
{
    dropUndo(UNDO_LIVE);
    send([...store.liveValues.values()].map((entry) => (
        {
            kind: patch.kinds.live,
            path: entry.path,
            value: entry.before,
            before: entry.value,
        }
    )));
    store.liveValues = new Map();
    notify();
}

/** Forgets the live values without restoring them: Keep on a fight value only drops the mark. */
export function ForgetLiveValues()
{
    dropUndo(UNDO_LIVE);
    store.liveValues = new Map();
    notify();
}

/** The changes now: { records, live, counts }. */
export function LiveChanges()
{
    const records = [...store.changes.values()];
    const live = [...store.liveValues.values()];
    const counts = CountChanges(records);
    const acted = store.acted.filter(isAction);
    const defs = [...store.defValues.values()];
    return {
        records,
        live,
        acted,
        defs,
        counts: {
            total: counts.total + live.length + acted.length + defs.length,
            applied: counts.applied + live.length + acted.length + defs.length,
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

// The journal holds only what the game confirmed: the changes that applied, at the point the game
// reports, in the order it applied them. An answer that applied nothing (a timeout, a rebuilt
// fight) adds nothing. An edit Keep wrote while it waited joins the kept entries.
function journalConfirmed(payload)
{
    const request = store.pending.get(payload?.requestId);
    store.pending.delete(payload?.requestId);
    if (!request || !Number.isInteger(payload.at))
    {
        return;
    }
    const failedAt = new Set((payload.failed ?? []).map((failure) => failure.index));
    const changes = request.changes.filter((_, index) => !failedAt.has(index));
    if (changes.length === NONE)
    {
        return;
    }
    const entry = {
        at: payload.at,
        sequence: payload.sequence,
        changes,
    };
    if (request.kept)
    {
        store.keptEntries.add(entry);
    }
    store.journal.splice(insertPoint(entry), NONE, entry);
}

// Entries sit in the order the game applied them: by command count, then by apply sequence.
function insertPoint(entry)
{
    const later = store.journal.findIndex((candidate) => (
        candidate.at > entry.at
        || (candidate.at === entry.at && (candidate.sequence ?? NONE) > (entry.sequence ?? NONE))
    ));
    return later === -1
        ? store.journal.length
        : later;
}

function unkeptEntries(entries)
{
    return entries.filter((entry) => !store.keptEntries.has(entry));
}

/** The ids of the edits sent that the game has not answered yet. */
export function PendingApplyIds()
{
    return [...store.pending.keys()];
}

function onResult(payload)
{
    journalConfirmed(payload);
    if (payload?.deferred)
    {
        OutputLog.Add({
            level: 'info',
            source: 'game',
            message: say(`reasons.${payload.deferred}`),
            time: Date.now(),
        });
    }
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
    const loading = store.replayLoading;
    store.replayLoading = false;
    // A fight that is not the replay's own ends the wait: its open edits are an ordinary fight's.
    store.holding = store.holding && loading;
    const nothingOpen = store.changes.size === NONE
        && store.liveValues.size === NONE
        && store.defValues.size === NONE;
    if (nothingOpen)
    {
        store.keptAt = NONE;
        CaptureLiveBaseline();
        return;
    }
    startJournal();
    store.keptAt = NONE;
    store.sent = new Map();
    store.liveValues = new Map();
    store.acted = store.acted.filter((entry) => entry.kind === UNDO_DEF);
    // A fight a replay load starts gets the replay's own baselines and edits, never what Studio
    // has open: nothing is sent, and every open edit (a record or a definition) waits for the
    // replay to be adopted.
    if (loading)
    {
        store.changes = recordChanges();
        notify();
        return;
    }
    send([...store.defValues.values()].map(defChange));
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

function pushUndo(entry)
{
    store.acted = [
        ...store.acted,
        {
            ...entry,
            at: RecordedCount(),
        },
    ];
}

function dropUndo(kind)
{
    store.acted = store.acted.filter((entry) => entry.kind !== kind);
}

function isAction(entry)
{
    return entry.kind === undefined;
}

/** Remembers an action done to the fight that can be taken back: { action, args, revert }. */
export function RecordActed(entry)
{
    pushUndo(entry);
    notify();
}

/**
 * The one undo history, newest first, and forgets it: Watch edits and tracked actions in the
 * order they were made, so Revert all takes them back in the opposite order.
 */
export function TakeUndoHistory()
{
    const taken = [...store.acted].reverse();
    store.acted = [];
    store.liveValues = new Map();
    store.defValues = new Map();
    notify();
    return taken;
}

/** Sends the change that takes one Watch edit of the history back. */
export function SendUndo(entry)
{
    send([
        entry.kind === UNDO_DEF
            ? {
                ...defChange(entry),
                value: entry.before,
                before: entry.value,
            }
            : {
                kind: patch.kinds.live,
                path: entry.path,
                value: entry.before,
                before: entry.value,
            },
    ]);
}

/** Forgets the acted changes without taking them back (Keep). */
export function ForgetActed()
{
    store.acted = store.acted.filter((entry) => !isAction(entry));
    notify();
}

/** The live edits so far, each with the number of commands that had run when it was made. */
export function LiveJournal()
{
    return structuredClone(store.journal);
}

// One undo entry per unkept value change, in journal order, each holding the value it replaced.
function undoEntriesOf(unkept)
{
    const last = new Map();
    return unkept.flatMap((entry) =>
        entry.changes
            .filter((change) => change.kind === UNDO_LIVE || change.kind === UNDO_DEF)
            .map((change) =>
            {
                const key = change.kind === UNDO_DEF
                    ? DefKey(change)
                    : change.path;
                const undo = {
                    ...change,
                    before: last.has(key)
                        ? last.get(key)
                        : change.before,
                    at: entry.at,
                };
                last.set(key, change.value);
                return undo;
            })
    );
}

// The marks and the undo entries of edits not yet kept are what the journal says after the last
// Keep, as of its end: one pass, so Revert all and the marks never drift apart.
function deriveValueMarks(unkept)
{
    store.acted = [
        ...store.acted.filter(isAction),
        ...undoEntriesOf(unkept),
    ].sort((left, right) => left.at - right.at);
    const changes = unkept.flatMap((entry) => entry.changes);
    const live = new Map();
    const defs = new Map();
    changes.filter((change) => change.kind === patch.kinds.live).forEach((change) =>
    {
        live.set(change.path, {
            path: change.path,
            before: live.get(change.path)?.before ?? change.before,
            value: change.value,
        });
    });
    changes.filter((change) => change.kind === patch.kinds.def).forEach((change) =>
    {
        const key = DefKey(change);
        defs.set(key, {
            registry: change.registry,
            id: change.id,
            path: change.path,
            before: defs.get(key)?.before ?? change.before,
            value: change.value,
        });
    });
    store.liveValues = live;
    store.defValues = defs;
}

/**
 * Starts a rewind to the point after `target` commands: edits made after it are dropped, edits
 * made before it stay, and nothing is sent to the game while the fight is rebuilt. Returns the
 * edits that stay and the record each changed card should hold at that point.
 */
export function PrepareRewind(target)
{
    store.rewinding = true;
    store.pending = new Map();
    const { kept, records } = RewindJournal(store.journal, target, patch.kinds.record);
    store.journal = kept;
    store.acted = store.acted.filter((entry) => entry.at <= target);
    deriveValueMarks(unkeptEntries(kept));
    return {
        journal: structuredClone(kept),
        records,
    };
}

/**
 * The records Studio holds are at the rewound point: what the game will be told is what it is
 * told.
 */
export function FinishRewind(records)
{
    store.sent = new Map(
        [...records]
            .map(([key, value]) => [key, JSON.stringify(ownRecord(value))])
            .filter(([key, json]) => store.baseline.get(key)?.json !== json),
    );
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

/** A record as this fight began with it, without Studio's own keys; null when unknown. */
export function BaselineValueOf(kind, id)
{
    const entry = store.fightBaseline.get(keyOf(kind, id));
    return entry
        ? ownRecord(clone(entry.record))
        : null;
}

function defChange(entry)
{
    return {
        kind: patch.kinds.def,
        registry: entry.registry,
        id: entry.id,
        path: entry.path,
        value: entry.value,
        before: entry.before,
    };
}

/** Changes a field of a definition in the running fight (a boss phase's threshold or cards). */
export function SetDefValue(registry, id, path, value, before)
{
    const key = DefKey({
        registry,
        id,
        path,
    });
    const known = store.defValues.get(key);
    pushUndo({
        kind: UNDO_DEF,
        registry,
        id,
        path,
        before: known?.value ?? before,
        value,
    });
    store.defValues.set(key, {
        registry,
        id,
        path,
        before: known?.before ?? before,
        value,
    });
    send([defChange(store.defValues.get(key))]);
    notify();
}

/** Sends the old value of every changed definition field, and forgets them. */
export function RestoreDefValues()
{
    dropUndo(UNDO_DEF);
    send([...store.defValues.values()].map((entry) => (
        {
            ...defChange(entry),
            value: entry.before,
        }
    )));
    store.defValues = new Map();
    notify();
}

/** The definition fields changed in this fight and not yet kept. */
export function DefValues()
{
    return [...store.defValues.values()];
}

/** Forgets the changed definition fields without restoring them: Keep wrote them. */
export function ForgetDefValues()
{
    dropUndo(UNDO_DEF);
    store.defValues = new Map();
    notify();
}

/** True when this definition field was changed from Studio and not yet kept. */
export function IsDefValue(registry, id, path)
{
    return store.defValues.has(`${registry}:${id}:${path}`);
}
