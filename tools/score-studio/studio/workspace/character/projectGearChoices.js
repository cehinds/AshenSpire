// The gear a project drafted (its weapons, outfits and relics files), shaped like the built
// catalogue's pieces so the Loadout pickers list it beside the stock gear.
import config from './projectGearChoices.json' with { type: 'json' };
import { ParseCsvTable } from '../../../contentEditor/csvText.js';
import { state } from '../../studioState.js';

const NO_ROWS = [];

function draftedText(pathEnd)
{
    const drafts = state.gameContent || {};
    const path = Object.keys(drafts).find((candidate) => candidate.endsWith(pathEnd));
    const text = path
        ? drafts[path]
        : null;
    return typeof text === 'string'
        ? text
        : null;
}

function csvRecords(pathEnd)
{
    const text = draftedText(pathEnd);
    if (!text)
    {
        return NO_ROWS;
    }
    const { columns, rows } = ParseCsvTable(text);
    return rows.map((cells) => Object.fromEntries(columns.map((column, index) => [
        column,
        cells[index] ?? '',
    ])));
}

function jsonRecords(pathEnd)
{
    const text = draftedText(pathEnd);
    if (!text)
    {
        return NO_ROWS;
    }
    try
    {
        const parsed = JSON.parse(text);
        return Array.isArray(parsed)
            ? parsed
            : NO_ROWS;
    }
    catch
    {
        return NO_ROWS;
    }
}

/** The drafted weapons as { id, name, grip }. */
export function ProjectArmaments()
{
    const { pathEnd, idColumn, nameColumn, badgeColumn } = config.weapons;
    return csvRecords(pathEnd)
        .filter((row) => row[idColumn])
        .map((row) => (
            {
                id: row[idColumn],
                name: row[nameColumn],
                grip: row[badgeColumn],
            }
        ));
}

/** The drafted armour as { id, name, classId }. */
export function ProjectArmour()
{
    const { pathEnd, idColumn, nameColumn, classColumn } = config.armour;
    return csvRecords(pathEnd)
        .filter((row) => row[idColumn])
        .map((row) => (
            {
                id: row[idColumn],
                name: row[nameColumn],
                classId: row[classColumn],
            }
        ));
}

/** The drafted relics as { id, name, rarity }. */
export function ProjectRelics()
{
    const { pathEnd, idKey, nameKey, badgeKey } = config.relics;
    return jsonRecords(pathEnd)
        .filter((row) => row?.[idKey])
        .map((row) => (
            {
                id: row[idKey],
                name: row[nameKey],
                rarity: row[badgeKey],
            }
        ));
}

/** The pieces whose id the built list lacks, after the built ones. */
export function WithProjectPieces(built, project)
{
    const known = new Set(built.map((piece) => piece.id));
    return [
        ...built,
        ...project.filter((piece) => !known.has(piece.id)),
    ];
}
