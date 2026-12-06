// What the game says holds what: its containment rules (games/<game>/studio/hierarchy.json), and
// which records a rule puts under a record. Studio code reads this; it names no kind.
import config from './kinds.json' with { type: 'json' };
import { HierarchyUrl, IsKind } from './kindRegistry.js';

const TOKEN_PATTERN = /\{(\w+)\}/g;
const NO_RECORDS = [];

function fillTokens(text, tokens)
{
    return text.replace(TOKEN_PATTERN, (match, name) => String(tokens[name] ?? match));
}

function problem(key, tokens)
{
    return new Error(fillTokens(config.text[key], tokens));
}

/** Throws a plain error naming the first thing wrong with a set of containment rules. */
export function ValidateRules(rules, isKind = IsKind)
{
    const seen = new Set();
    const fields = new Set();
    for (const rule of rules)
    {
        const target = [rule.parent, rule.child].find(id => !isKind(id));
        if (target)
        {
            throw problem(
                'unknownRuleKind',
                {
                    parent: rule.parent,
                    child: rule.child,
                    target,
                },
            );
        }
        const pair = `${rule.parent}>${rule.child}`;
        if (seen.has(pair))
        {
            throw problem('repeatedRule', rule);
        }
        seen.add(pair);
        const own = `${rule.parent}.${rule.field}`;
        if (fields.has(own))
        {
            throw problem('repeatedField', rule);
        }
        fields.add(own);
    }
}

function importJson(url)
{
    return import(url, config.jsonImportOptions).then(module => module.default);
}

/** The rules of the open game: the hierarchy file's rules, checked against the kinds. */
export async function LoadRules(importJsonFile = importJson)
{
    const file = await importJsonFile(HierarchyUrl());
    ValidateRules(file.rules);
    return Object.freeze(file.rules);
}

/** The rules of the open game; loaded once. */
export const Rules = await LoadRules();

/** The rules whose parent is the kind, in file order. */
export function RulesHeldBy(kindId, rules = Rules)
{
    return rules.filter(rule => rule.parent === kindId);
}

/** The rules whose child is the kind, in file order. */
export function RulesHolding(kindId, rules = Rules)
{
    return rules.filter(rule => rule.child === kindId);
}

/** True for a rule that says how today's records are linked, so Studio can draw it. */
export function IsLinked(rule)
{
    return Boolean(rule.link);
}

function linkedTo(rule, parent, child)
{
    const parentValue = parent[rule.link.parent];
    const childValue = child[rule.link.child];
    if (childValue === undefined || childValue === config.emptyLink)
    {
        return false;
    }
    return Array.isArray(parentValue)
        ? parentValue.includes(childValue)
        : parentValue === childValue;
}

/** The records of the rule's child kind the rule puts under the parent record. */
export function ChildrenOf(rule, parent, childRecords)
{
    if (!IsLinked(rule))
    {
        return NO_RECORDS;
    }
    return childRecords.filter(child => linkedTo(rule, parent, child));
}
