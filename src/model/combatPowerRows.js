// One scored row per card or relic, shared by the combat-power report and Score Studio.
// The Studio's live numbers and the generated table come from the same steps.
import { CardDefinitionToScoreFace } from './cardUpgradeCp.js';
import {
    ApplyScoringOverride,
    CombatPower,
    RankOf,
    ScoreCard,
    ScoreItem,
} from './combatPower.js';

const RELIC_KIND = 'relic';
const ITEM_KEY_SEPARATOR = ':';
const PASSIVE_PREFIX = 'passive.';
const PART_SEPARATOR = '.';
const SCOPE_SEPARATOR = '/';
const POISE_PASSIVE_KEY = 'passive.resource.flat.poise';
const EVERY_NTH_PREDICATE = 'everyNthCardThisCombat';

function asObject(value)
{
    return value && typeof value === 'object'
        ? value
        : null;
}

function everyNthOf(predicate)
{
    const counts = predicate && predicate.p === EVERY_NTH_PREDICATE && Number.isFinite(predicate.n);
    return counts
        ? predicate.n
        : 0;
}

function triggerRule(trigger)
{
    return {
        on: trigger.on,
        cond: Boolean(trigger.if),
        once: Boolean(trigger.once),
        perCombat: trigger.limitPerCombat || (trigger.once ? 1 : 0),
        perTurn: trigger.limitPerTurn || 0,
        everyNth: everyNthOf(trigger.if),
        do: trigger.do,
    };
}

function passiveModKey(modifier)
{
    const qualifier = modifier.resource || modifier.school;
    const suffix = qualifier
        ? PART_SEPARATOR + qualifier
        : '';
    return PASSIVE_PREFIX + modifier.tag + suffix;
}

function relicMods(relic)
{
    const passives = relic.passives || {};
    const mods = (passives.modifiers || []).map((modifier) =>
    {
        return [
            passiveModKey(modifier),
            modifier.amount,
        ];
    });
    const poise = passives.poiseThresholdAdd;
    if (Number.isFinite(poise) && poise !== 0)
    {
        mods.push([
            POISE_PASSIVE_KEY,
            poise,
        ]);
    }
    return mods;
}

// A card or item's own scoringOverride wins over the scoring table's row for the same key.
export function ScoringOverrideFor(scoring, key, definition)
{
    const fromTable = asObject(scoring.overrides && scoring.overrides[key]);
    const fromDefinition = asObject(definition && definition.scoringOverride);
    if (!fromTable && !fromDefinition)
    {
        return null;
    }
    return {
        ...(fromTable || {}),
        ...(fromDefinition || {}),
    };
}

// { raw, cp, rank, rarity } of one card definition, with any scoring override applied.
export function CardCpRow(definition, scoring)
{
    const face = CardDefinitionToScoreFace(definition, { scoring });
    const raw = ScoreCard(face, scoring).raw;
    const cp = CombatPower(raw, face.rarity, scoring);
    const row = {
        raw,
        cp,
        rank: RankOf(cp, scoring),
        rarity: face.rarity,
    };
    const override = ScoringOverrideFor(scoring, definition.id, definition);
    return ApplyScoringOverride(row, override, scoring);
}

// The scorer's view of property rules: { tag: { triggers, passives } }.
export function ItemPropertyRules(propertyRules)
{
    const entries = propertyRules.map((rule) =>
    {
        const scored = {
            triggers: (rule.triggers || []).map(triggerRule),
            passives: rule.passives || null,
        };
        return [
            rule.tag,
            scored,
        ];
    });
    return Object.fromEntries(entries);
}

export function RelicItemKey(relicId)
{
    return RELIC_KIND + ITEM_KEY_SEPARATOR + relicId;
}

function familyTagKey(row)
{
    const scope = row.scope
        ? row.scope + SCOPE_SEPARATOR
        : '';
    return row.family + ITEM_KEY_SEPARATOR + scope + row.objectId;
}

// Tag ids per "family:scope/objectId" for the tagging rows of the named families.
export function FamilyTagIndex(tagging, families)
{
    const index = {};
    for (const row of tagging)
    {
        if (!families.includes(row.family))
        {
            continue;
        }
        const key = familyTagKey(row);
        index[key] ??= [];
        index[key].push(row.tagId);
    }
    return index;
}

// The scorer's item face of a relic; `familyTags` are its tagging rows, `rules` the property rules.
export function RelicScoreFace(relic, familyTags, rules)
{
    const tags = [
        ...new Set([
            ...familyTags,
            ...(relic.properties || []),
        ]),
    ];
    const face = {
        kind: RELIC_KIND,
        id: relic.id,
        name: relic.name,
        rarity: relic.rarity,
        base: relic.icon,
        mods: relicMods(relic),
        props: tags.filter((tag) => rules[tag]),
        tags: tags.filter((tag) => !rules[tag]),
    };
    if (relic.scoringOverride)
    {
        face.scoringOverride = relic.scoringOverride;
    }
    return face;
}

// { raw, cp, rank, rarity } of one item face, with any scoring override applied.
export function ItemCpRow(item, scoring, rules, key)
{
    const scored = ScoreItem(item, scoring, rules);
    const row = {
        raw: scored.raw,
        cp: scored.cp,
        rank: RankOf(scored.cp, scoring),
        rarity: item.rarity,
    };
    return ApplyScoringOverride(row, ScoringOverrideFor(scoring, key, item), scoring);
}
