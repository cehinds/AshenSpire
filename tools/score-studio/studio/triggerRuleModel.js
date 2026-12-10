// The pure side of the triggered rule editor: a rule's clauses as lists the editor shows one row
// each (WHEN, IF as a tree of AND/OR groups, LIMIT, ODDS, DO), and the rule written back in the
// new shape. A rule in the old shape reads as one row per clause and is written new on any edit.
import config from './triggerRuleModel.json' with { type: 'json' };
import { attributeTriggersConfig } from '../../../src/content/generated/attributeTriggersConfig.js';

const LIMITS = attributeTriggersConfig.limits;
const FIELDS = config.fields;

const COMBINATORS = config.combinators;
const TYPES = config.types;
/** The per values a LIMIT row can use, each with the old field it came from. */
export const LimitPers = Object.freeze(Object.keys(LIMITS.counters).map(id => (
    {
        id,
        legacyKey: LIMITS.legacy.find(spec => spec.per === id && spec.max === undefined)?.key,
    }
)));

export {
    ReadTree,
    TreeAdd,
    TreeAddSub,
    TreeGroup,
    TreeIndent,
    TreeMerge,
    TreeMove,
    TreeOutdent,
    TreeRemove,
    TreeReplace,
    TreeToggle,
    WriteTree,
} from './triggerRuleTree.js';
import {
    ReadTree,
    WriteTree,
} from './triggerRuleTree.js';

const FIRST = 0;
const ONE = 1;
const NONE = 0;

function isPlain(value)
{
    return value !== null && typeof value === TYPES.object && !Array.isArray(value);
}

function isText(value)
{
    return typeof value === TYPES.string;
}

function isNumber(value)
{
    return typeof value === TYPES.number && Number.isFinite(value);
}

/** The events a rule fires on: one, or the entries of an any-of. */
export function ReadWhens(when)
{
    if (isText(when))
    {
        return [when];
    }
    const isAnyOf = isPlain(when) && Array.isArray(when[COMBINATORS.any]);
    return isAnyOf
        ? when[COMBINATORS.any].filter(isText)
        : [];
}

/** The WHEN clause as the rule stores it: the event itself for one, an any-of for several. */
export function WriteWhens(whens)
{
    return whens.length === ONE
        ? whens[FIRST]
        : { [COMBINATORS.any]: whens };
}

function legacyEntry(spec, limit)
{
    const value = limit?.[spec.key];
    const hasFixedMax = spec.max !== undefined;
    const isUsed = hasFixedMax
        ? Boolean(value)
        : isNumber(value);
    return isUsed
        ? {
            [config.limitKeys.per]: spec.per,
            [config.limitKeys.max]: spec.max ?? value,
        }
        : null;
}

function legacyLimits(limit)
{
    return LIMITS.legacy
        .map(spec => legacyEntry(spec, limit))
        .filter(entry => entry !== null);
}

/** The LIMIT rows: { per, max }, from the new list or from the old perTurn and perCombat. */
export function ReadLimits(rule)
{
    const list = rule[FIELDS.limits];
    return Array.isArray(list)
        ? list.filter(isPlain)
        : legacyLimits(rule[FIELDS.legacyLimit]);
}

/** The ODDS rows as percent numbers, from the new list, an old { chancePct } or a bare number. */
export function ReadOdds(rule)
{
    const odds = rule[FIELDS.odds];
    if (Array.isArray(odds))
    {
        return odds.map(entry => (
            isNumber(entry)
                ? entry
                : entry?.[config.oddsKeys.pct]
        )).filter(isNumber);
    }
    const old = isNumber(odds)
        ? odds
        : odds?.[config.oddsKeys.legacyPct];
    return isNumber(old)
        ? [old]
        : [];
}

/** The DO rows: the list as stored, or the one action of an old rule. */
export function ReadDos(rule)
{
    const actions = rule[FIELDS.do];
    if (Array.isArray(actions))
    {
        return actions;
    }
    return isPlain(actions)
        ? [actions]
        : [];
}

/** Every clause of the rule as the lists the editor works on. */
export function ReadClauses(rule)
{
    return {
        whens: ReadWhens(rule[FIELDS.when]),
        tree: ReadTree(rule[FIELDS.if]),
        limits: ReadLimits(rule),
        odds: ReadOdds(rule),
        dos: ReadDos(rule),
    };
}

function withOptional(rule, field, value, isEmpty)
{
    const { [field]: removed, ...rest } = rule;
    return isEmpty
        ? rest
        : {
            ...rest,
            [field]: value,
        };
}

/** The rule with its clauses written in the new shape; every other field stays as it was. */
export function WriteClauses(rule, clauses)
{
    const { [FIELDS.legacyLimit]: oldLimit, ...base } = rule;
    const ifClause = WriteTree(clauses.tree);
    const withIf = withOptional(base, FIELDS.if, ifClause, ifClause === undefined);
    const withLimits = withOptional(
        withIf,
        FIELDS.limits,
        clauses.limits,
        clauses.limits.length === NONE,
    );
    const withOdds = withOptional(
        withLimits,
        FIELDS.odds,
        clauses.odds.map(pct => ({ [config.oddsKeys.pct]: pct })),
        clauses.odds.length === NONE,
    );
    return {
        ...withOdds,
        [FIELDS.when]: WriteWhens(clauses.whens),
        [FIELDS.do]: clauses.dos,
    };
}

/** A list with the item at index replaced. */
export function WithItem(list, index, item)
{
    return list.map((entry, position) => (
        position === index
            ? item
            : entry
    ));
}

/** A list without the item at index. */
export function WithoutItem(list, index)
{
    return list.filter((entry, position) => position !== index);
}