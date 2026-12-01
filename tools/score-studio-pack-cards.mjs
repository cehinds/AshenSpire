// tools/score-studio-pack-cards.mjs: the card half of a Studio Save.
// It merges card changes by id into the game's card file and rebuilds what the game reads.
// Its rules, steps and messages live in score-studio-pack-cards.json.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import packCardsTable from './score-studio-pack-cards.json' with { type: 'json' };
import {
    StudioCardChangeKeys,
    StudioPackCardIdKey,
    StudioPackCardIdPrefixes,
    IsStudioPackCardId,
    StudioCardExtraFieldTypes,
} from './score-studio/studioSaveFiles.js';
import { SCHEMAS } from '../src/model/schemas.js';
import { FillTemplate } from '../src/model/textTemplate.js';

const bytesPerMebibyte = 1024 * 1024;
const schemaTable = packCardsTable.schema;
const messages = packCardsTable.messages;
const variantsTable = packCardsTable.resourceVariants;
const cardFields = SCHEMAS.card.fields;

/** The words score-studio-save.mjs uses for a card write's lock and failures. */
export const PackCardsSaveText = Object.freeze({ ...packCardsTable.saveText });
export const PackResourceVariantsPath = variantsTable.path;
export const PackResourceVariantsWriteName = variantsTable.writeName;

export const PackCardsBuildSteps = Object.freeze(
    packCardsTable.buildSteps.steps.map((step) => Object.freeze([...step])),
);

function listText(items)
{
    return items.join(packCardsTable.listSeparator);
}

function isPlainObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value)
{
    return typeof value === 'string' && Boolean(value);
}

function isAuthoredKey(key)
{
    return key !== StudioPackCardIdKey && !key.startsWith(packCardsTable.privateKeyMark);
}

function namespaceRule()
{
    return StudioPackCardIdPrefixes.join(packCardsTable.namespaceSeparator);
}

function changeShapeProblem(change)
{
    if (!isPlainObject(change))
    {
        return messages.notChangeArray;
    }
    const extraKeys = Object.keys(change).filter((key) => !StudioCardChangeKeys.includes(key));
    if (extraKeys.length)
    {
        return FillTemplate(messages.disallowedKeys, { keys: listText(extraKeys) });
    }
    const hasShape = isPlainObject(change.set) && Array.isArray(change.unset);
    return hasShape
        ? null
        : FillTemplate(messages.needsShape, { id: change.id });
}

function changeKeysProblem(change)
{
    const setKeys = Object.keys(change.set);
    const badKeys = [
        ...setKeys,
        ...change.unset,
    ].filter((key) => !isNonEmptyString(key) || !isAuthoredKey(key));
    if (badKeys.length)
    {
        return FillTemplate(messages.forbiddenKeys, {
            id: change.id,
            keys: listText(badKeys),
        });
    }
    const bothWays = change.unset.filter((key) => setKeys.includes(key));
    return bothWays.length
        ? FillTemplate(messages.setAndUnset, {
            id: change.id,
            keys: listText(bothWays),
        })
        : null;
}

function jsonTypeOf(value)
{
    if (Array.isArray(value))
    {
        return schemaTable.arrayType;
    }
    return value === null
        ? schemaTable.nullType
        : typeof value;
}

function expectedTypeOf(key)
{
    const field = cardFields[key];
    if (!field)
    {
        return StudioCardExtraFieldTypes[key] ?? null;
    }
    return schemaTable.kindTypes[field.k] ?? schemaTable.uncheckedType;
}

function fieldValueProblem(key, value)
{
    const isKnown = key in cardFields || key in StudioCardExtraFieldTypes;
    if (!isKnown)
    {
        return FillTemplate(messages.notCardField, { key });
    }
    const expected = expectedTypeOf(key);
    const isUnchecked = expected === schemaTable.uncheckedType;
    const typeMatches = isUnchecked || jsonTypeOf(value) === expected;
    const isBadNumber = expected === schemaTable.numberType && !Number.isFinite(value);
    if (!typeMatches || isBadNumber)
    {
        return FillTemplate(messages.wrongType, {
            key,
            type: expected,
        });
    }
    const field = cardFields[key];
    const isEnumMiss = field?.k === schemaTable.enumKind && !field.values.includes(value);
    return isEnumMiss
        ? FillTemplate(messages.notEnumValue, {
            key,
            values: listText(field.values),
        })
        : null;
}

function requiredUnsetProblem(key)
{
    const field = cardFields[key];
    return field && !field.opt
        ? FillTemplate(messages.requiredField, { key })
        : null;
}

// Each set value has its field's JSON type (and enum value); required fields stay.
function changeValuesProblem(change)
{
    const setProblems = Object.entries(change.set)
        .map(([key, value]) => fieldValueProblem(key, value));
    const unsetProblems = change.unset.map(requiredUnsetProblem);
    const problem = [
        ...setProblems,
        ...unsetProblems,
    ].find(Boolean);
    return problem
        ? FillTemplate(messages.changeProblem, {
            id: change.id,
            problem,
        })
        : null;
}

function cardChangeProblem(change)
{
    const shapeProblem = changeShapeProblem(change);
    if (shapeProblem)
    {
        return shapeProblem;
    }
    if (!IsStudioPackCardId(change.id))
    {
        return FillTemplate(messages.idOutsideNamespaces, {
            id: change.id,
            namespaces: namespaceRule(),
        });
    }
    return changeKeysProblem(change) ?? changeValuesProblem(change);
}

function removedIdsProblem(removedCardIds, changedIds)
{
    if (!Array.isArray(removedCardIds) || !removedCardIds.every(isNonEmptyString))
    {
        return messages.removedNotIds;
    }
    const outside = removedCardIds.filter((id) => !IsStudioPackCardId(id));
    if (outside.length)
    {
        return FillTemplate(messages.removedOutsideNamespaces, {
            ids: listText(outside),
            namespaces: namespaceRule(),
        });
    }
    const changedAndRemoved = removedCardIds.filter((id) => changedIds.includes(id));
    return changedAndRemoved.length
        ? FillTemplate(messages.changedAndRemoved, { ids: listText(changedAndRemoved) })
        : null;
}

/** The first problem with a Save's card data, or null: shape, keys and id namespaces. */
export function PackCardDataProblem(data)
{
    if (!Array.isArray(data.cards))
    {
        return messages.notChangeArray;
    }
    const changeProblem = data.cards.map(cardChangeProblem).find(Boolean);
    if (changeProblem)
    {
        return changeProblem;
    }
    const changedIds = data.cards.map((change) => change.id);
    if (new Set(changedIds).size !== changedIds.length)
    {
        return messages.duplicateId;
    }
    return removedIdsProblem(data.removedCardIds, changedIds);
}

function applyCardChange(card, change)
{
    const changed = {
        ...card,
        ...change.set,
    };
    for (const key of change.unset)
    {
        delete changed[key];
    }
    return changed;
}

function addedCard(change)
{
    if (change.unset.length || !isNonEmptyString(change.set[packCardsTable.nameKey]))
    {
        throw new Error(FillTemplate(messages.newCardNeedsName, { id: change.id }));
    }
    return {
        [StudioPackCardIdKey]: change.id,
        ...change.set,
    };
}

// Each card keeps its place and key order; changed keys are replaced, new keys go last.
export function MergePackCards(packCards, data)
{
    if (!Array.isArray(packCards))
    {
        throw new Error(messages.notCardArray);
    }
    const removed = new Set(data.removedCardIds);
    const changeById = new Map(data.cards.map((change) => [change.id, change]));
    const packIds = new Set(packCards.map((card) => card.id));
    const kept = packCards
        .filter((card) => !removed.has(card.id))
        .map((card) =>
            changeById.has(card.id)
                ? applyCardChange(card, changeById.get(card.id))
                : card
        );
    const added = data.cards
        .filter((change) => !packIds.has(change.id))
        .map(addedCard);
    return [
        ...kept,
        ...added,
    ];
}

/** The card file's new text: the same indented JSON, so untouched cards keep their bytes. */
export function MergedPackCardsText(packText, data)
{
    const merged = MergePackCards(JSON.parse(packText), data);
    const mergedJson = JSON.stringify(merged, null, packCardsTable.jsonIndent);
    return `${mergedJson}${packCardsTable.lineEnd}`;
}

function numericCardCost(card, field, fallback = 0)
{
    const value = card?.[field];
    return Number.isFinite(value)
        ? value
        : fallback;
}

function cardResourceVariants(card)
{
    const stamina = numericCardCost(card, 'staminaCost', numericCardCost(card, 'cost', 0));
    const mana = numericCardCost(card, 'manaCost', 0);
    const rows = variantsTable.entries.map((entry) =>
    {
        const sp = entry.sp
            ? stamina
            : 0;
        const mp = entry.mp
            ? mana
            : 0;
        return [
            entry.key,
            {
                cost: sp,
                staminaCost: sp,
                manaCost: mp,
            },
        ];
    });
    return Object.fromEntries(rows);
}

function changeTouchesCost(change)
{
    const touched = [
        ...Object.keys(change.set),
        ...change.unset,
    ];
    return touched.some((key) => variantsTable.costFields.includes(key));
}

/** Syncs disabled-resource variants for added, re-priced, or removed pack cards. */
export function MergedResourceVariantsText(variantsText, mergedCards, data)
{
    const variants = JSON.parse(variantsText);
    const cardById = new Map(mergedCards.map((card) => [card.id, card]));
    let changed = false;
    for (const removedId of data.removedCardIds || [])
    {
        if (removedId in variants)
        {
            delete variants[removedId];
            changed = true;
        }
    }
    for (const change of data.cards || [])
    {
        const card = cardById.get(change.id);
        if (!card)
        {
            continue;
        }
        const needsSync = !(change.id in variants) || changeTouchesCost(change);
        if (!needsSync)
        {
            continue;
        }
        variants[change.id] = cardResourceVariants(card);
        changed = true;
    }
    if (!changed)
    {
        return variantsText;
    }
    const mergedJson = JSON.stringify(variants, null, packCardsTable.jsonIndent);
    return `${mergedJson}${packCardsTable.lineEnd}`;
}

function filesUnder(pathOf, relativeDir)
{
    if (!existsSync(pathOf(relativeDir)))
    {
        return [];
    }
    const entries = readdirSync(pathOf(relativeDir), { withFileTypes: true });
    return entries.flatMap((entry) =>
    {
        const relativePath = [
            relativeDir,
            entry.name,
        ].join(packCardsTable.pathSeparator);
        return entry.isDirectory()
            ? filesUnder(pathOf, relativePath)
            : [relativePath];
    });
}

function treeFiles(pathOf)
{
    return packCardsTable.buildOutputs.trees.flatMap((tree) => filesUnder(pathOf, tree));
}

function snapshotBuildOutputs(pathOf)
{
    const snapshots = new Map();
    const outputFiles = [
        ...packCardsTable.buildOutputs.files,
        ...treeFiles(pathOf),
    ];
    for (const relativePath of outputFiles)
    {
        const target = pathOf(relativePath);
        snapshots.set(
            relativePath,
            existsSync(target)
                ? readFileSync(target)
                : null,
        );
    }
    return snapshots;
}

function restoreBuildOutputs(pathOf, snapshots)
{
    for (const relativePath of treeFiles(pathOf))
    {
        if (!snapshots.has(relativePath))
        {
            rmSync(pathOf(relativePath), { force: true });
        }
    }
    for (const [relativePath, bytes] of snapshots)
    {
        const target = pathOf(relativePath);
        if (bytes === null)
        {
            rmSync(target, { force: true });
            continue;
        }
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, bytes);
    }
}

function stepLabel(step)
{
    const command = [
        packCardsTable.stepCommand,
        ...step,
    ];
    return command.join(packCardsTable.stepSeparator);
}

/** Runs one build step with node in rootDir; throws with the step's output when it fails. */
export function RunPackCardsBuildStep(rootDir, step, env)
{
    const [script, ...args] = step;
    const result = spawnSync(process.execPath, [script, ...args], {
        cwd: rootDir,
        env,
        encoding: packCardsTable.textEncoding,
        windowsHide: true,
        maxBuffer: packCardsTable.stepOutput.maxMebibytes * bytesPerMebibyte,
    });
    if (result.status === 0)
    {
        return;
    }
    const errorMessage = result.error?.message;
    const output = result.stderr || result.stdout || errorMessage || '';
    throw new Error(FillTemplate(messages.stepFailed, {
        step: stepLabel(step),
        output: output.trim().slice(-packCardsTable.stepOutput.limitChars),
    }));
}

// Runs every build step; on a failure the build outputs get their old bytes back.
// runStep(step) is the test seam; it returns the commands it ran, as typed.
export function RebuildFromPackCards(pathOf, runStep)
{
    const snapshots = snapshotBuildOutputs(pathOf);
    const rebuilt = [];
    try
    {
        for (const step of PackCardsBuildSteps)
        {
            runStep(step);
            rebuilt.push(stepLabel(step));
        }
    }
    catch (error)
    {
        restoreBuildOutputs(pathOf, snapshots);
        throw error;
    }
    return rebuilt;
}
