// src/model/attributeMigrationLeftovers.js — rewrites the retired attribute ids that sit in
// enemy weights, deck requirements, card grades, face-text labels and item roll lists.
// The core planner passes its lookup and shared helpers in; every key and label is config.

import { attributeMigrationConfig } from '../content/generated/attributeMigrationConfig.js';
import { GetRepoPath } from './pathRegistry.js';

const {
    numbers: NUMS,
    tokens: TOKENS,
    pathKeys: PATH_KEYS,
    recordPresets: RECORD_PRESETS,
    leftovers: LEFTOVERS,
} = attributeMigrationConfig;

function sameJson(left, right)
{
    return JSON.stringify(left) === JSON.stringify(right);
}

function buildEntry(label, before, after)
{
    return {
        label,
        before: JSON.stringify(before),
        after: JSON.stringify(after),
    };
}

function joinLabel(...parts)
{
    return parts.join(LEFTOVERS.labelSeparator);
}

function migrateActionCostRows(table, lookup, helpers)
{
    const { rowKey, shiftKey } = LEFTOVERS.actionCosts;
    const jobs = [
        {
            key: rowKey,
            label: TOKENS.actionCostsRowLabel,
            migrate: row => helpers.migrateDerivedStatRow(row, lookup),
        },
        {
            key: shiftKey,
            label: TOKENS.actionCostsShiftLabel,
            migrate: record => helpers.migrateAttributeRecord(
                record,
                lookup,
                RECORD_PRESETS.partialInt,
            ),
        },
    ];
    const entries = [];
    for (const job of jobs)
    {
        const before = table[job.key];
        const after = helpers.isPlainObject(before) ? job.migrate(before) : before;
        if (sameJson(before, after))
        {
            continue;
        }
        table[job.key] = after;
        entries.push(buildEntry(job.label, before, after));
    }
    return entries;
}

function migrateDeckRequirements(deck, lookup, helpers)
{
    const { itemsKey, rawKey, requirementsKey, attributesKey } = LEFTOVERS.studioDecks;
    const items = Array.isArray(deck[itemsKey])
        ? deck[itemsKey]
        : [];
    const entries = [];
    for (const item of items)
    {
        const requirements = item?.[rawKey]?.[requirementsKey];
        const before = requirements?.[attributesKey];
        if (!helpers.isPlainObject(before))
        {
            continue;
        }
        const after = helpers.migrateAttributeRecord(before, lookup, RECORD_PRESETS.partialInt);
        if (sameJson(before, after))
        {
            continue;
        }
        requirements[attributesKey] = after;
        const label = joinLabel(TOKENS.studioDeckRequirementsLabel, item.id);
        entries.push(buildEntry(label, before, after));
    }
    return entries;
}

function migrateModList(holder, label, lookup, helpers)
{
    const before = holder[TOKENS.modsKey];
    if (!Array.isArray(before))
    {
        return [];
    }
    const after = before.map(modString => helpers.migrateModString(modString, lookup));
    if (sameJson(before, after))
    {
        return [];
    }
    holder[TOKENS.modsKey] = after;
    return [buildEntry(label, before, after)];
}

function migrateDeckMods(deck, lookup, helpers)
{
    const { itemsKey, rawKey } = LEFTOVERS.studioDecks;
    const items = Array.isArray(deck[itemsKey])
        ? deck[itemsKey]
        : [];
    return items.flatMap(item =>
    {
        const label = joinLabel(TOKENS.studioDeckModsLabel, item.id);
        return [item, item[rawKey]]
            .filter(helpers.isPlainObject)
            .flatMap(holder => migrateModList(holder, label, lookup, helpers));
    });
}

function migrateDeckItems(deck, lookup, helpers)
{
    return [
        ...migrateDeckRequirements(deck, lookup, helpers),
        ...migrateDeckMods(deck, lookup, helpers),
    ];
}

function listChangeAttributes(effects)
{
    if (!Array.isArray(effects))
    {
        return [];
    }
    return effects.flatMap(effect =>
    {
        const own = effect?.op === TOKENS.changeAttributeOp
            ? [effect.attribute]
            : [];
        return [...own, ...listChangeAttributes(effect?.effects)];
    });
}

function migrateGradeEffects(family, gradeIndex, lookup, helpers)
{
    const { effectsKey } = LEFTOVERS.progression;
    const grade = family[LEFTOVERS.progression.gradesKey][gradeIndex];
    const before = listChangeAttributes(grade?.[effectsKey]);
    if (before.length === NUMS.zero)
    {
        return null;
    }
    grade[effectsKey] = helpers.migrateCardEffectsArray(grade[effectsKey], lookup, []);
    const after = listChangeAttributes(grade[effectsKey]);
    return sameJson(before, after)
        ? null
        : buildEntry(joinLabel(family.id, gradeIndex), before, after);
}

function migrateProgressionFamilies(families, lookup, helpers)
{
    if (!Array.isArray(families))
    {
        return [];
    }
    const entries = [];
    for (const family of families)
    {
        const grades = family[LEFTOVERS.progression.gradesKey];
        const gradeCount = Array.isArray(grades)
            ? grades.length
            : NUMS.zero;
        for (let gradeIndex = NUMS.zero; gradeIndex < gradeCount; gradeIndex += NUMS.one)
        {
            entries.push(migrateGradeEffects(family, gradeIndex, lookup, helpers));
        }
    }
    return entries.filter(Boolean);
}

function migrateAbbreviations(config, lookup, helpers)
{
    const key = LEFTOVERS.abbreviationsKey;
    const before = config[key];
    if (!helpers.isPlainObject(before))
    {
        return [];
    }
    const after = Object.fromEntries(
        lookup.targetAttributes.map(attr => [attr.id, attr.shortLabel]),
    );
    if (sameJson(before, after))
    {
        return [];
    }
    config[key] = after;
    return [buildEntry(TOKENS.abbreviationsLabel, before, after)];
}

const FILE_JOBS = Object.freeze([
    { path: GetRepoPath(PATH_KEYS.actionCosts), migrate: migrateActionCostRows },
    { path: GetRepoPath(PATH_KEYS.studioDecks), migrate: migrateDeckItems },
    { path: GetRepoPath(PATH_KEYS.progressionCardFamilies), migrate: migrateProgressionFamilies },
    { path: GetRepoPath(PATH_KEYS.cardFaceTextConfig), migrate: migrateAbbreviations },
]);

/** Plans the files that hold only leftover attribute ids; returns `{ path, nextText, entries }`. */
export function MigrateLeftoverFiles(filesMap, lookup, helpers)
{
    const results = [];
    for (const job of FILE_JOBS)
    {
        if (filesMap[job.path] === undefined)
        {
            continue;
        }
        const parsed = JSON.parse(filesMap[job.path]);
        const entries = job.migrate(parsed, lookup, helpers);
        if (entries.length > NUMS.zero)
        {
            results.push({ path: job.path, nextText: helpers.stableJson(parsed), entries });
        }
    }
    return results;
}
