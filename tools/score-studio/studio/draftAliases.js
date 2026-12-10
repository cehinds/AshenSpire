// Moves Game rules drafts saved under an old balance path to the keyed path they live at now.
import { FetchKeyText, KeyedPathOf, LoadSettingsMap } from '../contentEditor/settingsAlias.js';

function sorted(value)
{
    if (Array.isArray(value))
    {
        return value.map(sorted);
    }
    if (value === null || typeof value !== 'object')
    {
        return value;
    }
    return Object.fromEntries(
        Object.keys(value).sort().map((key) => [key, sorted(value[key])]),
    );
}

function sameJson(first, second)
{
    try
    {
        return JSON.stringify(sorted(JSON.parse(first)))
            === JSON.stringify(sorted(JSON.parse(second)));
    }
    catch
    {
        return false;
    }
}

// The base the moved draft is checked against: today's key text when the draft started from
// the same value, else the old base, so a real change on disk still shows as a conflict.
async function movedBase(
    keyedPath,
    oldBase,
    readCurrent,
)
{
    const current = await readCurrent(keyedPath);
    return current !== null && oldBase !== undefined && sameJson(oldBase, current)
        ? current
        : oldBase;
}

/**
 * Moves every draft keyed by an old balance path to its keyed path, in place. A keyed draft
 * already there wins and the old one stays. Resolves to how many drafts moved.
 * @param {Record<string, string>} content
 * @param {Record<string, string>} bases
 * @param {{ map?: object, readCurrent?: (path: string) => Promise<string | null> }} [sources]
 * @returns {Promise<number>}
 */
export async function MoveOldDrafts(
    content,
    bases,
    sources = {},
)
{
    const map = sources.map ?? await LoadSettingsMap();
    const readCurrent = sources.readCurrent ?? FetchKeyText;
    let moved = 0;
    for (const path of Object.keys(content))
    {
        const keyed = KeyedPathOf(path, map);
        if (keyed === path || Object.hasOwn(content, keyed))
        {
            continue;
        }
        content[keyed] = content[path];
        bases[keyed] = await movedBase(
            keyed,
            bases[path],
            readCurrent,
        );
        delete content[path];
        delete bases[path];
        moved += 1;
    }
    return moved;
}
