// src/model/cardPoolTagRules.js — dynamic game stances and JSON-driven Tag -> Stance default rules.
// Pure and headless; shared by cardPoolPlan.js and Score Studio's Tag -> Stance customization board.
import { cardPoolTagTypeDefaults } from '../content/generated/cardPoolTagTypeDefaults.js';
import { CARD_TYPES } from './cardGenerator.js';
import { EnabledStanceIds } from './stanceList.js';

const {
    templates: TEMPLATES,
    unassignedColumnId: UNASSIGNED_COLUMN_ID,
    reasons: REASONS,
    fallbackStances: FALLBACK_STANCES,
    stanceToGeneratorType: STANCE_TO_GENERATOR_TYPE,
    campTagMap: CAMP_TAG_MAP,
    sourceTagMap: SOURCE_TAG_MAP,
    traditionBySchool: TRADITION_BY_SCHOOL,
    tagPrefixes: TAG_PREFIXES,
    tagFamilies: TAG_FAMILIES,
    defaultRules: SHIPPED_DEFAULT_RULES,
    classPresets: CLASS_PRESETS,
    configPath: TAG_TYPE_CONFIG_PATH,
} = cardPoolTagTypeDefaults;

const SCHOOL_DAMAGE_MAP = Object.freeze({
    fire: 'damage:fire',
    frost: 'damage:frost',
    lightning: 'damage:lightning',
    force: 'damage:arcane',
    decay: 'damage:decay',
    divine: 'damage:sacred',
    illusion: 'damage:psychic',
    earth: 'damage:earth',
});

const CARD_TYPE_SET = new Set(CARD_TYPES);
const STANCE_KIND_TAG = 'tag';
const NO_SCHOOL = 'none';
const MARTIAL_CAMP = 'martial';
const MAGIC_CAMP = 'magic';
const STANCES_MODULE = 'stances';
const TRIANGLE_RULESET = 'triangle';
const MIN_POSITIVE = 0;

function cloneValue(value)
{
    if (Array.isArray(value))
    {
        return value.map(cloneValue);
    }
    if (value && typeof value === 'object')
    {
        return Object.fromEntries(
            Object.entries(value).map(([key, item]) => [key, cloneValue(item)]),
        );
    }
    return value;
}

export function CloneRuleTemplate(template, overrides = null)
{
    const instance = cloneValue(template);
    if (!overrides)
    {
        return instance;
    }
    for (const [key, value] of Object.entries(overrides))
    {
        if (value !== undefined)
        {
            instance[key] = value;
        }
    }
    return instance;
}

function titleFromId(id)
{
    const text = String(id || '');
    return text
        ? `${text.charAt(0).toUpperCase()}${text.slice(1)}`
        : '';
}

function defaultGeneratorTypeForStance(stanceId)
{
    return STANCE_TO_GENERATOR_TYPE[stanceId] ?? STANCE_TO_GENERATOR_TYPE.default;
}

function stanceColumnFromEntry(entry)
{
    return CloneRuleTemplate(TEMPLATES.stanceColumn, {
        id: entry.id,
        name: entry.name || titleFromId(entry.id),
        icon: entry.icon || '',
        neutral: Boolean(entry.neutral),
        beats: Array.isArray(entry.beats) ? [...entry.beats] : [],
        defaultCardType: defaultGeneratorTypeForStance(entry.id),
    });
}

/** Dynamic list of stances currently enabled in the game profile (falls back when absent). */
export function ActiveGameStances(gameProfile = null)
{
    const stancesMod = gameProfile?.modules?.[STANCES_MODULE];
    const triangle = stancesMod?.triangle;
    if (Array.isArray(triangle?.stances) && triangle.stances.length)
    {
        const enabledIds = new Set(EnabledStanceIds(triangle.stances));
        const active = triangle.stances
            .filter(entry => entry.kind !== STANCE_KIND_TAG && enabledIds.has(entry.id))
            .map(stanceColumnFromEntry);
        if (active.length)
        {
            return active;
        }
    }
    if (stancesMod?.ruleset === TRIANGLE_RULESET && Array.isArray(triangle?.include) && triangle.include.length)
    {
        return triangle.include.map(id => CloneRuleTemplate(TEMPLATES.stanceColumn, {
            id,
            name: triangle.labels?.[id] || titleFromId(id),
            icon: triangle.icons?.[id] || '',
            neutral: (triangle.neutral || []).includes(id),
            beats: Array.isArray(triangle.beats?.[id]) ? [...triangle.beats[id]] : [],
            defaultCardType: defaultGeneratorTypeForStance(id),
        }));
    }
    if (Array.isArray(stancesMod?.include) && stancesMod.include.length)
    {
        return stancesMod.include.map(id => CloneRuleTemplate(TEMPLATES.stanceColumn, {
            id,
            name: titleFromId(id),
            defaultCardType: defaultGeneratorTypeForStance(id),
        }));
    }
    return FALLBACK_STANCES.map(entry => CloneRuleTemplate(TEMPLATES.stanceColumn, entry));
}

function sanitizeWeights(rawWeights)
{
    if (!rawWeights || typeof rawWeights !== 'object')
    {
        return {};
    }
    const clean = {};
    for (const [key, value] of Object.entries(rawWeights))
    {
        const weight = Math.max(MIN_POSITIVE, Number(value) || MIN_POSITIVE);
        if (CARD_TYPE_SET.has(key) && weight > MIN_POSITIVE)
        {
            clean[key] = weight;
        }
    }
    return clean;
}

export function NormalizeTagTypeRule(raw)
{
    if (!raw || typeof raw !== 'object')
    {
        return null;
    }
    const tag = String(raw.tag || '').trim();
    if (!tag)
    {
        return null;
    }
    const stance = String(raw.stance || '').trim();
    const overrideType = CARD_TYPE_SET.has(raw.overrideType)
        ? raw.overrideType
        : (CARD_TYPE_SET.has(raw.type) ? raw.type : '');
    const types = sanitizeWeights(raw.types);
    const count = Math.max(MIN_POSITIVE, Math.round(Number(raw.count) || MIN_POSITIVE));
    return CloneRuleTemplate(TEMPLATES.rule, {
        tag,
        stance: stance === UNASSIGNED_COLUMN_ID ? '' : stance,
        leading: Boolean(raw.leading),
        overrideType,
        types,
        count,
    });
}

export function NormalizeTagTypeRules(rawRules)
{
    if (!Array.isArray(rawRules))
    {
        return [];
    }
    const seen = new Map();
    for (const raw of rawRules)
    {
        const normalized = NormalizeTagTypeRule(raw);
        if (!normalized)
        {
            continue;
        }
        seen.set(normalized.tag, normalized);
    }
    return [...seen.values()];
}

export function DefaultTagTypeRules()
{
    return NormalizeTagTypeRules(SHIPPED_DEFAULT_RULES);
}

export function AvailableClassPresets()
{
    return Object.keys(CLASS_PRESETS || {});
}

export function ClassPresetRules(classId)
{
    const base = DefaultTagTypeRules();
    const overrides = CLASS_PRESETS?.[classId];
    if (!Array.isArray(overrides) || !overrides.length)
    {
        return base;
    }
    const overrideMap = new Map(
        NormalizeTagTypeRules(overrides).map(rule => [rule.tag, rule]),
    );
    const merged = base.map(rule => (
        overrideMap.has(rule.tag)
            ? overrideMap.get(rule.tag)
            : rule
    ));
    for (const [tag, rule] of overrideMap.entries())
    {
        if (!base.some(entry => entry.tag === tag))
        {
            merged.unshift(rule);
        }
    }
    return merged;
}

function cardStanceInActiveSet(card, activeStanceIds)
{
    const tags = card?.tags || [];
    const maneuverTag = tags.find(tag => tag.startsWith(TAG_PREFIXES.maneuver));
    if (maneuverTag)
    {
        const maneuver = maneuverTag.slice(TAG_PREFIXES.maneuver.length);
        if (activeStanceIds.has(maneuver))
        {
            return maneuver;
        }
    }
    if (card?.type && activeStanceIds.has(card.type))
    {
        return card.type;
    }
    return '';
}

/**
 * Scans `cards` and assigns each observed tag to the active stance it appears with most often,
 * preserving existing leading flags and unseen tags.
 */
export function InferTagRulesFromCards(cards, existingRules = DefaultTagTypeRules(), activeStances = ActiveGameStances())
{
    const activeIds = new Set(activeStances.map(entry => entry.id));
    const tallies = new Map();
    for (const card of cards || [])
    {
        const stance = cardStanceInActiveSet(card, activeIds);
        if (!stance)
        {
            continue;
        }
        for (const tag of card?.tags || [])
        {
            if (!tag || tag.startsWith(TAG_PREFIXES.maneuver))
            {
                continue;
            }
            if (!tallies.has(tag))
            {
                tallies.set(tag, new Map());
            }
            const counts = tallies.get(tag);
            counts.set(stance, (counts.get(stance) || 0) + 1);
        }
    }
    const winningStance = new Map();
    for (const [tag, counts] of tallies.entries())
    {
        const best = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
        if (best)
        {
            winningStance.set(tag, best[0]);
        }
    }
    const base = NormalizeTagTypeRules(existingRules);
    let updatedCount = 0;
    const next = base.map(rule =>
    {
        const inferred = winningStance.get(rule.tag);
        if (!inferred)
        {
            return rule;
        }
        if (rule.stance !== inferred)
        {
            updatedCount += 1;
        }
        return {
            ...rule,
            stance: inferred,
        };
    });
    return {
        rules: next,
        updatedCount,
    };
}

export function TagFamilyOf(tagId)
{
    const id = String(tagId || '');
    for (const family of TAG_FAMILIES)
    {
        if (family.prefixes.length && family.prefixes.some(prefix => id.startsWith(prefix)))
        {
            return family.id;
        }
    }
    return TAG_FAMILIES[0].id;
}

export function HasExplicitWeights(rule)
{
    return Boolean(rule?.types && Object.values(rule.types).some(value => value > MIN_POSITIVE));
}

export function IntrinsicCardTags({ camp, school, extraTags = [] })
{
    const out = new Set();
    if (CAMP_TAG_MAP[camp])
    {
        out.add(CAMP_TAG_MAP[camp]);
    }
    if (SOURCE_TAG_MAP[camp])
    {
        out.add(SOURCE_TAG_MAP[camp]);
    }
    if (camp !== MARTIAL_CAMP && school && school !== NO_SCHOOL)
    {
        out.add(`${TAG_PREFIXES.school}${school}`);
        if (SCHOOL_DAMAGE_MAP[school])
        {
            out.add(SCHOOL_DAMAGE_MAP[school]);
        }
        if (camp === MAGIC_CAMP)
        {
            out.add(TRADITION_BY_SCHOOL[school] ?? TRADITION_BY_SCHOOL.default);
        }
    }
    for (const tag of extraTags || [])
    {
        if (tag)
        {
            out.add(tag);
        }
    }
    return [...out];
}

function isRuleEffective(rule, activeStanceIds)
{
    if (rule.overrideType || HasExplicitWeights(rule))
    {
        return true;
    }
    return Boolean(rule.stance && activeStanceIds.has(rule.stance));
}

function resolveCardTypeForRule(rule, activeStanceMap)
{
    if (rule.overrideType)
    {
        return rule.overrideType;
    }
    const stanceEntry = activeStanceMap.get(rule.stance);
    return stanceEntry?.defaultCardType ?? defaultGeneratorTypeForStance(rule.stance);
}

/**
 * Picks the winning Tag -> Stance rule for a card's tag set:
 * 1. Explicit overwrite (overrideType or % weights) wins first.
 * 2. Leading tags (leading: true) win next, in rule order.
 * 3. Remaining assigned tags win in rule order.
 */
export function ResolveTagRuleForTags(tags, rules, activeStances = ActiveGameStances())
{
    const tagSet = new Set(tags || []);
    const activeMap = new Map(activeStances.map(entry => [entry.id, entry]));
    const activeIds = new Set(activeMap.keys());
    const matched = (rules || []).filter(
        rule => tagSet.has(rule.tag) && isRuleEffective(rule, activeIds),
    );
    if (!matched.length)
    {
        return CloneRuleTemplate(TEMPLATES.resolution, { reason: REASONS.none });
    }
    const winner = matched.find(rule => rule.overrideType || HasExplicitWeights(rule))
        || matched.find(rule => rule.leading)
        || matched[0];
    const weights = HasExplicitWeights(winner) ? winner.types : null;
    const cardType = weights ? '' : resolveCardTypeForRule(winner, activeMap);
    const reason = winner.overrideType
        ? REASONS.overrideType
        : weights
            ? REASONS.overrideWeights
            : winner.leading
                ? REASONS.leadingTag
                : REASONS.tagDefault;
    const conflicts = matched
        .filter(rule => rule.tag !== winner.tag && (rule.stance !== winner.stance || rule.overrideType !== winner.overrideType))
        .map(rule => rule.tag);
    return CloneRuleTemplate(TEMPLATES.resolution, {
        rule: winner,
        stance: winner.stance || '',
        cardType,
        weights,
        reason,
        conflicts,
    });
}

function shuffleCopy(list, rand)
{
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--)
    {
        const j = Math.floor(rand() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

/**
 * Applies Tag -> Stance defaults to planned pool slots, mutating `types`, `extraTags`,
 * and `customStances` deterministically from `rand`.
 */
export function ApplyTagTypeDefaultsToPool(slots, rawRules, { rand, activeStances, dealFn })
{
    const rules = NormalizeTagTypeRules(rawRules);
    const { camps, schools, types, extraTags, customStances } = slots;
    const n = camps.length;
    const indices = [...Array(n).keys()];
    const taggedCounted = new Set();

    for (const rule of rules)
    {
        if (!(rule.count > MIN_POSITIVE))
        {
            continue;
        }
        const already = indices.filter(i => IntrinsicCardTags({
            camp: camps[i],
            school: schools[i],
            extraTags: extraTags[i],
        }).includes(rule.tag));
        const needed = Math.max(MIN_POSITIVE, rule.count - already.length);
        if (!needed)
        {
            continue;
        }
        const alreadySet = new Set(already);
        const fresh = shuffleCopy(
            indices.filter(i => !alreadySet.has(i) && !taggedCounted.has(i)),
            rand,
        );
        const fallback = shuffleCopy(
            indices.filter(i => !alreadySet.has(i) && taggedCounted.has(i)),
            rand,
        );
        for (const index of [...fresh, ...fallback].slice(0, needed))
        {
            extraTags[index].push(rule.tag);
            taggedCounted.add(index);
        }
    }

    const weightedBuckets = new Map();
    const tagMatches = {};
    const stanceCounts = {};
    const conflictMap = new Map();

    for (const index of indices)
    {
        const cardTags = IntrinsicCardTags({
            camp: camps[index],
            school: schools[index],
            extraTags: extraTags[index],
        });
        const resolved = ResolveTagRuleForTags(cardTags, rules, activeStances);
        if (!resolved.rule)
        {
            continue;
        }
        tagMatches[resolved.rule.tag] = (tagMatches[resolved.rule.tag] || 0) + 1;
        if (resolved.stance)
        {
            stanceCounts[resolved.stance] = (stanceCounts[resolved.stance] || 0) + 1;
        }
        if (resolved.conflicts.length)
        {
            const key = `${resolved.rule.tag}|${resolved.cardType || resolved.stance}`;
            if (!conflictMap.has(key))
            {
                conflictMap.set(key, CloneRuleTemplate(TEMPLATES.conflictEntry, {
                    winnerTag: resolved.rule.tag,
                    stance: resolved.stance,
                    cardType: resolved.cardType || resolved.stance,
                    overriddenTags: [...resolved.conflicts],
                    count: 0,
                }));
            }
            const entry = conflictMap.get(key);
            entry.count += 1;
            for (const other of resolved.conflicts)
            {
                if (!entry.overriddenTags.includes(other))
                {
                    entry.overriddenTags.push(other);
                }
            }
        }
        if (resolved.weights)
        {
            const key = resolved.rule.tag;
            if (!weightedBuckets.has(key))
            {
                weightedBuckets.set(key, { rule: resolved.rule, indices: [] });
            }
            weightedBuckets.get(key).indices.push(index);
            continue;
        }
        if (resolved.cardType)
        {
            types[index] = resolved.cardType;
        }
        if (resolved.stance && !CARD_TYPE_SET.has(resolved.stance))
        {
            customStances[index] = resolved.stance;
        }
    }

    for (const { rule, indices: bucket } of weightedBuckets.values())
    {
        const dealt = dealFn(rule.types, bucket.length, CARD_TYPES, rand);
        bucket.forEach((cardIndex, pos) =>
        {
            types[cardIndex] = dealt[pos];
        });
    }

    return {
        tagMatches,
        stanceCounts,
        conflictSummary: [...conflictMap.values()],
    };
}

export {
    TAG_FAMILIES,
    TAG_TYPE_CONFIG_PATH,
    UNASSIGNED_COLUMN_ID,
    cardPoolTagTypeDefaults,
};
