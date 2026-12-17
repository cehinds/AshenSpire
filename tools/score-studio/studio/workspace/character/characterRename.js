// Renaming a project-authored character's id: checks the new id, then moves the record and every
// project list that names it (the id rules are in characterConfig.json, idRules).
import config from './characterConfig.json' with { type: 'json' };
import { state } from '../../studioState.js';
import { PushHistory } from '../../history.js';
import { SaveDraft } from '../../draft.js';
import { SyncAllViews } from '../../views.js';
import { BuiltinRecordsOf } from '../kinds/kindRecords.js';

const {
    idRules,
    kindId: KIND_ID,
} = config;
const validId = new RegExp(idRules.validPattern);

/** Why a character id cannot be renamed, as a text key name, or null when it can. */
export function RenameProblem(oldId, newId)
{
    const stock = BuiltinRecordsOf(KIND_ID).some((row) => row.id === oldId);
    if (stock)
    {
        return config.idRules.problems.locked;
    }
    if (!validId.test(newId))
    {
        return idRules.problems.invalid;
    }
    const taken = [
        ...BuiltinRecordsOf(KIND_ID).map((row) => row.id),
        ...(state.characterOverrides ?? []).map((row) => row.id),
    ];
    return newId !== oldId && taken.includes(newId)
        ? idRules.problems.taken
        : null;
}

/**
 * Moves a record to a new id and updates the project lists that name it.
 * @param {object} record The character record.
 * @param {string} newId The new id.
 * @returns {void}
 */
export function MoveCharacterId(record, newId)
{
    const oldId = record.id;
    record.id = newId;
    if (record.presentation?.art === oldId)
    {
        record.presentation.art = newId;
    }
    renameReferences(oldId, newId);
}

function renameReferences(oldId, newId)
{
    for (const reference of idRules.renameReferences)
    {
        for (const row of state[reference.collection] ?? [])
        {
            if (row[reference.field] === oldId)
            {
                row[reference.field] = newId;
            }
        }
    }
}

/**
 * Renames a custom character's id; returns the problem key name, or null once renamed.
 * @param {string} oldId The current id.
 * @param {string} newId The new id.
 * @returns {string | null} The problem, or null.
 */
export function RenameCharacterId(oldId, newId)
{
    const problem = RenameProblem(oldId, newId);
    const record = (state.characterOverrides ?? []).find((row) => row.id === oldId);
    if (problem || !record || newId === oldId)
    {
        return problem;
    }
    PushHistory();
    MoveCharacterId(record, newId);
    SaveDraft({ autoName: config.flags.no });
    SyncAllViews();
    return null;
}
