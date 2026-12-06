// The saved replays of this Studio: one record each (name, notes, the fight's seed and setup, the
// commands and the digest of each command's events), kept in the browser per project and moved
// in and out as a file. A replay is data: nothing in it names a card or an enemy.
import config from './playWatch.json' with { type: 'json' };
import {
    ReadStoredJson,
    WriteStoredJson,
} from '../studioEnv.js';
import { ReplayWords } from './playWatchWords.js';
import { ScopedKey } from './playWatchScope.js';

const { replay } = config;
const STORAGE_KEY = ScopedKey(config.storage.replays);
const NO_REPLAYS = [];
const NO_LINES = [];
const NO_TEXT = '';
const LINE_BREAK = '\n';
const FIRST = 0;
const listeners = new Set();
let records = null;
let nextNumber = 1;

function ensureLoaded()
{
    if (records === null)
    {
        const stored = ReadStoredJson(STORAGE_KEY, NO_REPLAYS);
        records = Array.isArray(stored)
            ? stored
            : [...NO_REPLAYS];
        records.forEach(reserve);
    }
    return records;
}

function reserve(record)
{
    const number = Number(String(record.id).slice(replay.idPrefix.length));
    if (Number.isFinite(number) && number >= nextNumber)
    {
        nextNumber = number + 1;
    }
}

function changed()
{
    WriteStoredJson(STORAGE_KEY, ensureLoaded());
    listeners.forEach((listener) => listener(ensureLoaded()));
}

/** The saved replays, oldest first. */
export function Replays()
{
    return ensureLoaded();
}

/** Calls the listener whenever the replays change; returns the remover. */
export function SubscribeReplays(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** The words a replay needs before it can be kept, or null when it is complete. */
export function ReplayProblem(record)
{
    const isComplete = typeof record?.name === 'string'
        && record.name.trim() !== NO_TEXT
        && typeof record.seed === 'string'
        && Array.isArray(record.commands)
        && record.commands.every((command) => typeof command?.type === 'string');
    return isComplete
        ? null
        : ReplayWords('import.badReplay');
}

function withId(record)
{
    ensureLoaded();
    const id = `${replay.idPrefix}${nextNumber}`;
    nextNumber += 1;
    return {
        ...record,
        id,
    };
}

/** Saves a new replay (an id is made for it) and returns it. */
export function AddReplay(record)
{
    const saved = withId(record);
    ensureLoaded().push(saved);
    changed();
    return saved;
}

/** Changes the name and notes of the replay with this id. */
export function UpdateReplay(id, fields)
{
    const record = ensureLoaded().find((candidate) => candidate.id === id);
    if (record)
    {
        Object.assign(record, fields);
        changed();
    }
}

/** Deletes the replay with this id. */
export function RemoveReplay(id)
{
    records = ensureLoaded().filter((record) => record.id !== id);
    changed();
}

/** The export document of these replays. */
export function ReplaysDocument(list = ensureLoaded())
{
    return {
        schema: replay.schema,
        replays: list,
    };
}

/**
 * Merges the replays of an imported document: a replay with a known name is replaced, the rest are
 * added. Returns { added, replaced, problems }, or null when the document holds no replays.
 */
export function ImportReplays(document)
{
    if (!Array.isArray(document?.replays))
    {
        return null;
    }
    const result = {
        added: FIRST,
        replaced: FIRST,
        problems: [],
    };
    document.replays.forEach((record) =>
    {
        const problem = ReplayProblem(record);
        if (problem)
        {
            result.problems.push(problem);
            return;
        }
        const known = ensureLoaded().find((candidate) => candidate.name === record.name);
        if (known)
        {
            Object.assign(known, record, { id: known.id });
            result.replaced += 1;
            return;
        }
        ensureLoaded().push(withId(record));
        result.added += 1;
    });
    changed();
    return result;
}

/** A replay as text for feedback: a heading, its notes, then the record as JSON. */
export function ReplayAsText(record)
{
    const lines = [
        ReplayWords('feedbackHead', { name: record.name }),
        ...(record.notes
            ? [ReplayWords('feedbackNotes', { notes: record.notes })]
            : NO_LINES),
        ReplayWords('feedbackText', {
            seed: record.seed,
            count: record.commands.length,
        }),
        JSON.stringify(record, null, replay.indent),
    ];
    return lines.join(LINE_BREAK);
}
