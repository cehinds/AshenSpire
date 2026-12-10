// src/model/validate/conditionTrees.js — the checks for the condition-tree conditions: compare,
// tagOn, inZone and macro, and the value sources a compare reads. What each accepts (fields,
// entity refs, keys) is read from the vocabularies; this file holds only the cross-reference rules.

import { CARD_TYPES, PILES } from '../schemas.js';
import {
    VALUE_SCOPES,
    VOCAB_KINDS,
    VocabEntries,
    VocabEntry,
    VocabIds,
    VocabMacros,
    VocabScoped,
} from '../ruleVocab.js';
import { MissingRequiredFields } from '../ruleVocabCheck.js';
import { describe, isPlainObject } from './shared.js';

const COMPARE_PARTS = 3;
const OPERATOR_POSITION = 1;
const OPPONENT_SIDES = Object.freeze(['opponent', 'any']);
const TAG_FILTER_FIELD = 'tag';
const MACRO_PATH_PREFIX = 'ruleVocab.macros.';

function condition(kind, id)
{
    return VocabEntry(VOCAB_KINDS.conditions, id) ?? { kind, id };
}

function checkAllowedFields(operand, entry, path, err)
{
    const allowed = new Set(['f', ...(entry.fields ?? [])]);
    for (const key of Object.keys(operand).filter((name) => !allowed.has(name)))
    {
        err(`${path}.${key}`, `Unknown field '${key}' on value '${operand.f}'`);
    }
}

function checkCountFilters(operand, path, vctx)
{
    const { err } = vctx;
    if (!PILES.includes(operand.zone))
    {
        err(`${path}.zone`, `Unknown card zone '${operand.zone}' (allowed: ${PILES.join(', ')})`);
    }
    if (operand[TAG_FILTER_FIELD] !== undefined && !vctx.nodeIds?.has(operand[TAG_FILTER_FIELD]))
    {
        err(`${path}.tag`, `Unknown tag '${operand.tag}' (not a node in games/ashenspire/content/nodes.csv)`);
    }
    if (operand.type !== undefined && !CARD_TYPES.includes(operand.type))
    {
        err(`${path}.type`, `Unknown card type '${operand.type}'`);
    }
    const cost = operand.cost;
    if (cost !== undefined)
    {
        const operatorIds = VocabIds(VOCAB_KINDS.operators);
        const valid = isPlainObject(cost)
            && operatorIds.includes(cost.op)
            && Number.isFinite(cost.value);
        if (!valid)
        {
            err(
                `${path}.cost`,
                'cost needs an operator from the operators vocabulary and a number',
            );
        }
    }
    if (OPPONENT_SIDES.includes(operand.of))
    {
        vctx.warn?.(
            path,
            `'${operand.of}' reads an opponent's card zones, which a fight does not hold, `
                + 'so a compare over it is false',
        );
    }
}

function checkValueKeys(operand, entry, path, vctx)
{
    const { err } = vctx;
    if (entry.keys && !entry.keys.includes(operand.key))
    {
        err(`${path}.key`, `Unknown key '${operand.key}' (allowed: ${entry.keys.join(', ')})`);
    }
    if (operand.f === 'statusStacks' && !vctx.ids?.statuses?.has(operand.status))
    {
        err(`${path}.status`, `Dangling reference: unknown status id '${operand.status}'`);
    }
    const namedFields = { stat: 'key', eventValue: 'field' };
    const field = namedFields[operand.f];
    if (field && (typeof operand[field] !== 'string' || operand[field].trim() === ''))
    {
        err(`${path}.${field}`, `'${operand.f}' needs a ${field} name`);
    }
}

/** Checks one side of a compare: a number, or a condition value source from the vocabulary. */
export function ValidateValueOperand(operand, path, vctx)
{
    const { err } = vctx;
    if (Number.isFinite(operand))
    {
        return;
    }
    const sources = VocabScoped(VOCAB_KINDS.values, VALUE_SCOPES.condition);
    const entry = isPlainObject(operand)
        ? VocabEntries(VOCAB_KINDS.values, sources).find((row) => row.id === operand.f)
        : undefined;
    if (!entry)
    {
        err(path, `Expected a number or a value source, got ${describe(operand)}`);
        return;
    }
    checkAllowedFields(operand, entry, path, err);
    MissingRequiredFields(operand, entry, path).forEach((problem) => err(path, problem));
    if (entry.of && operand.of !== undefined && !entry.of.includes(operand.of))
    {
        err(`${path}.of`, `Unknown entity ref '${operand.of}' (allowed: ${entry.of.join(', ')})`);
    }
    if (operand.f === 'count')
    {
        checkCountFilters(operand, path, vctx);
    }
    checkValueKeys(operand, entry, path, vctx);
}

function validateCompare(pred, path, vctx)
{
    const { err } = vctx;
    if (!Array.isArray(pred.args) || pred.args.length !== COMPARE_PARTS)
    {
        err(`${path}.args`, 'compare needs [value, operator, value]');
        return;
    }
    const operatorIds = VocabIds(VOCAB_KINDS.operators);
    if (!operatorIds.includes(pred.args[OPERATOR_POSITION]))
    {
        err(
            `${path}.args[${OPERATOR_POSITION}]`,
            `Unknown operator '${pred.args[OPERATOR_POSITION]}' `
                + `(allowed: ${operatorIds.join(', ')})`,
        );
    }
    ValidateValueOperand(pred.args[0], `${path}.args[0]`, vctx);
    ValidateValueOperand(pred.args[COMPARE_PARTS - 1], `${path}.args[${COMPARE_PARTS - 1}]`, vctx);
}

function validateTagOn(pred, path, vctx)
{
    if (typeof pred.tag !== 'string' || !vctx.nodeIds?.has(pred.tag))
    {
        vctx.err(
            `${path}.tag`,
            `Unknown tag '${pred.tag}' - not a node in games/ashenspire/content/nodes.csv`,
        );
    }
}

function validateInZone(pred, path, vctx)
{
    const cardRefs = condition('conditions', 'inZone').cards ?? [];
    if (!cardRefs.includes(pred.card))
    {
        vctx.err(
            `${path}.card`,
            `Unknown card ref '${pred.card}' (allowed: ${cardRefs.join(', ')})`,
        );
    }
    if (!PILES.includes(pred.zone))
    {
        vctx.err(`${path}.zone`, `Unknown card zone '${pred.zone}' (allowed: ${PILES.join(', ')})`);
    }
    if (OPPONENT_SIDES.includes(pred.of))
    {
        vctx.warn?.(
            path,
            `'${pred.of}' reads an opponent's card zones, which a fight does not hold`,
        );
    }
}

function validateMacroReference(pred, path, vctx)
{
    const known = VocabMacros(VOCAB_KINDS.conditions).map((macro) => macro.id);
    if (!known.includes(pred.id))
    {
        vctx.err(`${path}.id`, `Dangling reference: unknown condition macro '${pred.id}'`);
    }
}

const CHECKS = Object.freeze({
    compare: validateCompare,
    tagOn: validateTagOn,
    inZone: validateInZone,
    macro: validateMacroReference,
});

/** Runs the check a condition-tree condition has; true when pred.p is one of them. */
export function ValidateConditionTree(pred, path, vctx)
{
    const check = CHECKS[pred.p];
    if (!check)
    {
        return false;
    }
    check(pred, path, vctx);
    return true;
}

/** Runs the full condition checks over every macro body: a macro is a rule's condition by name. */
export function ValidateConditionMacros(vctx, validatePredicate)
{
    for (const macro of VocabMacros(VOCAB_KINDS.conditions))
    {
        validatePredicate(macro.body, `${MACRO_PATH_PREFIX}${macro.id}`, vctx);
    }
}
