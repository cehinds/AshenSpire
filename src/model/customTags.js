// Custom composite tags: one tag id that bundles member tags and effect objects.
// ExpandCustomTags runs during card resolution so combat, face text, and CP see the same card.
import { balance } from '../content/balance.js';

const expandedDefs = new WeakSet();
let studioCustomTagsOverride = null;

/** Active custom-tag config: Studio's live draft when set, else the shipped balance table. */
export function ActiveCustomTags(config = null)
{
    if (config && Array.isArray(config.tags))
    {
        return config;
    }
    if (studioCustomTagsOverride && Array.isArray(studioCustomTagsOverride.tags))
    {
        return studioCustomTagsOverride;
    }
    return balance.customTags || { tags: [] };
}

/** Updates the live custom-tag config in Score Studio without mutating the shipped table. */
export function SetActiveCustomTags(config)
{
    studioCustomTagsOverride = config && Array.isArray(config.tags)
        ? config
        : null;
}

function customTagMap(config)
{
    const tags = ActiveCustomTags(config)?.tags || [];
    if (!tags.length)
    {
        return null;
    }
    return new Map(tags.filter(entry => entry && entry.id).map(entry => [
        entry.id,
        entry,
    ]));
}

function collectExpansion(
    tagIds,
    byId,
    seen,
    extraTags,
    extraEffects,
    extraTriggers,
)
{
    for (const tagId of tagIds)
    {
        const entry = byId.get(tagId);
        if (!entry || seen.has(tagId))
        {
            continue;
        }
        seen.add(tagId);
        const members = Array.isArray(entry.members)
            ? entry.members
            : [];
        for (const member of members)
        {
            extraTags.push(member);
        }
        extraTriggers.push(...structuredClone(entry.triggers || []));
        for (const effect of entry.effects || [])
        {
            if (effect && typeof effect === 'object')
            {
                extraEffects.push(structuredClone(effect));
            }
        }
        if (members.length)
        {
            collectExpansion(
                members,
                byId,
                seen,
                extraTags,
                extraEffects,
                extraTriggers,
            );
        }
    }
}

function appendUnique(list, extras)
{
    const result = [...list];
    const present = new Set(result);
    for (const item of extras)
    {
        if (!present.has(item))
        {
            present.add(item);
            result.push(item);
        }
    }
    return result;
}

/** Expands any custom composite tags on def into their member tags and appended effects. */
export function ExpandCustomTags(def, config = null)
{
    if (!def || expandedDefs.has(def))
    {
        return def;
    }
    const byId = customTagMap(config);
    if (!byId)
    {
        return def;
    }
    const sourceTags = [
        ...(Array.isArray(def.tags) ? def.tags : []),
        ...(Array.isArray(def.cardTags) ? def.cardTags : []),
    ];
    if (!sourceTags.some(tagId => byId.has(tagId)))
    {
        return def;
    }
    const extraTags = [];
    const extraEffects = [];
    const extraTriggers = [];
    collectExpansion(
        sourceTags,
        byId,
        new Set(),
        extraTags,
        extraEffects,
        extraTriggers,
    );
    const expanded = {
        ...def,
        tags: appendUnique(Array.isArray(def.tags) ? def.tags : [], extraTags),
        ...(Array.isArray(def.cardTags)
            ? { cardTags: appendUnique(def.cardTags, extraTags) }
            : {}),
        effects: [
            ...(Array.isArray(def.effects) ? def.effects : []),
            ...extraEffects,
        ],
        ...(extraTriggers.length
            ? { triggers: [...(def.triggers || []), ...extraTriggers] }
            : {}),
    };
    expandedDefs.add(expanded);
    return expanded;
}
