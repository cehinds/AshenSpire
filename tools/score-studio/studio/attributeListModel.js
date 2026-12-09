// The pure rules of the Attributes list: unique ids for copies, a copy of an attribute, and moving
// one attribute to a new place. Each returns new data and never touches the Studio state.
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import {
    attributeMigrationConfig,
} from '../../../src/content/generated/attributeMigrationConfig.js';

const LIST = systemsConfig.attributeDefaults.listView;
const SANITIZE = new RegExp(
    attributeMigrationConfig.idSanitizePattern,
    attributeMigrationConfig.patterns.globalFlag,
);
const FIRST_ORDER = 1;
const NOT_FOUND = -1;
const NO_TEXT = '';

/** The id with every character the id pattern forbids removed. */
export function SanitizedId(text)
{
    return String(text ?? NO_TEXT).replace(SANITIZE, NO_TEXT);
}

/** `<id>Copy`, then `<id>Copy2`, `<id>Copy3` ... the first one no existing id uses. */
export function UniqueCopyId(id, existingIds)
{
    const taken = new Set(existingIds);
    const base = `${SanitizedId(id)}${LIST.copySuffix}`;
    let candidate = base;
    let number = LIST.copyFirstNumber;
    while (taken.has(candidate))
    {
        candidate = `${base}${number}`;
        number += 1;
    }
    return candidate;
}

/** The list with `order` set to each attribute's place, starting at 1. */
export function RenumberOrder(attributes)
{
    return attributes.map((attribute, index) => (
        {
            ...attribute,
            order: index + FIRST_ORDER,
        }
    ));
}

/** The list with the attribute at `from` moved to index `to`; unchanged when out of range. */
export function MoveAttribute(attributes, from, to)
{
    const inRange = index => index >= 0 && index < attributes.length;
    if (!inRange(from) || !inRange(to) || from === to)
    {
        return attributes;
    }
    const moved = [...attributes];
    const [item] = moved.splice(from, 1);
    moved.splice(to, 0, item);
    return RenumberOrder(moved);
}

function copiedRule(rule, fromId, toId)
{
    const prefix = fromId + LIST.ruleIdJoin;
    const ruleId = String(rule.id);
    return {
        ...structuredClone(rule),
        id: ruleId.startsWith(prefix)
            ? toId + LIST.ruleIdJoin + ruleId.slice(prefix.length)
            : rule.id,
    };
}

/** A copy of the attribute under `newId`, its rules renamed to match. */
export function CopyOfAttribute(attribute, newId)
{
    return {
        ...structuredClone(attribute),
        id: newId,
        label: `${attribute.label}${LIST.copyLabelSuffix}`,
        triggeredRules: (attribute.triggeredRules ?? []).map(
            rule => copiedRule(rule, attribute.id, newId),
        ),
    };
}

/** The list with a copy of the attribute inserted right after it, and the copy's id. */
export function DuplicateAttribute(attributes, id)
{
    const index = attributes.findIndex(attribute => attribute.id === id);
    if (index === NOT_FOUND)
    {
        return {
            attributes,
            newId: null,
        };
    }
    const newId = UniqueCopyId(id, attributes.map(attribute => attribute.id));
    const next = [...attributes];
    next.splice(index + 1, 0, CopyOfAttribute(attributes[index], newId));
    return {
        attributes: RenumberOrder(next),
        newId,
    };
}

/** The stat rules where every row that weights `fromId` also weights `toId` the same. */
export function WithCopiedWeights(rules, fromId, toId)
{
    return Object.fromEntries(
        Object.entries(rules ?? {}).map(([statId, row]) => [
            statId,
            Number.isFinite(row?.[fromId])
                ? {
                    ...row,
                    [toId]: row[fromId],
                }
                : row,
        ]),
    );
}
