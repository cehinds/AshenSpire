// The class cards the open project's starter deck names, read from its own content so the
// inspector counts a project class's passive card the way the fight does.
import words from './characterClassCard.json' with { type: 'json' };
import { ContentPathEnding } from '../../projectContentPaths.js';
import { state } from '../../studioState.js';

function openProjectJson(ending)
{
    const path = ContentPathEnding(state.gameContent, ending);
    if (!path)
    {
        return undefined;
    }
    try
    {
        return JSON.parse(state.gameContent[path]);
    }
    catch
    {
        return undefined;
    }
}

function rowsById(ending)
{
    const rows = openProjectJson(ending);

    return Array.isArray(rows)
        ? new Map(rows.map((row) => [row.source?.id ?? row.id, row]))
        : undefined;
}

/** Class id to class card id for the open project; undefined when it has no starter deck. */
export function OpenProjectClassSpecials()
{
    return openProjectJson(words.starterDeckEnding)?.[words.specialsKey];
}

/** One relic or gear row of the open project, or undefined; kind is relics or gear. */
export function OpenProjectCarrier(kind, id)
{
    return rowsById(words.carrierEndings[kind])?.get(id);
}
