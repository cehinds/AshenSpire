// Each card section keeps its own history of the card keys it edits: Undo steps the section back,
// Apply keeps its state as the saved one. Pure data (no DOM), so a test can drive it with cards.
import tools from '../config/sectionTools.json' with { type: 'json' };

const { memory: memoryConfig } = tools;
const memories = new Map();
const derivedReaders = new Map();
const NO_ENTRIES = 0;
const LAST_ENTRY = -1;

function memoryKey(sectionId, cardId)
{
    return `${sectionId}|${cardId}`;
}

/** How a derived value (config memory.derived) is read from a card; the page sets these. */
export function SetSectionDerivedReader(name, reader)
{
    if (reader)
    {
        derivedReaders.set(name, reader);
        return;
    }
    derivedReaders.delete(name);
}

/** The card keys the section edits, as JSON text (a key the card lacks is left out). */
export function SliceOf(sectionId, def)
{
    const slice = {};
    for (const key of memoryConfig.keys[sectionId] ?? [])
    {
        if (def?.[key] !== undefined)
        {
            slice[key] = def[key];
        }
    }
    for (const name of memoryConfig.derived[sectionId] ?? [])
    {
        const read = derivedReaders.get(name);
        if (def && read)
        {
            slice[`${memoryConfig.derivedPrefix}${name}`] = read(def);
        }
    }
    return JSON.stringify(slice);
}

/**
 * The section's memory for the card; a change since the last look joins its history. With a
 * revision (Studio's history count), a change that happened with no recorded edit (the card
 * settling after it loads) is taken as the starting state, not as the person's change.
 */
export function TrackSection(sectionId, def, revision)
{
    const now = SliceOf(sectionId, def);
    const key = memoryKey(sectionId, def.id);
    if (!memories.has(key))
    {
        memories.set(key, {
            saved: now,
            last: now,
            history: [],
            revision,
        });
    }
    const memory = memories.get(key);
    const settled = revision !== undefined && revision === memory.revision;
    memory.revision = revision;
    if (memory.last !== now && settled)
    {
        const wasKept = memory.saved === memory.last;
        memory.last = now;
        memory.saved = wasKept
            ? now
            : memory.saved;
    }
    else if (memory.last !== now)
    {
        memory.history = [...memory.history, memory.last].slice(-memoryConfig.historyMax);
        memory.last = now;
    }
    return memory;
}

/** True while the section differs from its saved (applied) state. */
export function SectionChanged(memory)
{
    return memory.saved !== memory.last;
}

/** The keys whose values differ between the saved state and now. */
export function ChangedKeys(memory)
{
    const saved = JSON.parse(memory.saved);
    const last = JSON.parse(memory.last);
    const keys = new Set([...Object.keys(saved), ...Object.keys(last)]);
    return [...keys].filter((key) => JSON.stringify(saved[key]) !== JSON.stringify(last[key]));
}

/**
 * Steps the section back: returns the slice text to put on the card (the last one before this
 * change, or the saved one), or null when the section is where it was saved.
 */
export function StepBack(memory)
{
    if (!SectionChanged(memory))
    {
        return null;
    }
    const previous = memory.history.length > NO_ENTRIES
        ? memory.history[memory.history.length + LAST_ENTRY]
        : memory.saved;
    memory.history = memory.history.slice(NO_ENTRIES, LAST_ENTRY);
    memory.last = previous;
    return previous;
}

/** Keeps the section's state as saved and drops its history. */
export function KeepSection(memory)
{
    memory.saved = memory.last;
    memory.history = [];
}

/** Drops every change since the last Apply: returns the saved slice text to put on the card. */
export function BackToSaved(memory)
{
    memory.last = memory.saved;
    memory.history = [];
    return memory.saved;
}

/** Test seam: forget every section's memory. */
export function ForgetSectionMemory()
{
    memories.clear();
}
