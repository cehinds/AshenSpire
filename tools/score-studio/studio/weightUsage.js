// Which scoring weights nothing uses, from a deep scan of the cards and items. Pure: callers pass
// the entities. Settings come from weightUsage.json.
import usageConfig from './weightUsage.json' with { type: 'json' };

const TEXT_TYPE = 'string';
const OBJECT_TYPE = 'object';

function ownerName(entity, settings)
{
    for (const field of settings.nameFields)
    {
        if (typeof entity[field] === TEXT_TYPE)
        {
            return entity[field];
        }
    }
    return '';
}

function addWord(index, word, owner)
{
    if (!index.has(word))
    {
        index.set(word, new Set());
    }
    index.get(word).add(owner);
}

function scan(node, index, owner)
{
    if (typeof node === TEXT_TYPE)
    {
        addWord(index, node, owner);
        return;
    }
    if (!node || typeof node !== OBJECT_TYPE)
    {
        return;
    }
    for (const [key, child] of Object.entries(node))
    {
        if (!Array.isArray(node))
        {
            addWord(index, key, owner);
        }
        scan(child, index, owner);
    }
}

/** Word to owners: every text and key inside the entities, with the names of those holding it. */
export function BuildUsageIndex(entities, settings = usageConfig)
{
    const index = new Map();
    for (const entity of entities)
    {
        scan(entity, index, ownerName(entity, settings));
    }
    return index;
}

function terms(group, id, settings)
{
    const list = [id];
    const loose = settings.looseGroups.includes(group);
    const tail = id.split(settings.tagSeparator)[1];
    if (loose && tail)
    {
        list.push(tail);
    }
    return list;
}

/** True when the scorer or generator reads this key by name, so it can never be removed. */
export function IsEngineRead(
    group,
    id,
    scoring = null,
    settings = usageConfig,
)
{
    const named = Boolean(settings.engineReads[group]?.includes(id));
    const cardModel = scoring?.cardModel || {};
    const tagRead = group === settings.tagGroup
        && settings.engineTagFields.some(field => cardModel[field] === id);
    return settings.engineGroups.includes(group) || named || tagRead;
}

/** True when a weight may be removed: nothing reads it and no card or item holds it. */
export function CanRemoveWeight(
    index,
    group,
    id,
    scoring = null,
    settings = usageConfig,
)
{
    return IsRemovableGroup(group, settings)
        && !IsEngineRead(group, id, scoring, settings)
        && !WeightUses(index, group, id, scoring, settings).used;
}

/** { used, names, engine } for one weight: the entities that hold its key. */
export function WeightUses(
    index,
    group,
    id,
    scoring = null,
    settings = usageConfig,
)
{
    if (IsEngineRead(group, id, scoring, settings))
    {
        return {
            used: true,
            names: [],
            engine: true,
        };
    }
    const owners = new Set();
    for (const term of terms(group, id, settings))
    {
        for (const owner of index.get(term) || [])
        {
            owners.add(owner);
        }
    }
    return {
        used: owners.size > 0,
        names: [...owners],
        engine: false,
    };
}

/** True for a group whose rows can be removed or added. */
export function IsRemovableGroup(group, settings = usageConfig)
{
    return settings.removableGroups.includes(group);
}

function valuesAt(node, parts, settings, out)
{
    if (!parts.length)
    {
        if (typeof node === TEXT_TYPE)
        {
            out.add(node);
        }
        return;
    }
    const [head, ...rest] = parts;
    if (head === settings.listMarker)
    {
        for (const item of Array.isArray(node) ? node : [])
        {
            valuesAt(item, rest, settings, out);
        }
        return;
    }
    if (node && typeof node === OBJECT_TYPE)
    {
        valuesAt(node[head], rest, settings, out);
    }
}

function splitPath(path, settings)
{
    return path
        .split(settings.pathSeparator)
        .flatMap(part => part.endsWith(settings.listMarker)
            ? [part.slice(0, -settings.listMarker.length), settings.listMarker]
            : [part]
        )
        .filter(Boolean);
}

/** The ids the game names for a group that the scoring has no weight for yet, sorted. */
export function UnweightedCandidates(entities, group, scoring, settings = usageConfig)
{
    const found = new Set();
    for (const path of settings.candidatePaths[group] || [])
    {
        const parts = splitPath(path, settings);
        for (const entity of entities)
        {
            valuesAt(entity, parts, settings, found);
        }
    }
    const weighted = scoring[group] || {};
    return [...found].filter(id => !Object.hasOwn(weighted, id)).sort();
}
