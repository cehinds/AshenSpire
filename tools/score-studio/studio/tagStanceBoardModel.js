// tools/score-studio/studio/tagStanceBoardModel.js — pure state mutations for the Tag -> Stance board.
import {
    CloneRuleTemplate,
    DefaultTagTypeRules,
    NormalizeTagTypeRule,
    NormalizeTagTypeRules,
    TagFamilyOf,
    UNASSIGNED_COLUMN_ID,
    cardPoolTagTypeDefaults,
} from '../../../src/model/cardPoolTagRules.js';
import { CARD_TYPES } from '../../../src/model/cardGenerator.js';
import boardConfig from './tagStanceBoard.json' with { type: 'json' };

const DEFAULT_RULE_MAP = new Map(
    DefaultTagTypeRules().map(rule => [rule.tag, rule]),
);
const VALID_CARD_TYPES = new Set(CARD_TYPES);

function cleanStance(stanceId)
{
    return stanceId === UNASSIGNED_COLUMN_ID
        ? ''
        : String(stanceId || '').trim();
}

export function RulesForStance(rules, stanceId, activeStanceIds)
{
    const target = cleanStance(stanceId);
    if (!target)
    {
        return rules.filter(rule => !rule.stance || !activeStanceIds.has(rule.stance));
    }
    return rules.filter(rule => rule.stance === target);
}

export function FilterRules(rules, { query = '', family = boardConfig.allFamilyId } = {})
{
    const needle = String(query || '').trim().toLowerCase();
    return rules.filter(rule =>
    {
        const familyMatch = family === boardConfig.allFamilyId
            || TagFamilyOf(rule.tag) === family;
        const queryMatch = !needle || rule.tag.toLowerCase().includes(needle);
        return familyMatch && queryMatch;
    });
}

export function MoveTagsToStance(rules, tagIds, targetStance, beforeTag = null)
{
    const movingSet = new Set(tagIds);
    const nextStance = cleanStance(targetStance);
    const moving = [];
    const remaining = [];
    for (const rule of rules)
    {
        if (movingSet.has(rule.tag))
        {
            moving.push({
                ...rule,
                stance: nextStance,
            });
        }
        else
        {
            remaining.push(rule);
        }
    }
    if (!moving.length)
    {
        return rules;
    }
    if (beforeTag && !movingSet.has(beforeTag))
    {
        const idx = remaining.findIndex(rule => rule.tag === beforeTag);
        if (idx >= 0)
        {
            remaining.splice(idx, 0, ...moving);
            return remaining;
        }
    }
    return [
        ...remaining,
        ...moving,
    ];
}

export function MoveTagsToTop(rules, tagIds)
{
    const movingSet = new Set(tagIds);
    const top = rules.filter(rule => movingSet.has(rule.tag));
    const rest = rules.filter(rule => !movingSet.has(rule.tag));
    return [
        ...top,
        ...rest,
    ];
}

export function SetTagsLeading(rules, tagIds, leading)
{
    const targetSet = new Set(tagIds);
    return rules.map(rule => (
        targetSet.has(rule.tag)
            ? {
                ...rule,
                leading: Boolean(leading),
            }
            : rule
    ));
}

export function SetTagsOverrideType(rules, tagIds, overrideType)
{
    const targetSet = new Set(tagIds);
    const nextType = VALID_CARD_TYPES.has(overrideType)
        ? overrideType
        : '';
    return rules.map(rule => (
        targetSet.has(rule.tag)
            ? {
                ...rule,
                overrideType: nextType,
                types: {},
            }
            : rule
    ));
}

export function SetTagsTypeWeights(rules, tagIds, rawWeights)
{
    const targetSet = new Set(tagIds);
    const clean = {};
    for (const [key, value] of Object.entries(rawWeights || {}))
    {
        const weight = Math.max(0, Math.round(Number(value) || 0));
        if (VALID_CARD_TYPES.has(key) && weight > 0)
        {
            clean[key] = weight;
        }
    }
    return rules.map(rule => (
        targetSet.has(rule.tag)
            ? {
                ...rule,
                overrideType: '',
                types: { ...clean },
            }
            : rule
    ));
}

export function SetTagPoolCount(rules, tagIds, rawCount)
{
    const targetSet = new Set(tagIds);
    const count = Math.max(
        boardConfig.minPoolCount,
        Math.min(boardConfig.maxPoolCount, Math.round(Number(rawCount) || 0)),
    );
    return rules.map(rule => (
        targetSet.has(rule.tag)
            ? {
                ...rule,
                count,
            }
            : rule
    ));
}

export function UpsertTagRule(rules, rawTag, targetStance)
{
    const tag = String(rawTag || '').trim();
    if (!tag)
    {
        return rules;
    }
    const stance = cleanStance(targetStance);
    const existing = rules.find(rule => rule.tag === tag);
    if (existing)
    {
        return MoveTagsToStance(rules, [tag], stance);
    }
    const created = NormalizeTagTypeRule(
        CloneRuleTemplate(cardPoolTagTypeDefaults.templates.rule, {
            tag,
            stance,
            leading: false,
        }),
    );
    return created
        ? [
            created,
            ...rules,
        ]
        : rules;
}

export function ResetTagsToDefault(rules, tagIds)
{
    const targetSet = new Set(tagIds);
    return rules.map(rule =>
    {
        if (!targetSet.has(rule.tag))
        {
            return rule;
        }
        const shipped = DEFAULT_RULE_MAP.get(rule.tag);
        return shipped
            ? CloneRuleTemplate(shipped)
            : {
                ...rule,
                stance: '',
                leading: false,
                overrideType: '',
                types: {},
                count: 0,
            };
    });
}

export function RemoveTagRules(rules, tagIds)
{
    const removeSet = new Set(tagIds);
    return rules.filter(rule => !removeSet.has(rule.tag));
}

export function SortStanceColumn(rules, stanceId, activeStanceIds)
{
    const inColumn = RulesForStance(rules, stanceId, activeStanceIds);
    const columnSet = new Set(inColumn.map(rule => rule.tag));
    const sorted = [...inColumn].sort((first, second) => first.tag.localeCompare(second.tag));
    let cursor = 0;
    return rules.map(rule => (
        columnSet.has(rule.tag)
            ? sorted[cursor++]
            : rule
    ));
}

export function UpdateStanceColumn(rules, stanceId, activeStanceIds, updater)
{
    const columnSet = new Set(
        RulesForStance(rules, stanceId, activeStanceIds).map(rule => rule.tag),
    );
    return rules.map(rule => (
        columnSet.has(rule.tag)
            ? updater(rule)
            : rule
    ));
}

export function SerializeTagRulesJson(rules)
{
    return JSON.stringify(
        NormalizeTagTypeRules(rules),
        null,
        boardConfig.jsonIndent,
    );
}

export function ParseTagRulesJson(text)
{
    const parsed = JSON.parse(text);
    const list = Array.isArray(parsed)
        ? parsed
        : parsed?.defaultRules;
    if (!Array.isArray(list))
    {
        throw new Error(boardConfig.invalidJsonRulesError);
    }
    return NormalizeTagTypeRules(list);
}

export function BuildSavedConfigJson(rules)
{
    const payload = {
        ...cardPoolTagTypeDefaults,
        defaultRules: NormalizeTagTypeRules(rules),
    };
    return `${JSON.stringify(payload, null, boardConfig.jsonIndent)}${boardConfig.newline}`;
}
