// What a live edit is, as pure functions: which paths of a record changed, when each can apply
// to the running fight, and what the Playtest bar counts. The rules are liveTiming.json.
import config from './liveTiming.json' with { type: 'json' };

const { timings, applyKinds, rules } = config;
const NO_PATH = '';
const ONE_STEP = 1;
const NONE = 0;
const NO_ITEMS = [];
const BEFORE_ANY_COMMAND = -1;
const supported = new Set(applyKinds.list);

function RecordKey(record, id)
{
    return `${record}:${id}`;
}

function isPlain(value)
{
    return value !== null && typeof value === 'object';
}

function childKeys(before, after)
{
    return [...new Set([
        ...Object.keys(
            isPlain(before)
                ? before
                : {},
        ),
        ...Object.keys(
            isPlain(after)
                ? after
                : {},
        ),
    ])].filter((key) => !key.startsWith(config.ignoreKeyPrefix));
}

function joined(prefix, key)
{
    return prefix === NO_PATH
        ? key
        : `${prefix}${config.pathSeparator}${key}`;
}

/** The dotted paths where two records differ, at the deepest level (an array item by index). */
export function ChangedPaths(before, after, prefix = NO_PATH)
{
    if (!isPlain(before) || !isPlain(after))
    {
        return JSON.stringify(before) === JSON.stringify(after)
            ? NO_ITEMS
            : [prefix];
    }
    return childKeys(before, after).flatMap((key) =>
        ChangedPaths(
            before[key],
            after[key],
            joined(prefix, key),
        )
    );
}

function escaped(text)
{
    return text.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

function matches(pattern, path)
{
    const source = pattern.split(config.wildcard).map(escaped).join('.*');
    return new RegExp(`^${source}$`).test(path);
}

/** When the field can apply: the first rule that names it, else the default (restart). */
export function TimingOf(kind, path)
{
    const rule = rules.find((entry) => entry.kind === kind && matches(entry.field, path));
    const timing = rule?.timing ?? timings.default;
    return kind === 'live' || supported.has(kind) || timing === timings.default
        ? timing
        : timings.default;
}

/** The hardest timing of a list: restart over nextUse over now. */
export function WorstTiming(list)
{
    const rank = (timing) => timings.order.indexOf(timing);
    return list.reduce(
        (worst, timing) => (rank(timing) > rank(worst)
            ? timing
            : worst),
        timings.order[NONE],
    );
}

/** The timing of a record change: the hardest of its changed paths. */
export function ChangeTiming(kind, paths)
{
    return WorstTiming(paths.map((path) => TimingOf(kind, path)));
}

/** How many changes apply to the fight and how many need a restart. */
export function CountChanges(changes)
{
    const restart = changes.filter((change) => change.timing === timings.default).length;
    return {
        total: changes.length,
        applied: changes.length - restart,
        restart,
    };
}

/** The Inspector field ids a record's changed paths light, by the fieldMarks table. */
export function MarkedFields(kind, paths)
{
    const marks = config.fieldMarks[kind] ?? {};
    return Object.entries(marks)
        .filter(([field, keys]) => keys.some((key) => paths.some((path) =>
            path === key
            || path.startsWith(`${key}${config.pathSeparator}`)
        )))
        .map(([field]) => field);
}

/**
 * What a rewind to the point after `target` commands keeps of the journal of live edits: the
 * edits made up to it, in order, and the record each changed record holds there (the last one
 * written). Edits made after it are dropped.
 */
export function RewindJournal(journal, target, recordKind)
{
    const kept = journal.filter((entry) => entry.at <= target);
    const records = new Map();
    kept.forEach((entry) =>
        entry.changes
            .filter((change) => change.kind === recordKind)
            .forEach((change) => records.set(RecordKey(change.record, change.id), change.value))
    );
    return {
        kept,
        records,
    };
}

/** The paths of the live values a journal sets. */
export function LivePaths(journal, liveKind)
{
    return new Set(
        journal
            .flatMap((entry) => entry.changes)
            .filter((change) => change.kind === liveKind)
            .map((change) => change.path),
    );
}

/**
 * True when stepping back from `recorded` commands would land before the command count at which
 * Keep last wrote the edits: the fight cannot be rebuilt as it was, since the game loads what was
 * deployed and the journal began again at the Keep.
 */
export function StepBackBlockedByKeep(recorded, keptAt)
{
    return recorded - ONE_STEP < keptAt;
}

/**
 * The record changes that bring a game whose records hold every edit of the journal back to the
 * records as they were after `index` commands: each edited record gets its last value up to there,
 * else its baseline. `baselineOf(kind, id)` gives a record's baseline or null.
 */
export function StatePatchAt(journal, index, recordKind, baselineOf)
{
    const latest = new Map();
    const edited = new Map();
    journal.forEach((entry) =>
        entry.changes
            .filter((change) => change.kind === recordKind)
            .forEach((change) =>
            {
                const key = RecordKey(change.record, change.id);
                edited.set(key, change);
                if (entry.at <= index)
                {
                    latest.set(key, change.value);
                }
            })
    );
    return [...edited.entries()].flatMap(([key, change]) =>
    {
        const value = latest.get(key) ?? baselineOf(change.record, change.id);
        return value
            ? [
                {
                    kind: recordKind,
                    record: change.record,
                    id: change.id,
                    value,
                },
            ]
            : [];
    });
}

/** The key of one definition field: its registry, id and path. */
export function DefKey(change)
{
    return `${change.registry}:${change.id}:${change.path}`;
}

/** The keys of the definition fields a journal changes. */
export function DefKeys(journal, defKind)
{
    return new Set(
        journal
            .flatMap((entry) => entry.changes)
            .filter((change) => change.kind === defKind)
            .map(DefKey),
    );
}

/**
 * The definition changes that bring a game whose definitions hold every edit of the journal back
 * to what they were after `index` commands: each field gets its last value up to there, else the
 * value it had before its first edit (a change carries it as `before`).
 */
export function DefPatchAt(journal, index, defKind)
{
    const latest = new Map();
    const first = new Map();
    journal.forEach((entry) =>
        entry.changes
            .filter((change) => change.kind === defKind)
            .forEach((change) =>
            {
                const key = DefKey(change);
                if (!first.has(key))
                {
                    first.set(key, change);
                }
                if (entry.at <= index)
                {
                    latest.set(key, change.value);
                }
            })
    );
    return [...first.entries()].map(([key, change]) => (
        {
            kind: defKind,
            registry: change.registry,
            id: change.id,
            path: change.path,
            value: latest.has(key)
                ? latest.get(key)
                : change.before,
        }
    ));
}

/**
 * The patches that put a game's records and definitions as they were after `index` commands: the
 * one function a checkpoint rewind and the start of a replay both use. `kinds` is the protocol's
 * patch kinds; `baselineOf(record, id)` gives a record's value as the fight began, or null.
 */
export function LeadPatches(journal, index, kinds, baselineOf)
{
    return [
        ...StatePatchAt(journal, index, kinds.record, baselineOf),
        ...DefPatchAt(journal, index, kinds.def),
    ];
}

/**
 * What the fight must be built with for a replay: every edited record and definition at its value
 * before any command, plus the carried baselines. Every journal edit, one made at command 0 too,
 * applies after the fight arrives, at its recorded position.
 */
export function StartPatches(journal, baselines, kinds)
{
    const lead = LeadPatches(journal, BEFORE_ANY_COMMAND, kinds, BaselineLookup(baselines));
    return [...lead, ...CarriedBaselinePatches(baselines, lead, kinds)];
}

/**
 * The undo items (journal entries and tracked actions) in the order they happened: by the number
 * of commands that had run, then the game's edit sequence. An action has no sequence, so it comes
 * after the edits made at the same point. Pure; keeps the order of items that tie.
 */
export function InUndoOrder(items)
{
    const sequenceOf = (item) => item.sequence ?? Infinity;
    return [...items].sort((first, second) => (
        first.at - second.at || (sequenceOf(first) - sequenceOf(second) || NONE)
    ));
}

/** Each record a journal edits with its value as the fight began, for a replay to carry. */
export function BaselinesOf(journal, recordKind, baselineOf)
{
    const seen = new Map();
    journal.forEach((entry) =>
        entry.changes
            .filter((change) => change.kind === recordKind)
            .forEach((change) => seen.set(RecordKey(change.record, change.id), change))
    );
    return [...seen.values()].flatMap((change) =>
    {
        const value = baselineOf(change.record, change.id);
        return value
            ? [
                {
                    record: change.record,
                    id: change.id,
                    value,
                },
            ]
            : [];
    });
}

/**
 * The record patches that put every record a replay carries back to its fight-start value, apart
 * from those the lead patches already set. A card the journal never mentions (a replay shortened to
 * before its edit) still needs its original, or the game's edited copy would play.
 */
export function CarriedBaselinePatches(baselines, lead, kinds)
{
    const covered = new Set(lead.map((patchChange) => patchKey(patchChange)));
    return (baselines ?? [])
        .map((entry) => baselinePatch(entry, kinds))
        .filter((patchChange) => !covered.has(patchKey(patchChange)));
}

// A def baseline names its registry and field; a record baseline names its record kind.
export function IsDefBaseline(entry)
{
    return entry.registry !== undefined;
}

function baselinePatch(entry, kinds)
{
    return IsDefBaseline(entry)
        ? {
            kind: kinds.def,
            registry: entry.registry,
            id: entry.id,
            path: entry.path,
            value: entry.value,
        }
        : {
            kind: kinds.record,
            record: entry.record,
            id: entry.id,
            value: entry.value,
        };
}

function patchKey(patchChange)
{
    return patchChange.registry === undefined
        ? RecordKey(patchChange.record, patchChange.id)
        : DefKey(patchChange);
}

/** The key one baseline is kept under: a record's kind and id, or a def field's path too. */
export function BaselineKey(entry)
{
    return IsDefBaseline(entry)
        ? DefKey(entry)
        : RecordKey(entry.record, entry.id);
}

/** A lookup over the baselines a replay carries, in the shape `baselineOf` takes. */
export function BaselineLookup(baselines)
{
    const byKey = new Map(
        (baselines ?? []).filter((entry) => !IsDefBaseline(entry)).map((
            entry,
        ) => [RecordKey(entry.record, entry.id), entry.value]),
    );
    return (record, id) => byKey.get(RecordKey(record, id)) ?? null;
}
