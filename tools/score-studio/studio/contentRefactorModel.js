// Pure bulk content refactor helpers: remaps attributes/statuses and strips disabled ops/tags
// across cards, characters, derived stat rules, and equipment from a plain JSON plan.
import config from './contentRefactor.json' with { type: 'json' };

const STAT_PREFIX = config.statPrefix;
const CHANGE_ATTR_OP = config.ops.changeAttribute;
const APPLY_STATUS_OP = config.ops.applyStatus;
const ZERO = config.zero;
const ONE = config.one;
const TOKEN_OPEN = config.tokenOpen;
const TOKEN_CLOSE = config.tokenClose;

function mapLookup(map, key)
{
    return map && Object.hasOwn(map, key)
        ? map[key]
        : null;
}

function refactorEffectList(effects, plan, stats)
{
    if (!Array.isArray(effects))
    {
        return { list: effects, changed: false };
    }
    const removeOps = new Set(plan.removeOps || []);
    const next = [];
    let changed = false;
    for (const eff of effects)
    {
        if (eff && removeOps.has(eff.op))
        {
            stats.effectsRemoved += ONE;
            changed = true;
            continue;
        }
        let copy = eff;
        if (eff?.op === CHANGE_ATTR_OP)
        {
            const mapped = mapLookup(plan.renameAttributes, eff.attribute);
            if (mapped && mapped !== eff.attribute)
            {
                copy = { ...copy, attribute: mapped };
                stats.attributesRenamed += ONE;
                changed = true;
            }
        }
        if (eff?.op === APPLY_STATUS_OP)
        {
            const mapped = mapLookup(plan.renameStatuses, eff.status);
            if (mapped && mapped !== eff.status)
            {
                copy = { ...copy, status: mapped };
                stats.attributesRenamed += ONE;
                changed = true;
            }
        }
        next.push(copy);
    }
    return { list: changed ? next : effects, changed };
}

function replaceTokens(text, renameMap)
{
    if (!text || !renameMap)
    {
        return text;
    }
    let out = text;
    for (const [from, to] of Object.entries(renameMap))
    {
        if (!from || !to || from === to)
        {
            continue;
        }
        const token = TOKEN_OPEN + from + TOKEN_CLOSE;
        if (out.includes(token))
        {
            out = out.split(token).join(TOKEN_OPEN + to + TOKEN_CLOSE);
        }
    }
    return out;
}

/** Refactors a list of cards (returns cloned updated list and aggregate counts). */
export function RefactorCards(cards, plan = {})
{
    const removeTags = new Set(plan.removeTags || []);
    const stats = {
        changedCards: ZERO,
        effectsRemoved: ZERO,
        attributesRenamed: ZERO,
        tagsRemoved: ZERO,
    };
    const nextCards = (cards || []).map((card) =>
    {
        let copy = card;
        let cardChanged = false;
        const main = refactorEffectList(card?.effects, plan, stats);
        if (main.changed)
        {
            copy = { ...copy, effects: main.list };
            cardChanged = true;
        }
        if (card?.upgrade?.effects)
        {
            const up = refactorEffectList(card.upgrade.effects, plan, stats);
            if (up.changed)
            {
                copy = { ...copy, upgrade: { ...copy.upgrade, effects: up.list } };
                cardChanged = true;
            }
        }
        if (Array.isArray(card?.tags) && removeTags.size)
        {
            const kept = card.tags.filter((tag) => !removeTags.has(tag));
            if (kept.length !== card.tags.length)
            {
                stats.tagsRemoved += card.tags.length - kept.length;
                copy = { ...copy, tags: kept };
                cardChanged = true;
            }
        }
        if (card?.textTemplate)
        {
            const afterAttr = replaceTokens(card.textTemplate, plan.renameAttributes);
            const afterStatus = replaceTokens(afterAttr, plan.renameStatuses);
            if (afterStatus !== card.textTemplate)
            {
                copy = { ...copy, textTemplate: afterStatus };
                cardChanged = true;
            }
        }
        if (cardChanged)
        {
            stats.changedCards += ONE;
        }
        return copy;
    });
    return { cards: nextCards, ...stats };
}

/** Refactors character sheets' stats.attributes and stats.attributePriority from renameAttributes. */
export function RefactorCharacters(characters, plan = {})
{
    const rename = plan.renameAttributes || {};
    let changedCharacters = ZERO;
    const next = (characters || []).map((sheet) =>
    {
        const attrs = sheet?.stats?.attributes;
        const priority = sheet?.stats?.attributePriority;
        let changed = false;
        let nextStats = sheet?.stats;
        if (attrs && Object.keys(rename).length)
        {
            const rebuilt = {};
            for (const [key, value] of Object.entries(attrs))
            {
                const mapped = mapLookup(rename, key) || key;
                if (mapped !== key)
                {
                    changed = true;
                }
                rebuilt[mapped] = (rebuilt[mapped] || ZERO) + (Number(value) || ZERO);
            }
            if (changed)
            {
                nextStats = { ...nextStats, attributes: rebuilt };
            }
        }
        if (Array.isArray(priority) && Object.keys(rename).length)
        {
            const mapped = [...new Set(priority.map((id) => mapLookup(rename, id) || id))];
            if (mapped.length !== priority.length || mapped.some((id, idx) => id !== priority[idx]))
            {
                nextStats = { ...nextStats, attributePriority: mapped };
                changed = true;
            }
        }
        if (changed)
        {
            changedCharacters += ONE;
            return { ...sheet, stats: nextStats };
        }
        return sheet;
    });
    return { characters: next, changedCharacters };
}

function remapRuleRow(row, rename)
{
    if (!row || !Object.keys(rename).length)
    {
        return { row, changed: false };
    }
    const next = {};
    let changed = false;
    for (const [key, value] of Object.entries(row))
    {
        const mapped = mapLookup(rename, key);
        if (mapped && mapped !== key)
        {
            changed = true;
            next[mapped] = (next[mapped] || ZERO) + (Number(value) || ZERO);
        }
        else
        {
            next[key] = value;
        }
    }
    return { row: changed ? next : row, changed };
}

/** Refactors attribute weight keys across derivedStatRules.rules and combatScaling. */
export function RefactorDerivedStatRules(doc, plan = {})
{
    const rename = plan.renameAttributes || {};
    let changedRows = ZERO;
    const nextRules = {};
    for (const [id, row] of Object.entries(doc?.rules || {}))
    {
        const result = remapRuleRow(row, rename);
        nextRules[id] = result.row;
        if (result.changed)
        {
            changedRows += ONE;
        }
    }
    const nextScaling = {};
    for (const [id, row] of Object.entries(doc?.combatScaling || {}))
    {
        const result = remapRuleRow(row, rename);
        nextScaling[id] = result.row;
        if (result.changed)
        {
            changedRows += ONE;
        }
    }
    return {
        doc: {
            ...doc,
            rules: nextRules,
            ...(doc?.combatScaling ? { combatScaling: nextScaling } : {}),
        },
        changedRows,
    };
}

function refactorTriggerList(triggers, plan, stats)
{
    if (!Array.isArray(triggers))
    {
        return { list: triggers, changed: false };
    }
    let changed = false;
    const next = triggers.map((trig) =>
    {
        const res = refactorEffectList(trig?.do, plan, stats);
        if (!res.changed)
        {
            return trig;
        }
        changed = true;
        return { ...trig, do: res.list };
    });
    return { list: changed ? next : triggers, changed };
}

/** Refactors equipment/relic modifiers[] stat targets and trigger do-lists. */
export function RefactorEquipment(items, plan = {})
{
    const rename = plan.renameAttributes || {};
    const stats = {
        changedItems: ZERO,
        effectsRemoved: ZERO,
        attributesRenamed: ZERO,
    };
    const nextItems = (items || []).map((item) =>
    {
        let copy = item;
        let changed = false;
        if (Array.isArray(item?.modifiers) && Object.keys(rename).length)
        {
            let modChanged = false;
            const nextMods = item.modifiers.map((mod) =>
            {
                if (!mod?.target?.startsWith?.(STAT_PREFIX))
                {
                    return mod;
                }
                const oldAttr = mod.target.slice(STAT_PREFIX.length);
                const mapped = mapLookup(rename, oldAttr);
                if (!mapped || mapped === oldAttr)
                {
                    return mod;
                }
                modChanged = true;
                stats.attributesRenamed += ONE;
                return { ...mod, target: STAT_PREFIX + mapped };
            });
            if (modChanged)
            {
                copy = { ...copy, modifiers: nextMods };
                changed = true;
            }
        }
        const t1 = refactorTriggerList(item?.triggers, plan, stats);
        if (t1.changed)
        {
            copy = { ...copy, triggers: t1.list };
            changed = true;
        }
        const t2 = refactorTriggerList(item?.eventTriggers, plan, stats);
        if (t2.changed)
        {
            copy = { ...copy, eventTriggers: t2.list };
            changed = true;
        }
        if (changed)
        {
            stats.changedItems += ONE;
        }
        return copy;
    });
    return { items: nextItems, ...stats };
}

/** Non-mutating preview of a refactor plan against cards and items. */
export function PreviewRefactor(cards, items, plan = {})
{
    const cardResult = RefactorCards(cards, plan);
    const itemResult = RefactorEquipment(items, plan);
    return {
        changedCards: cardResult.changedCards,
        changedItems: itemResult.changedItems,
        effectsRemoved: cardResult.effectsRemoved + itemResult.effectsRemoved,
        attributesRenamed: cardResult.attributesRenamed + itemResult.attributesRenamed,
        tagsRemoved: cardResult.tagsRemoved,
        totalChanged: cardResult.changedCards + itemResult.changedItems,
    };
}
