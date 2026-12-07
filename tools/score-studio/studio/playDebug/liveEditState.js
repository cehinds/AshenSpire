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
    InUndoOrder,
    IsDefBaseline,
    RewindJournal,
} from './liveEditModel.js';

const {
    patch,
    watch,
} = protocol;
const UNDO_LIVE = patch.kinds.live;
const UNDO_DEF = patch.kinds.def;
const {
    kinds,
    textRoot,
    keySeparator,
    pathSeparator,
    refusals,
    logLevels,
    logSource,
    texts,
    entryStates,
    draftSync,
} = timing;
const KIND_CARD = kinds.card;
const KIND_RULES = kinds.rules;
const KIND_LIVE = kinds.live;
const TEXT_ROOT = textRoot;
const NONE = 0;
const ONE = 1;
const ENTRY_KEPT = entryStates.kept;
const ENTRY_SETTLED = entryStates.settled;
const ENTRY_REVERTED = entryStates.reverted;
const ENTRY_OPEN = entryStates.open;
const NO_TEXT = null;
const keyOf = (kind, id) => [kind, id].join(keySeparator);
const joinPath = (...parts) => parts.join(pathSeparator);
const listeners = new Set();
const store = {
    baseline: new Map(),
    fightBaseline: new Map(),
    changes: new Map(),
    sent: new Map(),
    held: [],
    undoLog: [],
    replayedActs: [],
    keptActionAts: [],
    revertedActions: [],
    journal: [],
    sessionBaselines: new Map(),
    pending: new Map(),
    replayLoading: false,
    holding: false,
    rewinding: false,
    keptAt: 0,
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
    return StudioText(joinPath(TEXT_ROOT, key), tokens);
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

// Why a change cannot go to the game now, or null: the caller handles a refusal, never a drop.
function refusalOf()
{
    if (store.holding)
    {
        return refusals.holding;
    }
    if (store.rewinding)
    {
        return refusals.rewinding;
    }
    return PlayDebugState().ready
        ? null
        : refusals.notReady;
}

function logLine(level, message)
{
    OutputLog.Add({
        level,
        source: logSource,
        message,
        time: Date.now(),
    });
}

function warnNotSent(changes, reason)
{
    changes.forEach((change) =>
        logLine(
            logLevels.warn,
            say(texts.notSent, {
                id: change.id ?? change.path,
                reason: say(joinPath(texts.refused, reason)),
            }),
        )
    );
}

// Returns the refusal reason when the game cannot take the changes now, else null once sent.
function send(changes, { reverts = null } = {})
{
    if (changes.length === NONE)
    {
        return null;
    }
    const refusal = refusalOf();
    if (refusal)
    {
        return refusal;
    }
    // An edit is journaled only when the game says it applied, so it waits here until then.
    captureSessionBaselines(changes);
    store.requests += 1;
    store.pending.set(store.requests, {
        changes: structuredClone(changes),
        reverts,
    });
    SendPlayDebug(patch.toGame.apply, {
        requestId: store.requests,
        changes,
    });
    return null;
}

// A refused change is said in the Output; it is never dropped without a word.
function sendOrWarn(changes)
{
    const refusal = send(changes);
    if (refusal)
    {
        warnNotSent(changes, refusal);
    }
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
    if (!refusalOf())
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
    store.undoLog = [];
    store.keptActionAts = [];
    store.revertedActions = [];
    store.held = [];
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
    store.held = [];
    store.undoLog = [];
    if (!keepJournal)
    {
        startJournal();
    }
    store.journal.forEach((entry) =>
    {
        entry.kept = true;
    });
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
    const open = store.held;
    const openCards = new Set(store.changes.keys());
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
    store.journal = structuredClone((record.patches ?? []).filter((entry) => entry.at <= count))
        .map(withEntryId);
    // The actions the replay ran, with the edits it carried, are one undo log in command order.
    // An action Keep already settled is record data, so the replay does not bring it back undoable.
    store.keptActionAts = [...(record.keptActions ?? [])];
    store.revertedActions = revertsRanBy(structuredClone(record.revertedActions ?? []), count);
    const settledAts = new Set([...store.keptActionAts, ...revertedAts()]);
    const replayed = store.replayedActs.filter((entry) => (
        entry.at <= count && !settledAts.has(entry.at)
    ));
    store.replayedActs = [];
    store.undoLog = [...store.journal, ...replayed];
    store.keptAt = NONE;
    const adopted = adoptedCards(new Map(carried), openCards);
    store.holding = false;
    // The edits open before the load are sent now as ordinary changes, journaled where applied.
    sendOrWarn(open);
    notify();
    RecomputeLiveChanges();
    return adopted;
}

// The cards the replay's journal changed, as it leaves them, except those with an edit open before
// the load. Each is an unkept change against the replay's own original, and counts as sent.
function adoptedCards(carriedBaselines, openCards)
{
    const { records } = RewindJournal(store.journal, Infinity, patch.kinds.record);
    const cardPrefix = keyOf(KIND_CARD, '');
    const adopted = new Map(
        [...records].filter(([key]) => key.startsWith(cardPrefix) && !openCards.has(key)),
    );
    adopted.forEach((value, key) =>
    {
        if (carriedBaselines.has(key))
        {
            store.baseline.set(key, carriedBaselines.get(key));
        }
        store.sent.set(key, JSON.stringify(ownRecord(value)));
    });
    return adopted;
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
    const open = store.held;
    store.held = [];
    sendOrWarn(open);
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

// An edit is only a mark once the game confirms it (the journal) or while it is on its way (the
// pending list); during a replay load it waits in the held list. Nothing writes a mark directly.
function submitValueChange(change)
{
    if (store.holding)
    {
        store.held.push(change);
    }
    else
    {
        sendOrWarn([change]);
    }
    notify();
}

/** Sets a live value on the fight (a fighter's HP); `before` is what the fight held. */
export function SetLiveValue(path, value, before)
{
    submitValueChange(liveChange({
        path,
        value,
        before,
    }));
}

// What a journal entry is, read from the journal alone so a saved replay says the same: kept by
// Keep, a restore (settled), taken back by a confirmed restore, or still open. A restore counts
// once it covers every value change of the entry it reverts.
function entryState(entry)
{
    if (entry.kept)
    {
        return ENTRY_KEPT;
    }
    if (entry.reverts)
    {
        return ENTRY_SETTLED;
    }
    const wanted = entry.changes.filter(isValueChange).length;
    const restored = store.journal
        .filter((candidate) => candidate.reverts === entry.id)
        .reduce((total, candidate) => total + candidate.changes.length, NONE);
    return restored > NONE && restored >= wanted
        ? ENTRY_REVERTED
        : ENTRY_OPEN;
}

function isOpenEntry(entry)
{
    return entryState(entry) === ENTRY_OPEN;
}

function withEntryId(entry)
{
    return {
        ...entry,
        id: entry.id ?? globalThis.crypto.randomUUID(),
    };
}

function isValueChange(change)
{
    return change.kind === UNDO_LIVE || change.kind === UNDO_DEF;
}

function isSending(request)
{
    return !request.kept && !request.reverts && !request.cancelled;
}

// The value edits not yet kept or taken back: the confirmed ones, those on their way, and those
// held for a replay load.
function openValueChanges()
{
    const confirmed = store.journal.filter(isOpenEntry).flatMap((entry) => entry.changes);
    const sending = [...store.pending.values()].filter(isSending).flatMap((request) =>
        request.changes
    );
    return [...confirmed, ...sending, ...store.held].filter(isValueChange);
}

// The marks of the open value edits: each field keeps the value it had before the first and the
// value of the last.
function valueMarks()
{
    const live = new Map();
    const defs = new Map();
    openValueChanges().forEach((change) =>
    {
        const marks = change.kind === UNDO_DEF
            ? defs
            : live;
        const key = change.kind === UNDO_DEF
            ? DefKey(change)
            : change.path;
        marks.set(key, {
            ...change,
            before: marks.get(key)?.before ?? change.before,
        });
    });
    return {
        live: [...live.values()],
        defs: [...defs.values()],
    };
}

/** The changes now: { records, live, counts }. */
export function LiveChanges()
{
    const records = [...store.changes.values()];
    const { live, defs } = valueMarks();
    const counts = CountChanges(records);
    const acted = store.undoLog.filter(isAction);
    const reverting = store.journal.filter(isReverting).length;
    return {
        records,
        live,
        acted,
        defs,
        reverting,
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

// The value the game held just before it applied a change is the one a revert puts back.
function withGameBefore(change, before)
{
    return isValueChange(change) && before !== null && before !== undefined
        ? {
            ...change,
            before,
        }
        : change;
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
    const changes = request.changes
        .map((change, index) => withGameBefore(change, payload.befores?.[index]))
        .filter((_, index) => !failedAt.has(index));
    if (changes.length === NONE)
    {
        return;
    }
    const entry = withEntryId({
        at: payload.at,
        sequence: payload.sequence,
        changes,
    });
    if (request.kept)
    {
        entry.kept = true;
    }
    if (request.reverts)
    {
        entry.reverts = request.reverts;
    }
    store.undoLog.push(entry);
    store.journal.splice(insertPoint(entry), NONE, entry);
    if (request.cancelled)
    {
        takeBackLateApply(entry);
    }
}

// A request Revert all cancelled can still have applied before the cancel reached the game: the
// edit is in the journal, and its value changes are taken back now, journaled as a revert.
function takeBackLateApply(entry)
{
    entry.changes.filter(isValueChange).reverse().forEach((change) =>
        SendUndo({
            ...change,
            reverts: entry.id,
        })
    );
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

/** The ids of the edits sent that the game has not answered yet. */
export function PendingApplyIds()
{
    return [...store.pending.keys()];
}

function onResult(payload)
{
    const cancelled = store.pending.get(payload?.requestId)?.cancelled;
    journalConfirmed(payload);
    // The marks and the bar are read from the journal, so every answer repaints them.
    notify();
    if (payload?.deferred)
    {
        logLine(logLevels.info, say(joinPath(texts.reasons, payload.deferred)));
    }
    (cancelled ? [] : payload?.failed ?? []).forEach((failure) =>
        logLine(
            logLevels.warn,
            say(texts.notApplied, {
                id: failure.id,
                reason: say(joinPath(texts.reasons, failure.reason)),
            }),
        )
    );
}

// Pushes unsaved Studio draft cards (_edited / _custom) into a fresh Playtest fight so designers
// can test edited cards & triggers immediately without saving or deploying first.
function syncDraftCardsToFight()
{
    if (!draftSync?.enabled || !PlayDebugState().ready)
    {
        return;
    }
    const drafts = (state.cards ?? []).filter((card) => card && (card._edited || card._custom));
    if (drafts.length === NONE)
    {
        return;
    }
    const changes = drafts.map((card) => patchChange(
        {
            kind: KIND_CARD,
            id: card.id,
        },
        normalized(KIND_CARD, card),
    ));
    SendPlayDebug(patch.toGame.apply, {
        requestId: draftSync.requestId,
        changes,
    });
    const textKey = drafts.length === ONE
        ? texts.draftSyncedOne
        : texts.draftSyncedMany;
    logLine(logLevels.info, say(textKey, { count: drafts.length }));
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
    const { live, defs } = valueMarks();
    const nothingOpen = store.changes.size === NONE
        && live.length === NONE
        && defs.length === NONE;
    if (nothingOpen)
    {
        store.keptAt = NONE;
        CaptureLiveBaseline();
        if (!loading)
        {
            syncDraftCardsToFight();
        }
        return;
    }
    // A fight value belongs to the fight it was set in; a definition edit stays open.
    const openDefs = defs.map(defChange);
    startJournal();
    store.keptAt = NONE;
    store.sent = new Map();
    // A fight a replay load starts gets the replay's own baselines and edits, never what Studio
    // has open: nothing is sent, and every open edit (a record or a definition) waits for the
    // replay to be adopted.
    if (loading)
    {
        store.held = openDefs;
        store.changes = recordChanges();
        notify();
        return;
    }
    sendOrWarn(openDefs);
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
    return valueMarks().live.some((mark) => mark.path === path);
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

function isAction(item)
{
    return item.revert !== undefined;
}

/** Remembers an action done to the fight that can be taken back: { action, args, revert }. */
export function RecordActed(entry)
{
    store.undoLog.push({
        at: RecordedCount(),
        ...entry,
    });
    notify();
}

/** Holds an action a replay ran ({ action, args, revert, at }) until the replay is adopted. */
export function RecordReplayedAction(entry)
{
    store.replayedActs.push(entry);
}

/** Forgets the actions held for a replay; a new replay starts with none. */
export function ClearReplayedActions()
{
    store.replayedActs = [];
}

// Whether a log item is still there to undo: an action stays until Keep or a rewind past it, a
// journal entry while it is in the journal, not kept and not already taken back.
function isUndoable(item)
{
    return isAction(item) || (store.journal.includes(item) && isOpenEntry(item));
}

// The one undo history, newest first: tracked actions and confirmed value edits in the order the
// game confirmed them. A rejected edit never reached the journal, so it is never in here.
function undoHistory()
{
    return InUndoOrder(store.undoLog).filter(isUndoable).flatMap((item) =>
        isAction(item)
            ? [item]
            : item.changes.filter(isValueChange).map((change) => (
                {
                    ...change,
                    reverts: item.id,
                }
            ))
    ).reverse();
}

// Revert all takes back what is still on its way: the game refuses it, so a retry never applies.
function cancelPending()
{
    const waiting = [...store.pending.entries()].filter(([, request]) => isSending(request));
    waiting.forEach(([, request]) =>
    {
        request.cancelled = true;
    });
    if (waiting.length > NONE && PlayDebugState().ready)
    {
        SendPlayDebug(patch.toGame.cancel, { requestIds: waiting.map(([id]) => id) });
    }
}

// An open edit whose restore is on its way to the game.
function isReverting(entry)
{
    return entryState(entry) === ENTRY_OPEN
        && [...store.pending.values()].some((request) => request.reverts === entry.id);
}

/** The undo history, newest first; Revert all sends each edit's restore, journaled as a revert. */
export function TakeUndoHistory()
{
    const history = undoHistory();
    cancelPending();
    // Edits held for a replay load were never sent, so reverting them just drops them.
    store.held = store.held.filter((change) => !isValueChange(change));
    store.revertedActions.push(...history.filter(isAction).map((item) => (
        {
            at: item.at,
            revertAt: null,
        }
    )));
    store.undoLog = store.undoLog.filter((item) => !isAction(item));
    notify();
    return history;
}

// The revert links whose revert ran within the first `limit` commands; a later revert has not
// happened yet, so its action stays undoable.
function revertsRanBy(links, limit)
{
    return links.filter((link) => link.revertAt !== null && link.revertAt <= limit);
}

// The command counts of the reverted actions and of the commands that reverted them.
function revertedAts()
{
    return store.revertedActions.flatMap((link) => [link.at, link.revertAt]);
}

/** Notes the command count the revert of an action ran at, once the game has answered. */
export function RecordRevertRan(actionAt, revertAt)
{
    const link = store.revertedActions.find((entry) => (
        entry.at === actionAt && entry.revertAt === null
    ));
    if (link)
    {
        link.revertAt = revertAt;
    }
}

/** Sends the change that takes one value edit of the history back, as settled. */
export function SendUndo({ reverts, ...change })
{
    const refusal = send([
        {
            ...change,
            value: change.before,
            before: change.value,
        },
    ], { reverts });
    if (refusal)
    {
        warnNotSent([change], refusal);
    }
}

/** Forgets the acted changes without taking them back (Keep). */
export function ForgetActed()
{
    store.keptActionAts.push(...store.undoLog.filter(isAction).map((item) => item.at));
    store.undoLog = store.undoLog.filter((item) => !isAction(item));
    notify();
}

/** The command counts of the actions Keep settled, saved with a replay so a load leaves them. */
export function KeptActions()
{
    return [...store.keptActionAts];
}

/** The actions Revert all took back with the command each revert ran at, saved with a replay. */
export function RevertedActions()
{
    return structuredClone(store.revertedActions);
}

/** The live edits so far, each with the number of commands that had run when it was made. */
export function LiveJournal()
{
    return structuredClone(store.journal);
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
    store.undoLog = store.undoLog.filter((item) => !isAction(item) || item.at <= target);
    store.keptActionAts = store.keptActionAts.filter((at) => at <= target);
    store.revertedActions = revertsRanBy(store.revertedActions, target);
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
    submitValueChange(defChange({
        registry,
        id,
        path,
        value,
        before,
    }));
}

/** The definition fields changed in this fight and not yet kept. */
export function DefValues()
{
    return valueMarks().defs;
}

/** True when this definition field was changed from Studio and not yet kept. */
export function IsDefValue(registry, id, path)
{
    return valueMarks().defs.some((mark) =>
        DefKey(mark) === DefKey({
            registry,
            id,
            path,
        })
    );
}
