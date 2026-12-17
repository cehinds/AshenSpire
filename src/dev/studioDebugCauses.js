// What caused an event, for the debugger's rows: the direct cause, and the nearest cause that has
// a row of its own (a command or an event). It only reads the engine's debug-only cause records.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';
import {
    CauseIdOf,
    CauseRecord,
    CauseTrackingEnabled,
    EnableCauseTracking,
} from '../engine/causeTracking.js';

const { rowKinds, nameKeys } = protocol.causes;
const NO_NAME = '';

/** Turns cause tracking on for `combat` once, so its events carry ids. */
export function EnsureCauseTracking(combat)
{
    if (!CauseTrackingEnabled(combat))
    {
        EnableCauseTracking(combat);
    }
}

function nameOf(record)
{
    const key = nameKeys.find((candidate) => record.label?.[candidate] !== undefined);
    return key
        ? String(record.label[key])
        : NO_NAME;
}

/** The nearest record that has a row of its own in Output: the record itself or a cause above. */
export function RowAncestor(combat, record)
{
    let current = record;
    while (current && !rowKinds.includes(current.kind))
    {
        current = CauseRecord(combat, current.causedBy);
    }
    return current;
}

/** { id, parent: { kind, name }, rowId } for an event, or null when it has no tracked cause. */
export function CauseInfoOf(combat, event)
{
    const id = CauseIdOf(combat, event);
    const record = id === null
        ? null
        : CauseRecord(combat, id);
    const parent = record
        ? CauseRecord(combat, record.causedBy)
        : null;
    if (!parent)
    {
        return null;
    }
    return {
        id,
        parent: {
            kind: parent.kind,
            name: nameOf(parent),
        },
        rowId: RowAncestor(combat, parent)?.id ?? null,
    };
}

function rootIdOf(combat, id)
{
    let record = CauseRecord(combat, id);
    while (record && CauseRecord(combat, record.causedBy))
    {
        record = CauseRecord(combat, record.causedBy);
    }
    return record?.id ?? null;
}

/** The cause id of the command that ran `events`: the root of the first tracked event's chain. */
export function CommandCauseId(combat, events)
{
    const tracked = events
        .map((event) => CauseIdOf(combat, event))
        .find((id) => id !== null);
    return tracked === undefined
        ? null
        : rootIdOf(combat, tracked);
}
