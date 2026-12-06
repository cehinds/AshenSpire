// Pure bulk content refactor helpers: remaps attributes/statuses and strips disabled ops/tags
// across cards, characters, derived stat rules, and equipment from a plain JSON plan.
import config from './contentRefactor.json' with { type: 'json' };

const STAT_PREFIX = config.statPrefix;
const CHANGE_ATTR_OP = config.ops.changeAttribute;
const STATUS_OPS = new Set(config.ops.statusOps);
const ZERO = config.zero;
const ONE = config.one;
const TOKEN_OPEN = config.tokenOpen;
const TOKEN_CLOSE = config.tokenClose;
const TOKEN_RE = /\{([^{}]+)\}/g;

function isPlainObject(value)
{
    return Boolean(value) && typeof value === typeof config && !Array.isArray(value);
}

function normalizePlan(plan)
{
    const safe = isPlainObject(plan) ? plan : {};
    return {
        renameAttributes: isPlainObject(safe.renameAttributes) ? safe.renameAttributes : {},
        renameStatuses: isPlainObject(safe.renameStatuses) ? safe.renameStatuses : {},
        removeOps: new Set(Array.isArray(safe.removeOps) ? safe.removeOps : []),
        removeTags: new Set(Array.isArray(safe.removeTags) ? safe.removeTags : []),
    };
}

function mapLookup(map, key)
{
    return map && Object.hasOwn(map, key) ? map[key] : null;
}

function refactorPredicate(pred, plan, stats)
{
    if (!isPlainObject(pred))
    {
        return { pred, changed: false };
    }
    const mapped = mapLookup(plan.renameStatuses, pred.status);
    if (mapped && mapped !== pred.status)
    {
        stats.attributesRenamed += ONE;
        return { pred: { ...pred, status: mapped }, changed: true };
    }
    return { pred, changed: false };
}

function refactorSingleEffect(eff, plan, stats)
{
    let copy = eff;
    let changed = false;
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
    if (eff && STATUS_OPS.has(eff.op))
    {
        const mapped = mapLookup(plan.renameStatuses, eff.status);
        if (mapped && mapped !== eff.status)
        {
            copy = { ...copy, status: mapped };
            stats.attributesRenamed += ONE;
            changed = true;
        }
    }
    const cond = refactorPredicate(copy?.if, plan, stats);
    if (cond.changed)
    {
        copy = { ...copy, if: cond.pred };
        changed = true;
    }
    return { eff: copy, changed };
}

function refactorNestedEffects(eff, plan, stats)
{
    let copy = eff;
    let changed = false;
    const thenRes = refactorEffectList(copy?.then, plan, stats);
    if (thenRes.changed)
    {
        copy = { ...copy, then: thenRes.list };
        changed = true;
    }
    const elseRes = refactorEffectList(copy?.else, plan, stats);
    if (elseRes.changed)
    {
        copy = { ...copy, else: elseRes.list };
        changed = true;
    }
    const doRes = refactorEffectList(copy?.do, plan, stats);
    if (doRes.changed)
    {
        copy = { ...copy, do: doRes.list };
        changed = true;
    }
    return { eff: copy, changed };
}

function refactorEffectList(effects, plan, stats)
{
    if (!Array.isArray(effects))
    {
        return { list: effects, changed: false };
    }
    const next = [];
    let changed = false;
    for (const eff of effects)
    {
        if (eff && plan.removeOps.has(eff.op))
        {
            stats.effectsRemoved += ONE;
            changed = true;
            continue;
        }
        const direct = refactorSingleEffect(eff, plan, stats);
        const nested = refactorNestedEffects(direct.eff, plan, stats);
        changed = changed || direct.changed || nested.changed;
        next.push(nested.eff);
    }
    return { list: changed ? next : effects, changed };
}

function replaceTokens(text, tokenMap)
{
    if (!text || !Object.keys(tokenMap).length)
    {
        return text;
    }
    if (typeof text === typeof TOKEN_OPEN)
    {
        return text.replace(TOKEN_RE, (full, key) =>
        {
            const mapped = mapLookup(tokenMap, key);
            return mapped && mapped !== key ? TOKEN_OPEN + mapped + TOKEN_CLOSE : full;
        });
    }
    if (Array.isArray(text))
    {
        let changed = false;
        const out = text.map((item) =>
        {
            const nextVal = replaceTokens(item, tokenMap);
            if (nextVal !== item)
            {
                changed = true;
            }
            return nextVal;
        });
        return changed ? out : text;
    }
    if (!isPlainObject(text))
    {
        return text;
    }
    let changed = false;
    const out = {};
    for (const [key, value] of Object.entries(text))
    {
        const nextVal = replaceTokens(value, tokenMap);
        out[key] = nextVal;
        if (nextVal !== value)
        {
            changed = true;
        }
    }
    return changed ? out : text;
}

function refactorCardUpgrade(upgrade, plan, tokenMap, stats)
{
    if (!isPlainObject(upgrade))
    {
        return { upgrade, changed: false };
    }
    let copy = upgrade;
    let changed = false;
    const up = refactorEffectList(upgrade.effects, plan, stats);
    if (up.changed)
    {
        copy = { ...copy, effects: up.list };
        changed = true;
    }
    const nextText = replaceTokens(copy.textTemplate, tokenMap);
    if (nextText !== copy.textTemplate)
    {
        copy = { ...copy, textTemplate: nextText };
        changed = true;
    }
    const nextFace = replaceTokens(copy.faceTemplate, tokenMap);
    if (nextFace !== copy.faceTemplate)
    {
        copy = { ...copy, faceTemplate: nextFace };
        changed = true;
    }
    return { upgrade: copy, changed };
}

function refactorSingleCard(card, plan, tokenMap, stats)
{
    let copy = card;
    let changed = false;
    const main = refactorEffectList(card?.effects, plan, stats);
    if (main.changed)
    {
        copy = { ...copy, effects: main.list };
        changed = true;
    }
    const up = refactorCardUpgrade(card?.upgrade, plan, tokenMap, stats);
    if (up.changed)
    {
        copy = { ...copy, upgrade: up.upgrade };
        changed = true;
    }
    if (Array.isArray(card?.tags) && plan.removeTags.size)
    {
        const kept = card.tags.filter((tag) => !plan.removeTags.has(tag));
        if (kept.length !== card.tags.length)
        {
            stats.tagsRemoved += card.tags.length - kept.length;
            copy = { ...copy, tags: kept };
            changed = true;
        }
    }
    const nextText = replaceTokens(copy?.textTemplate, tokenMap);
    if (nextText !== copy?.textTemplate)
    {
        copy = { ...copy, textTemplate: nextText };
        changed = true;
    }
    const nextFace = replaceTokens(copy?.faceTemplate, tokenMap);
    if (nextFace !== copy?.faceTemplate)
    {
        copy = { ...copy, faceTemplate: nextFace };
        changed = true;
    }
    return { card: copy, changed };
}

/** Refactors a list of cards (returns cloned updated list, changed indices, and counts). */
export function RefactorCards(cards, rawPlan = {})
{
    const plan = normalizePlan(rawPlan);
    const tokenMap = { ...plan.renameAttributes, ...plan.renameStatuses };
    const stats = {
        changedCards: ZERO,
        effectsRemoved: ZERO,
        attributesRenamed: ZERO,
        tagsRemoved: ZERO,
    };
    const changedIndices = [];
    const nextCards = (cards || []).map((card, index) =>
    {
        const res = refactorSingleCard(card, plan, tokenMap, stats);
        if (res.changed)
        {
            stats.changedCards += ONE;
            changedIndices.push(index);
        }
        return res.card;
    });
    return { cards: nextCards, changedIndices, ...stats };
}

function refactorAttributeContainer(container, rename)
{
    if (!isPlainObject(container) || !Object.keys(rename).length)
    {
        return { container, changed: false };
    }
    let next = container;
    let changed = false;
    if (isPlainObject(container.attributes))
    {
        const rebuilt = {};
        let attrChanged = false;
        for (const [key, value] of Object.entries(container.attributes))
        {
            const mapped = mapLookup(rename, key) || key;
            if (mapped !== key)
            {
                attrChanged = true;
            }
            rebuilt[mapped] = (rebuilt[mapped] || ZERO) + (Number(value) || ZERO);
        }
        if (attrChanged)
        {
            next = { ...next, attributes: rebuilt };
            changed = true;
        }
    }
    if (Array.isArray(container.attributePriority))
    {
        const prev = container.attributePriority;
        const mapped = [...new Set(prev.map((id) => mapLookup(rename, id) || id))];
        if (mapped.length !== prev.length || mapped.some((id, idx) => id !== prev[idx]))
        {
            next = { ...next, attributePriority: mapped };
            changed = true;
        }
    }
    return { container: next, changed };
}

/** Refactors character sheets' attributes and attributePriority (top-level or under stats). */
export function RefactorCharacters(characters, rawPlan = {})
{
    const { renameAttributes } = normalizePlan(rawPlan);
    let changedCharacters = ZERO;
    const next = (characters || []).map((sheet) =>
    {
        const top = refactorAttributeContainer(sheet, renameAttributes);
        const nested = refactorAttributeContainer(top.container?.stats, renameAttributes);
        if (!top.changed && !nested.changed)
        {
            return sheet;
        }
        changedCharacters += ONE;
        return nested.changed ? { ...top.container, stats: nested.container } : top.container;
    });
    return { characters: next, changedCharacters };
}

function remapRuleRow(row, rename)
{
    if (!isPlainObject(row) || !Object.keys(rename).length)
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
        else if (Object.hasOwn(next, key) && Number.isFinite(value))
        {
            next[key] = (Number(next[key]) || ZERO) + value;
        }
        else
        {
            next[key] = value;
        }
    }
    return { row: changed ? next : row, changed };
}

/** Refactors attribute weight keys across derivedStatRules.rules and combatScaling. */
export function RefactorDerivedStatRules(doc, rawPlan = {})
{
    const { renameAttributes } = normalizePlan(rawPlan);
    let changedRows = ZERO;
    const remapSection = (section) =>
    {
        const out = {};
        for (const [id, row] of Object.entries(section || {}))
        {
            const res = remapRuleRow(row, renameAttributes);
            out[id] = res.row;
            if (res.changed)
            {
                changedRows += ONE;
            }
        }
        return out;
    };
    const nextRules = remapSection(doc?.rules);
    const nextScaling = doc?.combatScaling ? remapSection(doc.combatScaling) : null;
    return {
        doc: {
            ...doc,
            rules: nextRules,
            ...(nextScaling ? { combatScaling: nextScaling } : {}),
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
        const cond = refactorPredicate(trig?.if, plan, stats);
        const res = refactorEffectList(trig?.do, plan, stats);
        if (!cond.changed && !res.changed)
        {
            return trig;
        }
        changed = true;
        return {
            ...trig,
            ...(cond.changed ? { if: cond.pred } : {}),
            ...(res.changed ? { do: res.list } : {}),
        };
    });
    return { list: changed ? next : triggers, changed };
}

function refactorModifierList(modifiers, rename, stats)
{
    if (!Array.isArray(modifiers) || !Object.keys(rename).length)
    {
        return { list: modifiers, changed: false };
    }
    let changed = false;
    const next = modifiers.map((mod) =>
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
        changed = true;
        stats.attributesRenamed += ONE;
        return { ...mod, target: STAT_PREFIX + mapped };
    });
    return { list: changed ? next : modifiers, changed };
}

function refactorEquipmentRecord(record, plan, stats)
{
    if (!isPlainObject(record))
    {
        return { record, changed: false };
    }
    let copy = record;
    let changed = false;
    const mods = refactorModifierList(record.modifiers, plan.renameAttributes, stats);
    if (mods.changed)
    {
        copy = { ...copy, modifiers: mods.list };
        changed = true;
    }
    const t1 = refactorTriggerList(record.triggers, plan, stats);
    if (t1.changed)
    {
        copy = { ...copy, triggers: t1.list };
        changed = true;
    }
    const t2 = refactorTriggerList(record.eventTriggers, plan, stats);
    if (t2.changed)
    {
        copy = { ...copy, eventTriggers: t2.list };
        changed = true;
    }
    if (Array.isArray(record.tags) && plan.removeTags.size)
    {
        const kept = record.tags.filter((tag) => !plan.removeTags.has(tag));
        if (kept.length !== record.tags.length)
        {
            stats.tagsRemoved += record.tags.length - kept.length;
            copy = { ...copy, tags: kept };
            changed = true;
        }
    }
    return { record: copy, changed };
}

/** Refactors equipment/relic records (both direct definitions and Studio roster wrappers). */
export function RefactorEquipment(items, rawPlan = {})
{
    const plan = normalizePlan(rawPlan);
    const stats = {
        changedItems: ZERO,
        effectsRemoved: ZERO,
        attributesRenamed: ZERO,
        tagsRemoved: ZERO,
    };
    const changedIndices = [];
    const nextItems = (items || []).map((item, index) =>
    {
        const top = refactorEquipmentRecord(item, plan, stats);
        const raw = isPlainObject(top.record?.raw)
            ? refactorEquipmentRecord(top.record.raw, plan, stats)
            : { record: top.record?.raw, changed: false };
        if (!top.changed && !raw.changed)
        {
            return item;
        }
        stats.changedItems += ONE;
        changedIndices.push(index);
        return raw.changed ? { ...top.record, raw: raw.record } : top.record;
    });
    return { items: nextItems, changedIndices, ...stats };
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
        tagsRemoved: cardResult.tagsRemoved + itemResult.tagsRemoved,
        totalChanged: cardResult.changedCards + itemResult.changedItems,
    };
}
