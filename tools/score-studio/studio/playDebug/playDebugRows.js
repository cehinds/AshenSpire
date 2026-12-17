// The game's debug messages as Output lines: a category chip, a one-line summary from Studio's
// words, and the raw payload as the line's expandable detail. It draws nothing and holds no state.
import config from './playDebug.json' with { type: 'json' };
import debugActions from '../../../../src/engine/debugActions.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';

const ROWS_ROOT = 'workspaceHosted.debug.rows';
const NOTES_ROOT = 'workspaceHosted.debug.notes';
const NO_FIELDS = '';
const FIRST_FIELD = 0;
const NO_ITEMS = 0;
const { levels, summary } = config;
const valueTypes = new Set(summary.valueTypes);
const skipKeys = new Set(summary.skipKeys);

function fieldText(key, value)
{
    return StudioText(`${ROWS_ROOT}.field`, {
        key,
        value,
    });
}

function rankOf(key)
{
    const place = summary.firstKeys.indexOf(key);
    return place < NO_ITEMS
        ? summary.firstKeys.length
        : place;
}

function firstKeysFirst(entries)
{
    return [...entries].sort(([left], [right]) => rankOf(left) - rankOf(right));
}

function fieldsOf(record)
{
    return firstKeysFirst(Object.entries(record ?? {}))
        .filter(([key, value]) => !skipKeys.has(key) && valueTypes.has(typeof value))
        .slice(FIRST_FIELD, summary.maxFields)
        .map(([key, value]) => fieldText(key, value))
        .join(NO_FIELDS);
}

function detailOf(payload)
{
    return JSON.stringify(payload, null, config.detailIndent);
}

function baseEntry(level, message, detail, time)
{
    return {
        level,
        source: config.source,
        message,
        detail,
        time,
        unique: true,
    };
}

/** The chip an event belongs to, by the words of its type. */
export function LevelOfEvent(event)
{
    const type = String(event?.type ?? NO_FIELDS).toLowerCase();
    const rule = config.categories.find(
        (category) => category.contains.some((word) => type.includes(word)),
    );
    return rule?.level ?? levels.event;
}

/** One Output line for an engine event. */
export function EventEntry(event, time)
{
    const message = StudioText(`${ROWS_ROOT}.event`, {
        type: event?.type,
        fields: fieldsOf(event),
    });
    return baseEntry(LevelOfEvent(event), message, detailOf(event), time);
}

/** The Output lines of a command message: its row, or nothing for housekeeping. */
export function CommandEntries(payload, time)
{
    if (payload.housekeeping && !config.showHousekeeping)
    {
        return [];
    }
    if (payload.intent?.type === debugActions.intentType && !payload.error)
    {
        const message = StudioText(`${ROWS_ROOT}.debugAction`, {
            action: payload.intent.action,
            fields: fieldsOf(payload.intent.args),
        });
        return [baseEntry(levels.command, message, detailOf(payload), time)];
    }
    const words = {
        type: payload.intent?.type,
        fields: fieldsOf(payload.intent),
        error: payload.error,
    };
    const key = payload.error
        ? 'failed'
        : 'command';
    const message = StudioText(`${ROWS_ROOT}.${key}`, words);
    return [baseEntry(levels.command, message, detailOf(payload), time)];
}

/** The Output line of a command the debugger held. */
export function HeldEntry(payload, time)
{
    const message = StudioText(`${ROWS_ROOT}.held`, {
        type: payload.intent?.type,
        fields: fieldsOf(payload.intent),
    });
    return baseEntry(levels.command, message, detailOf(payload), time);
}

/** The Output lines of an events message, one per event. */
export function EventEntries(payload, time)
{
    const events = payload.events ?? [];
    return events.length > NO_ITEMS
        ? events.map((event) => EventEntry(event, time))
        : [];
}

/** A plain note about the debugger itself (connected, paused, running…). */
export function NoteEntry(noteId, time)
{
    return {
        level: levels.info,
        source: config.source,
        message: StudioText(`${NOTES_ROOT}.${noteId}`),
        time,
        unique: true,
    };
}

/** The words of a cause: "← caused by event damageDealt". */
export function CauseText(parent)
{
    return StudioText(`${ROWS_ROOT}.causedBy`, parent);
}

/** The Output line of a held command the fight's end dropped. */
export function DroppedEntry(payload, time)
{
    const message = StudioText(`${ROWS_ROOT}.dropped`, { type: payload.intent?.type });
    return baseEntry(levels.command, message, detailOf(payload), time);
}
