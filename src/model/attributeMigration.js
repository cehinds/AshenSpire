// src/model/attributeMigration.js — pure, headless retroactive attribute migration planner & transformer.
// Supports arbitrary attribute renames, merges (many-to-one with explicit merge policy), splits,
// additions, and removals across all authored content, CSVs, packs, and engine defaults.

import { attributeMigrationConfig } from '../content/generated/attributeMigrationConfig.js';
import { EvaluatePolicyAggregate } from './formulaEngine.js';
import { ToTargetIds, TargetsValue } from './attributeMigrationTargets.js';
import {
    MigrateElementAttributes,
    MigrateItemStatOptions,
    MigrateLeftoverFiles,
} from './attributeMigrationLeftovers.js';
import {
    GetFolderGroup,
    GetPathGroup,
    GetRepoFolder,
    GetRepoPath,
    PathHasExtension,
    PathInFolder,
} from './pathRegistry.js';

const {
    numbers: MIG_NUMS,
    flags: MIG_FLAGS,
    policyIds: POLICY_IDS,
    legacyStatModFields: LEGACY_STAT_MOD_FIELDS,
    derivedRulesetVersion: DERIVED_RULESET_VERSION,
    defaultPlayerPointBudget: DEFAULT_PLAYER_POINT_BUDGET,
    defaultHpPerLevel: DEFAULT_HP_PER_LEVEL,
    defaultMpPerLevel: DEFAULT_MP_PER_LEVEL,
    defaultCategory: DEFAULT_CATEGORY,
    pathCategoryRules: CATEGORY_RULES,
    delimiters: DELIMS,
    tokens: TOKENS,
    patterns: PATTERNS,
    skipLegacyScan: SKIP_LEGACY_SCAN,
    recordPresets: RECORD_PRESETS,
    pathKeys: PATH_KEYS,
} = attributeMigrationConfig;

const ID_SANITIZE_REGEX = new RegExp(
    attributeMigrationConfig.idSanitizePattern,
    TOKENS.regexFlagsGlobal,
);
const SELF_STAT_MOD_REGEX = new RegExp(PATTERNS.selfStatMod);
const SELF_ATTR_MOD_REGEX = new RegExp(PATTERNS.selfAttrMod);
const KEY_SCAN_STRIP_REGEX = new RegExp(PATTERNS.keyScanStrip, TOKENS.regexFlagsGlobal);
const REQUIREMENT_CSV_REGEX = new RegExp(PATTERNS.requirementCsv, TOKENS.regexFlagsGlobal);
const LINE_BREAK_REGEX = new RegExp(PATTERNS.lineBreak);
const QUOTE_GLOBAL_REGEX = new RegExp(DELIMS.quote, TOKENS.regexFlagsGlobal);

const MIG_PATHS = Object.freeze({
    attributes: GetRepoPath(PATH_KEYS.attributes),
    attributeRules: GetRepoPath(PATH_KEYS.attributeRules),
    creationModes: GetRepoPath(PATH_KEYS.creationModes),
    derivedStatRules: GetRepoPath(PATH_KEYS.derivedStatRules),
    balanceClassLevelBonus: GetRepoPath(PATH_KEYS.balanceClassLevelBonus),
    balanceSkill: GetRepoPath(PATH_KEYS.balanceSkill),
    balanceLevelUp: GetRepoPath(PATH_KEYS.balanceLevelUp),
    balanceProgression: GetRepoPath(PATH_KEYS.balanceProgression),
    spellTraditions: GetRepoPath(PATH_KEYS.spellTraditions),
    fixCoreMechanics: GetRepoPath(PATH_KEYS.fixCoreMechanics),
    equipmentRequirements: GetRepoPath(PATH_KEYS.equipmentRequirements),
    equipMods: GetRepoPath(PATH_KEYS.equipMods),
    weapons: GetRepoPath(PATH_KEYS.weapons),
    outfits: GetRepoPath(PATH_KEYS.outfits),
    equipmentTypes: GetRepoPath(PATH_KEYS.equipmentTypes),
    itemProperties: GetRepoPath(PATH_KEYS.itemProperties),
    itemUpgradeChanges: GetRepoPath(PATH_KEYS.itemUpgradeChanges),
    scoring: GetRepoPath(PATH_KEYS.scoring),
    coreStats: GetRepoPath(PATH_KEYS.coreStats),
    coreCharacters: GetRepoPath(PATH_KEYS.coreCharacters),
    coreGear: GetRepoPath(PATH_KEYS.coreGear),
    coreEnemyRelics: GetRepoPath(PATH_KEYS.coreEnemyRelics),
    templates: GetRepoPath(PATH_KEYS.templates),
    moduleCardsDefaults: GetRepoPath(PATH_KEYS.moduleCardsDefaults),
    moduleCharactersDefaults: GetRepoPath(PATH_KEYS.moduleCharactersDefaults),
    moduleGearDefaults: GetRepoPath(PATH_KEYS.moduleGearDefaults),
    actEnemyFiles: GetPathGroup(PATH_KEYS.actEnemyGroup),
    packCardFiles: GetPathGroup(PATH_KEYS.packCardGroup),
    gearModCsvFiles: Object.freeze([
        GetRepoPath(PATH_KEYS.weapons),
        GetRepoPath(PATH_KEYS.outfits),
    ]),
    charSheetFolders: GetFolderGroup(PATH_KEYS.charSheetFoldersGroup),
    skipScanFiles: SKIP_LEGACY_SCAN.fileKeys.map(GetRepoPath),
    skipScanFolders: SKIP_LEGACY_SCAN.folderKeys.map(GetRepoFolder),
});

export const MERGE_POLICIES = Object.freeze(attributeMigrationConfig.mergePolicies);

export const DEFAULT_5_TO_4_MIGRATION = Object.freeze(
    attributeMigrationConfig.defaultFiveToFourMigration,
);

const DERIVED_NON_ATTR_KEYS = new Set(attributeMigrationConfig.derivedNonAttrKeys);
const NON_ATTR_STAT_KEYS = new Set(attributeMigrationConfig.nonAttrStatKeys);
const RATING_NON_ATTR_KEYS = new Set(attributeMigrationConfig.ratingNonAttrKeys);

const DERIVED_ROW_OPTIONS = Object.freeze({
    ...RECORD_PRESETS.derivedRow,
    nonAttrKeys: DERIVED_NON_ATTR_KEYS,
});
const ITEM_STATS_OPTIONS = Object.freeze({
    ...RECORD_PRESETS.itemStats,
    nonAttrKeys: NON_ATTR_STAT_KEYS,
});
const GEAR_POINT_VALUES_OPTIONS = Object.freeze({
    ...RECORD_PRESETS.gearPointValues,
    nonAttrKeys: RATING_NON_ATTR_KEYS,
});
const GEAR_POINTS_OPTIONS = Object.freeze({
    ...RECORD_PRESETS.gearPoints,
    nonAttrKeys: RATING_NON_ATTR_KEYS,
});

function isPlainObject(value)
{
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Combine numeric values from merged source attributes under an explicit Merge Policy. */
export function MergeNumericValues(
    entries,
    policy = attributeMigrationConfig.defaultPolicy,
    weights = null,
    defaultValue = attributeMigrationConfig.startingValue,
    integer = MIG_FLAGS.yes,
)
{
    const fallbackVal = policy === POLICY_IDS.reset
        ? (Number.isFinite(defaultValue) ? defaultValue : attributeMigrationConfig.startingValue)
        : (Number.isFinite(defaultValue) ? defaultValue : attributeMigrationConfig.firstSliceIndex);
    return EvaluatePolicyAggregate({
        entries,
        policy,
        weights,
        defaultValue: fallbackVal,
        defaultWeight: attributeMigrationConfig.defaultWeight,
        integer,
        precisionScale: attributeMigrationConfig.precisionScale,
    });
}

const CLEAN_SHORT_REGEX = new RegExp(
    attributeMigrationConfig.cleanShortPattern,
    PATTERNS.globalFlag,
);

function statModFieldForAttr(attrDef)
{
    const {
        firstSliceIndex,
        shortLabelLength,
        capitalizeIndex,
        capitalizeTailIndex,
        statModPrefix,
    } = attributeMigrationConfig;
    const raw = (
        attrDef.shortLabel || attrDef.id.slice(firstSliceIndex, shortLabelLength)
    ).toLowerCase();
    const clean = raw.replace(CLEAN_SHORT_REGEX, DELIMS.empty);
    const head = clean[capitalizeIndex].toUpperCase();
    return `${statModPrefix}${head}${clean.slice(capitalizeTailIndex)}`;
}

function buildLookupTables(sourceAttributes, plan)
{
    const {
        defaultPolicy,
        disclosure: defaultDisclosure,
        firstSliceIndex,
        orderStep,
        shortLabelLength,
        startingValue: defaultStarting,
    } = attributeMigrationConfig;
    const targetAttributes = (plan.targetAttributes || [])
        .map((attr, index) => ({
            id: String(attr.id).trim(),
            label: String(attr.label || attr.id).trim(),
            shortLabel: String(
                attr.shortLabel || attr.id.slice(firstSliceIndex, shortLabelLength).toUpperCase(),
            ).trim(),
            order: Number.isInteger(attr.order)
                ? attr.order
                : index + orderStep,
            disclosure: attr.disclosure || defaultDisclosure,
            sense: String(attr.sense || DELIMS.empty).trim()
                || `${attr.label || attr.id} attribute.`,
            ...(attr.icon ? { icon: attr.icon } : {}),
            ...(attr.color ? { color: attr.color } : {}),
            ...(Number.isFinite(attr.startingValue) ? { startingValue: attr.startingValue } : {}),
            ...(Array.isArray(attr.triggeredRules) && attr.triggeredRules.length > firstSliceIndex
                ? { triggeredRules: structuredClone(attr.triggeredRules) }
                : {}),
        }))
        .sort((left, right) => left.order - right.order);

    const targetIds = targetAttributes.map(attr => attr.id);
    const targetById = new Map(targetAttributes.map(attr => [attr.id, attr]));
    const sourceById = new Map((sourceAttributes || []).map(attr => [attr.id, attr]));
    const sourceIds = (sourceAttributes || []).map(attr => attr.id);

    const oldToNew = new Map();
    const newToGroup = new Map();
    for (const mapping of plan.mappings || [])
    {
        const targets = ToTargetIds(mapping.to).filter(id => targetById.has(id));
        if (!targets.length)
        {
            continue;
        }
        const to = targets[MIG_NUMS.zero];
        const fromList = (Array.isArray(mapping.from) ? mapping.from : [mapping.from])
            .map(id => String(id || DELIMS.empty).trim())
            .filter(Boolean);
        const policy = MERGE_POLICIES.includes(mapping.policy)
            ? mapping.policy
            : defaultPolicy;
        const group = {
            from: fromList,
            to,
            targets,
            policy,
            weights: isPlainObject(mapping.weights) ? { ...mapping.weights } : null,
            defaultValue: Number.isFinite(mapping.defaultValue)
                ? mapping.defaultValue
                : (targetById.get(to)?.startingValue ?? defaultStarting),
        };
        targets.forEach(targetId => newToGroup.set(targetId, group));
        for (const oldId of fromList)
        {
            oldToNew.set(oldId, group);
        }
    }

    const mappedFromIds = (plan.mappings || []).flatMap(mapping => mapping.from);
    const retiredIds = [...new Set([...sourceIds, ...mappedFromIds])]
        .filter(id => !targetIds.includes(id));

    const oldStatModField = new Map();
    for (const attr of sourceAttributes || [])
    {
        oldStatModField.set(statModFieldForAttr(attr), attr.id);
    }
    for (const [legacyAttr, modField] of Object.entries(LEGACY_STAT_MOD_FIELDS))
    {
        oldStatModField.set(modField, legacyAttr);
    }

    const newStatModField = new Map(
        targetAttributes.map(attr => [attr.id, statModFieldForAttr(attr)]),
    );

    return {
        targetAttributes,
        targetIds,
        targetById,
        sourceById,
        sourceIds,
        oldToNew,
        newToGroup,
        retiredIds,
        oldStatModField,
        newStatModField,
    };
}

// Every target an old id maps to (a split has several); empty when it maps nowhere.
function mapAttributeIds(oldId, lookup)
{
    if (lookup.oldToNew.has(oldId))
    {
        return lookup.oldToNew.get(oldId).targets;
    }
    if (lookup.targetById.has(oldId))
    {
        return [oldId];
    }
    return [];
}

// Single-id sites take the first target.
function mapAttributeId(oldId, lookup)
{
    return mapAttributeIds(oldId, lookup)[MIG_NUMS.zero] ?? null;
}

// Id-list sites keep every target, once each.
function mapAttributeIdList(ids, lookup)
{
    return [...new Set(ids.flatMap(id => mapAttributeIds(id, lookup)))];
}

function migrateAttributeRecord(record, lookup, options = {})
{
    if (!isPlainObject(record))
    {
        return record;
    }
    const {
        includeAllTargets = MIG_FLAGS.no,
        defaultMissing = MIG_NUMS.one,
        integer = MIG_FLAGS.yes,
        preserveNonAttrKeys = MIG_FLAGS.no,
        nonAttrKeys = null,
    } = options;
    const out = {};
    const buckets = new Map();

    for (const [key, rawVal] of Object.entries(record))
    {
        const isKnownAttr = lookup.oldToNew.has(key)
            || lookup.sourceById.has(key)
            || lookup.targetById.has(key);
        const isNonAttr = nonAttrKeys ? nonAttrKeys.has(key) : !isKnownAttr;
        if (preserveNonAttrKeys && isNonAttr)
        {
            out[key] = rawVal;
            continue;
        }
        if (!Number.isFinite(Number(rawVal)))
        {
            continue;
        }
        for (const targetId of mapAttributeIds(key, lookup))
        {
            const list = buckets.get(targetId) || [];
            list.push({ id: key, value: Number(rawVal) });
            buckets.set(targetId, list);
        }
    }

    const orderedKeys = includeAllTargets
        ? lookup.targetIds
        : lookup.targetIds.filter(id => buckets.has(id));

    for (const targetId of orderedKeys)
    {
        const entries = buckets.get(targetId) || [];
        const group = lookup.newToGroup.get(targetId);
        if (entries.length === MIG_NUMS.zero)
        {
            out[targetId] = defaultMissing;
            continue;
        }
        if (entries.length === MIG_NUMS.one && group?.policy !== POLICY_IDS.reset)
        {
            const firstVal = entries[MIG_NUMS.zero].value;
            out[targetId] = integer ? Math.round(firstVal) : firstVal;
            continue;
        }
        out[targetId] = MergeNumericValues(
            entries,
            group?.policy || attributeMigrationConfig.defaultPolicy,
            group?.weights,
            group?.defaultValue ?? defaultMissing,
            integer,
        );
    }
    return out;
}

function migratePriorityList(list, lookup)
{
    if (!Array.isArray(list))
    {
        return list;
    }
    const seen = new Set();
    const out = [];
    for (const mapped of mapAttributeIdList(list, lookup))
    {
        seen.add(mapped);
        out.push(mapped);
    }
    for (const id of lookup.targetIds)
    {
        if (!seen.has(id))
        {
            seen.add(id);
            out.push(id);
        }
    }
    return out;
}

function reconcileAllocationToTotal(
    values,
    targetIds,
    expectedTotal,
    floor,
    ceiling,
)
{
    const out = {};
    for (const id of targetIds)
    {
        const raw = Number.isInteger(values[id]) ? values[id] : floor;
        out[id] = Math.max(floor, Math.min(ceiling, raw));
    }
    const {
        budgetGuardDecreaseMax,
        budgetGuardIncreaseMax,
        firstSliceIndex: zero,
        orderStep: step,
    } = attributeMigrationConfig;
    let current = targetIds.reduce((sum, id) => sum + out[id], zero);
    const ranked = targetIds.slice().sort((left, right) => out[right] - out[left]);
    let guard = zero;
    while (current < expectedTotal && guard++ < budgetGuardIncreaseMax)
    {
        let moved = MIG_FLAGS.no;
        for (const id of ranked)
        {
            if (out[id] < ceiling)
            {
                out[id] += step;
                current += step;
                moved = MIG_FLAGS.yes;
                break;
            }
        }
        if (!moved)
        {
            break;
        }
    }
    while (current > expectedTotal && guard++ < budgetGuardDecreaseMax)
    {
        let moved = MIG_FLAGS.no;
        for (const id of ranked.slice().reverse())
        {
            if (out[id] > floor)
            {
                out[id] -= step;
                current -= step;
                moved = MIG_FLAGS.yes;
                break;
            }
        }
        if (!moved)
        {
            break;
        }
    }
    return out;
}

function migrateModString(modString, lookup)
{
    if (!modString || typeof modString !== 'string')
    {
        return modString;
    }
    const parts = modString.split(DELIMS.pipe).filter(Boolean);
    const mergedStatMods = new Map();
    const resultParts = [];

    for (const part of parts)
    {
        const selfStatMatch = SELF_STAT_MOD_REGEX.exec(part);
        if (selfStatMatch && lookup.oldStatModField.has(selfStatMatch[MIG_NUMS.one]))
        {
            const oldAttr = lookup.oldStatModField.get(selfStatMatch[MIG_NUMS.one]);
            const newAttr = mapAttributeId(oldAttr, lookup);
            if (newAttr)
            {
                const newField = lookup.newStatModField.get(newAttr);
                const list = mergedStatMods.get(newField) || [];
                list.push({
                    id: oldAttr,
                    value: Number(selfStatMatch[MIG_NUMS.two]),
                    attr: newAttr,
                });
                mergedStatMods.set(newField, list);
                continue;
            }
        }
        const selfAttrMatch = SELF_ATTR_MOD_REGEX.exec(part);
        if (selfAttrMatch && lookup.oldToNew.has(selfAttrMatch[MIG_NUMS.one]))
        {
            const oldAttr = selfAttrMatch[MIG_NUMS.one];
            const newAttr = mapAttributeId(oldAttr, lookup);
            if (newAttr)
            {
                const key = `${TOKENS.directKeyPrefix}${newAttr}`;
                const list = mergedStatMods.get(key) || [];
                list.push({
                    id: oldAttr,
                    value: Number(selfAttrMatch[MIG_NUMS.two]),
                    attr: newAttr,
                    direct: MIG_FLAGS.yes,
                });
                mergedStatMods.set(key, list);
                continue;
            }
        }
        resultParts.push(part);
    }

    for (const [fieldKey, entries] of mergedStatMods.entries())
    {
        const attrId = entries[MIG_NUMS.zero].attr;
        const group = lookup.newToGroup.get(attrId);
        const combined = entries.length === MIG_NUMS.one
            ? entries[MIG_NUMS.zero].value
            : MergeNumericValues(
                entries,
                group?.policy || attributeMigrationConfig.defaultPolicy,
                group?.weights,
                group?.defaultValue ?? attributeMigrationConfig.startingValue,
                MIG_FLAGS.yes,
            );
        const sign = combined >= MIG_NUMS.zero ? `+${combined}` : String(combined);
        const fieldName = entries[MIG_NUMS.zero].direct ? attrId : fieldKey;
        resultParts.push(`${TOKENS.modPrefix}${fieldName}${TOKENS.modAssign}${sign}`);
    }
    return resultParts.join(DELIMS.pipe);
}

function migrateDerivedStatRow(row, lookup)
{
    if (!isPlainObject(row))
    {
        return row;
    }
    const migrated = migrateAttributeRecord(row, lookup, DERIVED_ROW_OPTIONS);
    if (isPlainObject(row.byClass))
    {
        migrated.byClass = Object.fromEntries(
            Object.entries(row.byClass).map(([classId, classRow]) => [
                classId,
                migrateDerivedStatRow(classRow, lookup),
            ]),
        );
    }
    if (Array.isArray(row.maxOf))
    {
        const mapped = mapAttributeIdList(row.maxOf, lookup);
        if (mapped.length > MIG_NUMS.one)
        {
            migrated.maxOf = mapped;
        }
        else
        {
            delete migrated.maxOf;
        }
    }
    return migrated;
}

function migrateCardEffectsArray(effects, lookup, labelChanges)
{
    if (!Array.isArray(effects))
    {
        return effects;
    }
    return effects.map(effect =>
    {
        if (!isPlainObject(effect))
        {
            return effect;
        }
        const next = { ...effect };
        if (next.op === TOKENS.changeAttributeOp && typeof next.attribute === 'string')
        {
            const mapped = mapAttributeId(next.attribute, lookup);
            if (mapped && mapped !== next.attribute)
            {
                labelChanges.push(`changeAttribute ${next.attribute} -> ${mapped}`);
                next.attribute = mapped;
            }
        }
        if (Array.isArray(next.effects))
        {
            next.effects = migrateCardEffectsArray(next.effects, lookup, labelChanges);
        }
        return next;
    });
}

function migrateCardList(cards, lookup, entries)
{
    if (!Array.isArray(cards))
    {
        return cards;
    }
    return cards.map(card =>
    {
        if (!isPlainObject(card))
        {
            return card;
        }
        const localChanges = [];
        const next = structuredClone(card);
        if (Array.isArray(next.effects))
        {
            next.effects = migrateCardEffectsArray(next.effects, lookup, localChanges);
        }
        if (isPlainObject(next.upgrade) && Array.isArray(next.upgrade.effects))
        {
            next.upgrade.effects = migrateCardEffectsArray(
                next.upgrade.effects,
                lookup,
                localChanges,
            );
        }
        if (localChanges.length > MIG_NUMS.zero)
        {
            const oldShortLabels = [...lookup.sourceById.values()].map(a => a.shortLabel);
            if (typeof next.textTemplate === 'string')
            {
                for (const [oldId, group] of lookup.oldToNew.entries())
                {
                    const oldDef = lookup.sourceById.get(oldId);
                    const newDef = lookup.targetById.get(group.to);
                    if (oldDef && newDef && oldDef.label !== newDef.label)
                    {
                        next.textTemplate = next.textTemplate.replace(
                            new RegExp(`\\b${oldDef.label}\\b`, PATTERNS.globalFlag),
                            newDef.label,
                        );
                    }
                    const shouldRenameShort = oldDef
                        && newDef
                        && oldDef.shortLabel !== newDef.shortLabel
                        && oldShortLabels.includes(oldDef.shortLabel);
                    if (shouldRenameShort)
                    {
                        next.textTemplate = next.textTemplate.replace(
                            new RegExp(`\\b${oldDef.shortLabel}\\b`, PATTERNS.globalFlag),
                            newDef.shortLabel,
                        );
                    }
                }
            }
            entries.push({
                label: next.name || next.id || TOKENS.cardFallbackLabel,
                before: localChanges.join(DELIMS.commaSpaced),
                after: next.textTemplate || localChanges.join(DELIMS.commaSpaced),
            });
        }
        return next;
    });
}

function migrateCsvLines(text, transformRow)
{
    const eol = text.includes(DELIMS.crlf) ? DELIMS.crlf : DELIMS.lf;
    const lines = text.split(LINE_BREAK_REGEX);
    let header = null;
    const outLines = [];
    for (const line of lines)
    {
        if (!line.trim() || line.trimStart().startsWith(DELIMS.comment))
        {
            outLines.push(line);
            continue;
        }
        if (!header)
        {
            header = parseCsvLine(line);
            outLines.push(line);
            continue;
        }
        const cells = parseCsvLine(line);
        const row = Object.fromEntries(
            header.map((col, idx) => [col, cells[idx] ?? DELIMS.empty]),
        );
        const updated = transformRow(row, header);
        if (updated === null)
        {
            continue;
        }
        if (updated === row)
        {
            outLines.push(line);
        }
        else
        {
            const serialized = header
                .map(col => formatCsvCell(updated[col] ?? DELIMS.empty))
                .join(DELIMS.comma);
            outLines.push(serialized);
        }
    }
    return outLines.join(eol);
}

function parseCsvLine(line)
{
    const cells = [];
    let current = DELIMS.empty;
    let quoted = MIG_FLAGS.no;
    for (let idx = MIG_NUMS.zero; idx < line.length; idx += MIG_NUMS.one)
    {
        const ch = line[idx];
        const nextCh = line[idx + MIG_NUMS.one];
        if (ch === DELIMS.quote && quoted && nextCh === DELIMS.quote)
        {
            current += DELIMS.quote;
            idx += MIG_NUMS.one;
        }
        else if (ch === DELIMS.quote)
        {
            quoted = !quoted;
        }
        else if (ch === DELIMS.comma && !quoted)
        {
            cells.push(current);
            current = DELIMS.empty;
        }
        else
        {
            current += ch;
        }
    }
    cells.push(current);
    return cells;
}

function formatCsvCell(value)
{
    const text = String(value ?? DELIMS.empty);
    const needsQuotes = text.includes(DELIMS.comma)
        || text.includes(DELIMS.quote)
        || text.includes(DELIMS.lf);
    if (needsQuotes)
    {
        const escaped = text.replace(QUOTE_GLOBAL_REGEX, DELIMS.escapedQuote);
        return `${DELIMS.quote}${escaped}${DELIMS.quote}`;
    }
    return text;
}

function stableJson(data)
{
    return `${JSON.stringify(data, null, MIG_NUMS.jsonIndent)}${DELIMS.lf}`;
}

const RESOLVED_CATEGORY_RULES = CATEGORY_RULES.map(rule => ({
    category: rule.category,
    files: new Set((rule.fileKeys || []).map(GetRepoPath)),
    folderKeys: rule.folderKeys || [],
}));

function categoryForPath(path)
{
    for (const rule of RESOLVED_CATEGORY_RULES)
    {
        if (rule.files.has(path) || rule.folderKeys.some(key => PathInFolder(path, key)))
        {
            return rule.category;
        }
    }
    return DEFAULT_CATEGORY;
}

const LEFTOVER_HELPERS = Object.freeze({
    isPlainObject,
    mapAttributeId,
    mapAttributeIds,
    migrateAttributeRecord,
    migrateCardEffectsArray,
    migrateDerivedStatRow,
    migrateModString,
    stableJson,
});

function scanDanglingLegacyKeys(nextFiles, lookup)
{
    const retired = lookup.retiredIds;
    if (retired.length === MIG_NUMS.zero)
    {
        return [];
    }
    const findings = [];
    const keyRegex = new RegExp(
        `${DELIMS.quote}(?:${retired.join(DELIMS.pipe)})${DELIMS.quote}\\s*:`,
        TOKENS.regexFlagsGlobal,
    );
    const modFields = retired
        .map(id =>
        {
            const def = lookup.sourceById.get(id);
            const fallback = LEGACY_STAT_MOD_FIELDS[id];
            return [def ? statModFieldForAttr(def) : null, fallback].filter(Boolean);
        })
        .flat();
    const modFieldPattern = [...new Set(modFields)].join(DELIMS.pipe);
    const modRegex = modFields.length > MIG_NUMS.zero
        ? new RegExp(
            `${TOKENS.modPrefixEscaped}(?:${modFieldPattern})${TOKENS.modAssign}`,
            TOKENS.regexFlagsGlobal,
        )
        : null;

    for (const [path, text] of Object.entries(nextFiles))
    {
        const skipByFile = MIG_PATHS.skipScanFiles.some(skipPath => path === skipPath);
        const skipByFolder = MIG_PATHS.skipScanFolders.some(folder => path.includes(folder));
        if (skipByFile || skipByFolder)
        {
            continue;
        }
        if (PathHasExtension(path, PATH_KEYS.jsonExt))
        {
            const parsed = JSON.parse(text);
            const scanObj = path === MIG_PATHS.scoring
                ? {
                    items: parsed.items,
                    changeAttribute: parsed.effects?.changeAttribute,
                }
                : parsed;
            const scanText = JSON.stringify(scanObj);
            const matches = [...scanText.matchAll(keyRegex)]
                .map(match => match[MIG_NUMS.zero].replace(KEY_SCAN_STRIP_REGEX, DELIMS.empty));
            if (matches.length > MIG_NUMS.zero)
            {
                const unique = [...new Set(matches)];
                findings.push({ path, keys: unique, count: matches.length });
            }
        }
        const canScanMods = PathHasExtension(path, PATH_KEYS.csvExt)
            || PathHasExtension(path, PATH_KEYS.jsonExt);
        if (modRegex && canScanMods)
        {
            const modMatches = [...text.matchAll(modRegex)];
            if (modMatches.length > MIG_NUMS.zero)
            {
                findings.push({
                    path,
                    keys: [...new Set(modMatches.map(m => m[MIG_NUMS.zero]))],
                    count: modMatches.length,
                });
            }
        }
    }
    return findings;
}

/**
 * Pure retroactive migration planner.
 * Given a map of `{ [repoPath]: fileText }` and a `plan`, returns an itemized preview diff
 * and the exact next file contents without touching disk.
 */
export function PlanAttributeMigration(filesMap, plan = DEFAULT_5_TO_4_MIGRATION)
{
    const sourceAttributes = filesMap[MIG_PATHS.attributes]
        ? JSON.parse(filesMap[MIG_PATHS.attributes])
        : [];
    const creationModes = filesMap[MIG_PATHS.creationModes]
        ? JSON.parse(filesMap[MIG_PATHS.creationModes])
        : [];
    const lookup = buildLookupTables(sourceAttributes, plan);
    const changes = [];
    const nextFiles = { ...filesMap };

    const recordChange = (path, nextText, entries) =>
    {
        const beforeText = filesMap[path];
        if (beforeText === undefined || nextText === beforeText)
        {
            return;
        }
        nextFiles[path] = nextText;
        changes.push({
            path,
            category: categoryForPath(path),
            changeCount: Math.max(MIG_NUMS.one, entries.length),
            entries: entries.slice(MIG_NUMS.zero, MIG_NUMS.previewEntryLimit),
            nextText,
        });
    };

    // 1. games/ashenspire/content/attributes.json
    if (filesMap[MIG_PATHS.attributes])
    {
        const entries = lookup.targetAttributes.map(attr =>
        {
            const group = lookup.newToGroup.get(attr.id);
            const policyName = group?.policy || TOKENS.policyFallback;
            const beforeText = (group?.from || []).join(DELIMS.plusSpaced) || TOKENS.newMarker;
            return {
                label: `${attr.label} (${attr.shortLabel})`,
                before: beforeText,
                after: `${attr.id} (order ${attr.order}, policy: ${policyName})`,
            };
        });
        recordChange(
            MIG_PATHS.attributes,
            stableJson(lookup.targetAttributes),
            entries,
        );
    }

    if (filesMap[MIG_PATHS.attributeRules])
    {
        const rules = JSON.parse(filesMap[MIG_PATHS.attributeRules]);
        const modeMap = new Map(creationModes.map(mode => [mode.id, mode]));
        const entries = [];
        const nextPresets = {};
        for (const [modeId, classMap] of Object.entries(rules.presets || {}))
        {
            const mode = modeMap.get(modeId);
            nextPresets[modeId] = {};
            for (const [classId, alloc] of Object.entries(classMap || {}))
            {
                let migrated = migrateAttributeRecord(alloc, lookup, {
                    ...RECORD_PRESETS.fullEnemyInt,
                    defaultMissing: mode?.baseline ?? MIG_NUMS.one,
                });
                if (mode && mode.redistribution === TOKENS.fixedTotalMode)
                {
                    const floor = mode.belowBaseline === TOKENS.forbidKey
                        ? Math.max(mode.minimum, mode.baseline)
                        : mode.minimum;
                    const expectedTotal = mode.baseline * lookup.targetIds.length + mode.bonusPool;
                    migrated = reconcileAllocationToTotal(
                        migrated,
                        lookup.targetIds,
                        expectedTotal,
                        floor,
                        mode.maximum,
                    );
                }
                nextPresets[modeId][classId] = migrated;
                entries.push({
                    label: `${modeId}.${classId}`,
                    before: JSON.stringify(alloc),
                    after: JSON.stringify(migrated),
                });
            }
        }
        const migrations = [...new Set(lookup.newToGroup.values())]
            .filter(group => group.targets.length > MIG_NUMS.one
                || group.from.some(id => id !== group.to))
            .map(group =>
            {
                const defaultValObj = Number.isFinite(group.defaultValue)
                    ? { defaultValue: group.defaultValue }
                    : {};
                return {
                    from: group.from,
                    to: TargetsValue(group.targets),
                    policy: group.policy,
                    ...(group.weights ? { weights: group.weights } : {}),
                    ...defaultValObj,
                };
            });
        const nextRules = {
            ...rules,
            presets: nextPresets,
            migrations,
        };
        delete nextRules.retired;
        recordChange(MIG_PATHS.attributeRules, stableJson(nextRules), entries);
    }

    if (filesMap[MIG_PATHS.derivedStatRules])
    {
        const derived = JSON.parse(filesMap[MIG_PATHS.derivedStatRules]);
        const entries = [];
        const nextRulesObj = {};
        for (const [statId, row] of Object.entries(derived.rules || {}))
        {
            const migratedRow = migrateDerivedStatRow(row, lookup);
            nextRulesObj[statId] = migratedRow;
            entries.push({
                label: `rules.${statId}`,
                before: JSON.stringify(row),
                after: JSON.stringify(migratedRow),
            });
        }
        for (const [statId, overrideRow] of Object.entries(plan.derivedStatOverrides || {}))
        {
            const before = nextRulesObj[statId]
                ? JSON.stringify(nextRulesObj[statId])
                : TOKENS.implicitMarker;
            nextRulesObj[statId] = structuredClone(overrideRow);
            entries.push({
                label: `rules.${statId} (formula)`,
                before,
                after: JSON.stringify(overrideRow),
            });
        }
        const nextDerived = {
            ...derived,
            rulesetVersion: DERIVED_RULESET_VERSION,
            rules: nextRulesObj,
        };
        recordChange(MIG_PATHS.derivedStatRules, stableJson(nextDerived), entries);
    }

    if (filesMap[MIG_PATHS.balanceClassLevelBonus])
    {
        const bonus = JSON.parse(filesMap[MIG_PATHS.balanceClassLevelBonus]);
        const entries = [];
        const nextAttrByClass = {};
        for (const [classId, attrId] of Object.entries(bonus.attributeByClass || {}))
        {
            const mapped = mapAttributeId(attrId, lookup) || lookup.targetIds[MIG_NUMS.zero];
            nextAttrByClass[classId] = mapped;
            if (mapped !== attrId)
            {
                entries.push({ label: classId, before: attrId, after: mapped });
            }
        }
        recordChange(
            MIG_PATHS.balanceClassLevelBonus,
            stableJson({ ...bonus, attributeByClass: nextAttrByClass }),
            entries,
        );
    }

    if (filesMap[MIG_PATHS.spellTraditions])
    {
        const trad = JSON.parse(filesMap[MIG_PATHS.spellTraditions]);
        const entries = [];
        const nextTraditions = {};
        for (const [tradId, row] of Object.entries(trad.traditions || {}))
        {
            const lastTarget = lookup.targetIds[lookup.targetIds.length - MIG_NUMS.one];
            const mapped = mapAttributeId(row.attribute, lookup) || lastTarget;
            nextTraditions[tradId] = { ...row, attribute: mapped };
            if (mapped !== row.attribute)
            {
                entries.push({ label: tradId, before: row.attribute, after: mapped });
            }
        }
        recordChange(
            MIG_PATHS.spellTraditions,
            stableJson({ ...trad, traditions: nextTraditions }),
            entries,
        );
    }

    if (filesMap[MIG_PATHS.fixCoreMechanics])
    {
        const fix = JSON.parse(filesMap[MIG_PATHS.fixCoreMechanics]);
        const entries = [];
        if (Array.isArray(fix.ratings?.prAttributes))
        {
            const before = [...fix.ratings.prAttributes];
            const mapped = mapAttributeIdList(before, lookup);
            fix.ratings.prAttributes = mapped;
            if (JSON.stringify(before) !== JSON.stringify(mapped))
            {
                entries.push({
                    label: TOKENS.ratingsPrLabel,
                    before: JSON.stringify(before),
                    after: JSON.stringify(mapped),
                });
            }
        }
        entries.push(...MigrateElementAttributes(fix, lookup, LEFTOVER_HELPERS));
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange(MIG_PATHS.fixCoreMechanics, stableJson(fix), entries);
        }
    }

    for (const [path, text] of Object.entries(filesMap))
    {
        const isSourceCard = PathInFolder(path, PATH_KEYS.sourceCardsFolder)
            && PathHasExtension(path, PATH_KEYS.jsonExt);
        if (!isSourceCard)
        {
            continue;
        }
        const cards = JSON.parse(text);
        const entries = [];
        const migrated = migrateCardList(cards, lookup, entries);
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange(path, stableJson(migrated), entries);
        }
    }

    for (const actFile of MIG_PATHS.actEnemyFiles)
    {
        if (!filesMap[actFile])
        {
            continue;
        }
        const enemies = JSON.parse(filesMap[actFile]);
        const entries = [];
        const migrated = enemies.map(enemy =>
        {
            if (!isPlainObject(enemy.attributes))
            {
                return enemy;
            }
            const nextAttrs = migrateAttributeRecord(
                enemy.attributes,
                lookup,
                RECORD_PRESETS.fullEnemyInt,
            );
            entries.push({
                label: enemy.name || enemy.id,
                before: JSON.stringify(enemy.attributes),
                after: JSON.stringify(nextAttrs),
            });
            return { ...enemy, attributes: nextAttrs };
        });
        recordChange(actFile, stableJson(migrated), entries);
    }

    if (filesMap[MIG_PATHS.equipmentRequirements])
    {
        const entries = [];
        const nextText = migrateCsvLines(
            filesMap[MIG_PATHS.equipmentRequirements],
            row =>
            {
                const mapped = mapAttributeId(row.attributeId, lookup);
                if (!mapped || mapped === row.attributeId)
                {
                    return row;
                }
                entries.push({
                    label: row.itemId,
                    before: `${row.attributeId} >= ${row.minimum}`,
                    after: `${mapped} >= ${row.minimum}`,
                });
                return { ...row, attributeId: mapped };
            },
        );
        recordChange(MIG_PATHS.equipmentRequirements, nextText, entries);
    }

    if (filesMap[MIG_PATHS.equipMods])
    {
        const entries = [];
        const emittedStatFields = new Set();
        const nextText = migrateCsvLines(filesMap[MIG_PATHS.equipMods], row =>
        {
            if (row.apply !== TOKENS.statPointKey || NON_ATTR_STAT_KEYS.has(row.op))
            {
                return row;
            }
            const mappedAttr = mapAttributeId(row.op, lookup);
            if (!mappedAttr)
            {
                return null;
            }
            const attrDef = lookup.targetById.get(mappedAttr);
            const newField = lookup.newStatModField.get(mappedAttr);
            if (emittedStatFields.has(newField))
            {
                entries.push({
                    label: row.field,
                    before: `${row.field} (${row.op})`,
                    after: `merged into ${newField} (${mappedAttr})`,
                });
                return null;
            }
            emittedStatFields.add(newField);
            const nextRow = {
                ...row,
                field: newField,
                op: mappedAttr,
                label: attrDef.shortLabel,
                blurb: `${attrDef.label} points the piece adds.`,
            };
            if (nextRow.field !== row.field || nextRow.op !== row.op)
            {
                entries.push({
                    label: row.field,
                    before: `${row.field} -> ${row.op}`,
                    after: `${nextRow.field} -> ${nextRow.op}`,
                });
            }
            return nextRow;
        });
        recordChange(MIG_PATHS.equipMods, nextText, entries);
    }

    for (const csvPath of MIG_PATHS.gearModCsvFiles)
    {
        if (!filesMap[csvPath])
        {
            continue;
        }
        const entries = [];
        const nextText = migrateCsvLines(filesMap[csvPath], row =>
        {
            if (!row.mods)
            {
                return row;
            }
            const nextMods = migrateModString(row.mods, lookup);
            if (nextMods === row.mods)
            {
                return row;
            }
            entries.push({
                label: row.name || row.id,
                before: row.mods,
                after: nextMods,
            });
            return { ...row, mods: nextMods };
        });
        recordChange(csvPath, nextText, entries);
    }

    if (filesMap[MIG_PATHS.equipmentTypes])
    {
        const data = JSON.parse(filesMap[MIG_PATHS.equipmentTypes]);
        const entries = [];
        const walkMods = (obj, prefix) =>
        {
            if (!isPlainObject(obj))
            {
                return;
            }
            for (const [key, val] of Object.entries(obj))
            {
                if (key === TOKENS.modsKey && Array.isArray(val))
                {
                    const nextMods = val.map(item => migrateModString(item, lookup));
                    if (JSON.stringify(nextMods) !== JSON.stringify(val))
                    {
                        entries.push({
                            label: prefix,
                            before: val.join(DELIMS.pipeSpaced),
                            after: nextMods.join(DELIMS.pipeSpaced),
                        });
                        obj[key] = nextMods;
                    }
                }
                else if (isPlainObject(val))
                {
                    walkMods(val, prefix ? `${prefix}.${key}` : key);
                }
            }
        };
        walkMods(data, DELIMS.empty);
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange(MIG_PATHS.equipmentTypes, stableJson(data), entries);
        }
    }

    if (filesMap[MIG_PATHS.itemProperties])
    {
        const data = JSON.parse(filesMap[MIG_PATHS.itemProperties]);
        const entries = [];
        const walkProps = (node, labelPrefix) =>
        {
            if (Array.isArray(node))
            {
                node.forEach((item, index) => walkProps(item, `${labelPrefix}[${index}]`));
                return;
            }
            if (!isPlainObject(node))
            {
                return;
            }
            if (isPlainObject(node.stats))
            {
                const nextStats = migrateAttributeRecord(node.stats, lookup, ITEM_STATS_OPTIONS);
                if (JSON.stringify(nextStats) !== JSON.stringify(node.stats))
                {
                    entries.push({
                        label: node.id || labelPrefix,
                        before: JSON.stringify(node.stats),
                        after: JSON.stringify(nextStats),
                    });
                    node.stats = nextStats;
                }
            }
            if (typeof node.mod === 'string')
            {
                const nextMod = migrateModString(node.mod, lookup);
                if (nextMod !== node.mod)
                {
                    entries.push({
                        label: node.id || labelPrefix,
                        before: node.mod,
                        after: nextMod,
                    });
                    node.mod = nextMod;
                }
            }
            if (Array.isArray(node.mods))
            {
                const nextMods = node.mods.map(item => migrateModString(item, lookup));
                if (JSON.stringify(nextMods) !== JSON.stringify(node.mods))
                {
                    entries.push({
                        label: node.id || labelPrefix,
                        before: node.mods.join(DELIMS.pipe),
                        after: nextMods.join(DELIMS.pipe),
                    });
                    node.mods = nextMods;
                }
            }
            if (typeof node.stat === 'string')
            {
                const mapped = mapAttributeId(node.stat, lookup);
                if (mapped && mapped !== node.stat)
                {
                    entries.push({
                        label: node.id || labelPrefix,
                        before: node.stat,
                        after: mapped,
                    });
                    node.stat = mapped;
                }
            }
            if (typeof node.attribute === 'string')
            {
                const mapped = mapAttributeId(node.attribute, lookup);
                if (mapped && mapped !== node.attribute)
                {
                    entries.push({
                        label: node.id || labelPrefix,
                        before: node.attribute,
                        after: mapped,
                    });
                    node.attribute = mapped;
                }
            }
            for (const [k, v] of Object.entries(node))
            {
                if (isPlainObject(v) || Array.isArray(v))
                {
                    walkProps(v, `${labelPrefix}.${k}`);
                }
            }
        };
        walkProps(data, TOKENS.itemPropertiesRoot);
        entries.push(...MigrateItemStatOptions(data, lookup, LEFTOVER_HELPERS));
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange(MIG_PATHS.itemProperties, stableJson(data), entries);
        }
    }

    if (filesMap[MIG_PATHS.itemUpgradeChanges])
    {
        const entries = [];
        const nextText = migrateCsvLines(filesMap[MIG_PATHS.itemUpgradeChanges], row =>
        {
            let changed = MIG_FLAGS.no;
            const next = { ...row };
            for (const [col, val] of Object.entries(row))
            {
                if (typeof val === 'string' && val.includes(TOKENS.modPrefix))
                {
                    const migratedVal = migrateModString(val, lookup);
                    if (migratedVal !== val)
                    {
                        next[col] = migratedVal;
                        changed = MIG_FLAGS.yes;
                    }
                }
            }
            if (changed)
            {
                entries.push({
                    label: row.id || row.itemId || TOKENS.rowFallbackLabel,
                    before: JSON.stringify(row),
                    after: JSON.stringify(next),
                });
                return next;
            }
            return row;
        });
        recordChange(MIG_PATHS.itemUpgradeChanges, nextText, entries);
    }

    if (filesMap[MIG_PATHS.scoring])
    {
        const scoring = JSON.parse(filesMap[MIG_PATHS.scoring]);
        const entries = [];
        const migrateWeightMap = (mapObj, label) =>
        {
            if (!isPlainObject(mapObj))
            {
                return;
            }
            const nextMap = {};
            const merged = new Map();
            for (const [key, value] of Object.entries(mapObj))
            {
                if (lookup.oldStatModField.has(key))
                {
                    const oldAttr = lookup.oldStatModField.get(key);
                    const newAttr = mapAttributeId(oldAttr, lookup);
                    if (newAttr)
                    {
                        const newField = lookup.newStatModField.get(newAttr);
                        const list = merged.get(newField) || [];
                        list.push({
                            id: oldAttr,
                            value: Number(value) || MIG_NUMS.zero,
                            attr: newAttr,
                        });
                        merged.set(newField, list);
                        continue;
                    }
                }
                if (lookup.oldToNew.has(key))
                {
                    const newAttr = mapAttributeId(key, lookup);
                    if (newAttr)
                    {
                        const list = merged.get(newAttr) || [];
                        list.push({
                            id: key,
                            value: Number(value) || MIG_NUMS.zero,
                            attr: newAttr,
                        });
                        merged.set(newAttr, list);
                        continue;
                    }
                }
                nextMap[key] = value;
            }
            for (const [newKey, list] of merged.entries())
            {
                const group = lookup.newToGroup.get(list[MIG_NUMS.zero].attr);
                nextMap[newKey] = MergeNumericValues(
                    list,
                    group?.policy || attributeMigrationConfig.defaultPolicy,
                    group?.weights,
                    MIG_NUMS.zero,
                    MIG_FLAGS.no,
                );
            }
            if (JSON.stringify(nextMap) !== JSON.stringify(mapObj))
            {
                entries.push({
                    label,
                    before: `${Object.keys(mapObj).length} keys`,
                    after: `${Object.keys(nextMap).length} keys`,
                });
                for (const key of Object.keys(mapObj))
                {
                    delete mapObj[key];
                }
                Object.assign(mapObj, nextMap);
            }
        };
        if (isPlainObject(scoring.items?.gearTraits))
        {
            migrateWeightMap(scoring.items.gearTraits, TOKENS.gearTraitsLabel);
        }
        if (isPlainObject(scoring.items?.attributes))
        {
            migrateWeightMap(scoring.items.attributes, TOKENS.itemAttrsLabel);
        }
        if (isPlainObject(scoring.effects?.changeAttribute))
        {
            migrateWeightMap(scoring.effects.changeAttribute, TOKENS.changeAttrEffectsLabel);
        }
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange(MIG_PATHS.scoring, stableJson(scoring), entries);
        }
    }

    if (filesMap[MIG_PATHS.coreStats])
    {
        const stats = JSON.parse(filesMap[MIG_PATHS.coreStats]);
        const entries = [];
        const prevHand = stats.handAttribute;
        const lastTarget = lookup.targetIds[lookup.targetIds.length - MIG_NUMS.one];
        const nextHand = mapAttributeId(prevHand, lookup) || lastTarget;
        const nextLevelGains = {};
        for (const attrId of lookup.targetIds)
        {
            nextLevelGains[attrId] = {};
        }
        for (const [oldAttr, gains] of Object.entries(stats.levelGains || {}))
        {
            const mapped = mapAttributeId(oldAttr, lookup);
            if (!mapped || !isPlainObject(gains))
            {
                continue;
            }
            for (const [pool, val] of Object.entries(gains))
            {
                nextLevelGains[mapped][pool] = Math.max(
                    nextLevelGains[mapped][pool] || MIG_NUMS.zero,
                    Number(val) || MIG_NUMS.zero,
                );
            }
        }
        // Sync key formula overrides from plan.derivedStatOverrides so stats.json matches derivedStatRules.json
        const overrides = plan.derivedStatOverrides || {};
        if (overrides.hp)
        {
            for (const attrId of lookup.targetIds)
            {
                if (Number.isFinite(overrides.hp[attrId]) && overrides.hp[attrId] > MIG_NUMS.zero)
                {
                    nextLevelGains[attrId].hp = overrides.hp[attrId];
                }
                else
                {
                    delete nextLevelGains[attrId].hp;
                }
            }
        }
        if (overrides.mana)
        {
            for (const attrId of lookup.targetIds)
            {
                const manaVal = overrides.mana[attrId];
                if (Number.isFinite(manaVal) && manaVal > MIG_NUMS.zero)
                {
                    nextLevelGains[attrId].mp = overrides.mana[attrId];
                }
                else
                {
                    delete nextLevelGains[attrId].mp;
                }
            }
        }
        if (overrides.stamina)
        {
            for (const attrId of lookup.targetIds)
            {
                const stamVal = overrides.stamina[attrId];
                if (Number.isFinite(stamVal) && stamVal > MIG_NUMS.zero)
                {
                    nextLevelGains[attrId].sp = overrides.stamina[attrId];
                }
                else
                {
                    delete nextLevelGains[attrId].sp;
                }
            }
        }
        const nextStats = {
            ...stats,
            handAttribute: nextHand,
            levelGains: nextLevelGains,
        };
        if (overrides.hp?.base !== undefined)
        {
            nextStats.poolBases = { ...(nextStats.poolBases || {}), hp: overrides.hp.base };
        }
        if (overrides.mana?.base !== undefined)
        {
            nextStats.poolBases = { ...(nextStats.poolBases || {}), mana: overrides.mana.base };
        }
        if (overrides.stamina?.base !== undefined)
        {
            nextStats.poolBases = {
                ...(nextStats.poolBases || {}),
                stamina: overrides.stamina.base,
            };
        }
        entries.push({
            label: TOKENS.handAndGainsLabel,
            before: `${prevHand} / ${Object.keys(stats.levelGains || {}).join(DELIMS.commaSpaced)}`,
            after: `${nextHand} / ${lookup.targetIds.join(DELIMS.commaSpaced)}`,
        });
        recordChange(MIG_PATHS.coreStats, stableJson(nextStats), entries);
    }

    if (filesMap[MIG_PATHS.moduleCardsDefaults])
    {
        const cardsDefaults = JSON.parse(filesMap[MIG_PATHS.moduleCardsDefaults]);
        const mapped = mapAttributeId(cardsDefaults.handAttribute, lookup);
        if (mapped && mapped !== cardsDefaults.handAttribute)
        {
            recordChange(
                MIG_PATHS.moduleCardsDefaults,
                stableJson({ ...cardsDefaults, handAttribute: mapped }),
                [
                    {
                        label: TOKENS.handAttributeLabel,
                        before: cardsDefaults.handAttribute,
                        after: mapped,
                    },
                ],
            );
        }
    }

    if (filesMap[MIG_PATHS.moduleCharactersDefaults])
    {
        const charsDefaults = JSON.parse(filesMap[MIG_PATHS.moduleCharactersDefaults]);
        const entries = [];
        const nextStatRules = {};
        for (const [statId, row] of Object.entries(charsDefaults.statRules || {}))
        {
            nextStatRules[statId] = migrateAttributeRecord(row, lookup, DERIVED_ROW_OPTIONS);
        }
        if (plan.derivedStatOverrides?.hp)
        {
            const hpOverride = plan.derivedStatOverrides.hp;
            const hpRule = {};
            for (const id of lookup.targetIds)
            {
                if (Number.isFinite(hpOverride[id]) && hpOverride[id] > MIG_NUMS.zero)
                {
                    hpRule[id] = hpOverride[id];
                }
            }
            hpRule.perLevel = hpOverride.perLevel
                ?? charsDefaults.statRules?.hp?.perLevel
                ?? DEFAULT_HP_PER_LEVEL;
            nextStatRules.hp = hpRule;
        }
        if (plan.derivedStatOverrides?.mana)
        {
            const manaOverride = plan.derivedStatOverrides.mana;
            const mpRule = {};
            for (const id of lookup.targetIds)
            {
                if (Number.isFinite(manaOverride[id]) && manaOverride[id] > MIG_NUMS.zero)
                {
                    mpRule[id] = manaOverride[id];
                }
            }
            mpRule.perLevel = manaOverride.perLevel
                ?? charsDefaults.statRules?.mp?.perLevel
                ?? DEFAULT_MP_PER_LEVEL;
            nextStatRules.mp = mpRule;
        }
        const nextFill = {
            ...charsDefaults.attributeFill,
            defaultPriority: migratePriorityList(
                charsDefaults.attributeFill?.defaultPriority,
                lookup,
            ),
            priorityWeights: (charsDefaults.attributeFill?.priorityWeights || [])
                .slice(MIG_NUMS.zero, lookup.targetIds.length),
            caps: migrateAttributeRecord(
                charsDefaults.attributeFill?.caps || {},
                lookup,
                RECORD_PRESETS.partialInt,
            ),
        };
        const rawCapEntries = Object.entries(
            charsDefaults.enemyLevelScaling?.attributeCaps || {},
        );
        const nextScaling = charsDefaults.enemyLevelScaling
            ? {
                ...charsDefaults.enemyLevelScaling,
                attributeCaps: Object.fromEntries(
                    rawCapEntries.map(([tier, caps]) => [
                        tier,
                        migrateAttributeRecord(caps, lookup, RECORD_PRESETS.partialInt),
                    ]),
                ),
            }
            : undefined;
        const nextCharsDefaults = {
            ...charsDefaults,
            statRules: nextStatRules,
            attributeFill: nextFill,
            ...(nextScaling ? { enemyLevelScaling: nextScaling } : {}),
        };
        entries.push({
            label: TOKENS.statRulesFillLabel,
            before: (charsDefaults.attributeFill?.defaultPriority || []).join(DELIMS.commaSpaced),
            after: nextFill.defaultPriority.join(DELIMS.commaSpaced),
        });
        recordChange(
            MIG_PATHS.moduleCharactersDefaults,
            stableJson(nextCharsDefaults),
            entries,
        );
    }

    if (filesMap[MIG_PATHS.moduleGearDefaults])
    {
        const gearDefaults = JSON.parse(filesMap[MIG_PATHS.moduleGearDefaults]);
        const entries = [];
        if (isPlainObject(gearDefaults.pointValues))
        {
            gearDefaults.pointValues = migrateAttributeRecord(
                gearDefaults.pointValues,
                lookup,
                GEAR_POINT_VALUES_OPTIONS,
            );
        }
        const migrateBonusBlock = (block) =>
        {
            if (isPlainObject(block?.bonus))
            {
                block.bonus = migrateAttributeRecord(
                    block.bonus,
                    lookup,
                    RECORD_PRESETS.partialFloat,
                );
            }
        };
        for (const tagRule of Object.values(gearDefaults.tags || {}))
        {
            migrateBonusBlock(tagRule?.weights);
        }
        for (const kindRule of Object.values(gearDefaults.weights?.kinds || {}))
        {
            migrateBonusBlock(kindRule);
        }
        for (const slotRule of Object.values(gearDefaults.weights?.slots || {}))
        {
            migrateBonusBlock(slotRule);
        }
        migrateBonusBlock(gearDefaults.weights?.global);
        entries.push({
            label: TOKENS.pointValuesLabel,
            before: lookup.sourceIds.join(DELIMS.commaSpaced),
            after: lookup.targetIds.join(DELIMS.commaSpaced),
        });
        recordChange(MIG_PATHS.moduleGearDefaults, stableJson(gearDefaults), entries);
    }

    if (filesMap[MIG_PATHS.coreGear])
    {
        const gearList = JSON.parse(filesMap[MIG_PATHS.coreGear]);
        const entries = [];
        const migrated = gearList.map(item =>
        {
            const next = structuredClone(item);
            let touched = MIG_FLAGS.no;
            if (isPlainObject(next.points))
            {
                const nextPoints = migrateAttributeRecord(
                    next.points,
                    lookup,
                    GEAR_POINTS_OPTIONS,
                );
                if (JSON.stringify(nextPoints) !== JSON.stringify(next.points))
                {
                    next.points = nextPoints;
                    touched = MIG_FLAGS.yes;
                }
            }
            if (isPlainObject(next.weights?.bonus))
            {
                const nextBonus = migrateAttributeRecord(
                    next.weights.bonus,
                    lookup,
                    RECORD_PRESETS.partialFloat,
                );
                if (JSON.stringify(nextBonus) !== JSON.stringify(next.weights.bonus))
                {
                    next.weights.bonus = nextBonus;
                    touched = MIG_FLAGS.yes;
                }
            }
            if (touched)
            {
                entries.push({
                    label: next.id,
                    before: JSON.stringify(item.points || item.weights?.bonus),
                    after: JSON.stringify(next.points || next.weights?.bonus),
                });
            }
            return next;
        });
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange(MIG_PATHS.coreGear, stableJson(migrated), entries);
        }
    }

    if (filesMap[MIG_PATHS.coreEnemyRelics])
    {
        const relics = JSON.parse(filesMap[MIG_PATHS.coreEnemyRelics]);
        const entries = [];
        const migrated = relics.map(relic =>
        {
            if (!Array.isArray(relic.modifiers))
            {
                return relic;
            }
            const nextMods = migrateModString(relic.modifiers.join(DELIMS.pipe), lookup)
                .split(DELIMS.pipe)
                .filter(Boolean);
            if (JSON.stringify(nextMods) !== JSON.stringify(relic.modifiers))
            {
                entries.push({
                    label: relic.id,
                    before: relic.modifiers.join(DELIMS.commaSpaced),
                    after: nextMods.join(DELIMS.commaSpaced),
                });
                return { ...relic, modifiers: nextMods };
            }
            return relic;
        });
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange(
                MIG_PATHS.coreEnemyRelics,
                stableJson(migrated),
                entries,
            );
        }
    }

    for (const packCardsPath of MIG_PATHS.packCardFiles)
    {
        if (!filesMap[packCardsPath])
        {
            continue;
        }
        const cards = JSON.parse(filesMap[packCardsPath]);
        const entries = [];
        const migrated = migrateCardList(cards, lookup, entries);
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange(packCardsPath, stableJson(migrated), entries);
        }
    }

    if (filesMap[MIG_PATHS.coreCharacters])
    {
        const characters = JSON.parse(filesMap[MIG_PATHS.coreCharacters]);
        const statsJson = filesMap[MIG_PATHS.coreStats];
        const playerBudget = statsJson
            ? (JSON.parse(statsJson).attributePointTotal || DEFAULT_PLAYER_POINT_BUDGET)
            : DEFAULT_PLAYER_POINT_BUDGET;
        const entries = [];
        const migrated = characters.map(row =>
        {
            const next = structuredClone(row);
            let touched = MIG_FLAGS.no;
            const isPlayer = Array.isArray(next.tags) && next.tags.includes(TOKENS.playerTag);
            if (isPlainObject(next.attributes))
            {
                let nextAttrs = migrateAttributeRecord(next.attributes, lookup, {
                    ...RECORD_PRESETS.fullEnemyInt,
                    includeAllTargets: isPlayer,
                });
                if (isPlayer)
                {
                    nextAttrs = reconcileAllocationToTotal(
                        nextAttrs,
                        lookup.targetIds,
                        playerBudget,
                        MIG_NUMS.one,
                        playerBudget,
                    );
                }
                if (JSON.stringify(nextAttrs) !== JSON.stringify(next.attributes))
                {
                    next.attributes = nextAttrs;
                    touched = MIG_FLAGS.yes;
                }
            }
            if (Array.isArray(next.attributePriority))
            {
                const nextPrio = migratePriorityList(next.attributePriority, lookup);
                if (JSON.stringify(nextPrio) !== JSON.stringify(next.attributePriority))
                {
                    next.attributePriority = nextPrio;
                    touched = MIG_FLAGS.yes;
                }
            }
            if (isPlainObject(next.attributeCaps))
            {
                next.attributeCaps = migrateAttributeRecord(
                    next.attributeCaps,
                    lookup,
                    RECORD_PRESETS.partialInt,
                );
                touched = MIG_FLAGS.yes;
            }
            if (touched)
            {
                entries.push({
                    label: next.id,
                    before: JSON.stringify(row.attributes || row.attributePriority),
                    after: JSON.stringify(next.attributes || next.attributePriority),
                });
            }
            return next;
        });
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange(
                MIG_PATHS.coreCharacters,
                stableJson(migrated),
                entries,
            );
        }
    }

    const sheetStatsJson = filesMap[MIG_PATHS.coreStats];
    const sheetPlayerBudget = sheetStatsJson
        ? (JSON.parse(sheetStatsJson).attributePointTotal || DEFAULT_PLAYER_POINT_BUDGET)
        : DEFAULT_PLAYER_POINT_BUDGET;
    for (const [path, text] of Object.entries(filesMap))
    {
        const isCharSheet = MIG_PATHS.charSheetFolders.some(folder =>
            path.startsWith(`${folder}/`)) && PathHasExtension(path, PATH_KEYS.jsonExt);
        if (!isCharSheet)
        {
            continue;
        }
        const sheet = JSON.parse(text);
        const entries = [];
        let touched = MIG_FLAGS.no;
        const isPlayer = Array.isArray(sheet.tags) && sheet.tags.includes(TOKENS.playerTag);
        if (isPlainObject(sheet.stats))
        {
            if (isPlainObject(sheet.stats.attributes))
            {
                const before = JSON.stringify(sheet.stats.attributes);
                let nextAttrs = migrateAttributeRecord(sheet.stats.attributes, lookup, {
                    ...RECORD_PRESETS.fullEnemyInt,
                    includeAllTargets: isPlayer,
                });
                if (isPlayer)
                {
                    nextAttrs = reconcileAllocationToTotal(
                        nextAttrs,
                        lookup.targetIds,
                        sheetPlayerBudget,
                        MIG_NUMS.one,
                        sheetPlayerBudget,
                    );
                }
                sheet.stats.attributes = nextAttrs;
                if (JSON.stringify(sheet.stats.attributes) !== before)
                {
                    entries.push({
                        label: `${sheet.id}.stats.attributes`,
                        before,
                        after: JSON.stringify(sheet.stats.attributes),
                    });
                    touched = MIG_FLAGS.yes;
                }
            }
            if (Array.isArray(sheet.stats.attributePriority))
            {
                const before = JSON.stringify(sheet.stats.attributePriority);
                sheet.stats.attributePriority = migratePriorityList(
                    sheet.stats.attributePriority,
                    lookup,
                );
                if (JSON.stringify(sheet.stats.attributePriority) !== before)
                {
                    entries.push({
                        label: `${sheet.id}.attributePriority`,
                        before,
                        after: JSON.stringify(sheet.stats.attributePriority),
                    });
                    touched = MIG_FLAGS.yes;
                }
            }
            if (isPlainObject(sheet.stats.attributeCaps))
            {
                sheet.stats.attributeCaps = migrateAttributeRecord(
                    sheet.stats.attributeCaps,
                    lookup,
                    RECORD_PRESETS.partialInt,
                );
                touched = MIG_FLAGS.yes;
            }
        }
        if (touched)
        {
            recordChange(path, stableJson(sheet), entries);
        }
    }

    if (filesMap[MIG_PATHS.templates])
    {
        const templates = JSON.parse(filesMap[MIG_PATHS.templates]);
        const entries = [];
        const walkTemplates = (node, label) =>
        {
            if (Array.isArray(node))
            {
                node.forEach((item, idx) => walkTemplates(item, `${label}[${idx}]`));
                return;
            }
            if (!isPlainObject(node))
            {
                return;
            }
            if (Array.isArray(node.attributePriority))
            {
                const before = JSON.stringify(node.attributePriority);
                node.attributePriority = migratePriorityList(node.attributePriority, lookup);
                if (JSON.stringify(node.attributePriority) !== before)
                {
                    entries.push({
                        label: `${label}.attributePriority`,
                        before,
                        after: JSON.stringify(node.attributePriority),
                    });
                }
            }
            if (isPlainObject(node.attributes))
            {
                const before = JSON.stringify(node.attributes);
                node.attributes = migrateAttributeRecord(
                    node.attributes,
                    lookup,
                    RECORD_PRESETS.templateAttrs,
                );
                if (JSON.stringify(node.attributes) !== before)
                {
                    entries.push({
                        label: `${label}.attributes`,
                        before,
                        after: JSON.stringify(node.attributes),
                    });
                }
            }
            for (const [k, v] of Object.entries(node))
            {
                if (isPlainObject(v) || Array.isArray(v))
                {
                    walkTemplates(v, `${label}.${k}`);
                }
            }
        };
        walkTemplates(templates, TOKENS.templatesRoot);
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange(MIG_PATHS.templates, stableJson(templates), entries);
        }
    }

    if (filesMap[MIG_PATHS.balanceSkill])
    {
        const skill = JSON.parse(filesMap[MIG_PATHS.balanceSkill]);
        const entries = [];
        if (isPlainObject(skill.linkedAttributes))
        {
            for (const [key, list] of Object.entries(skill.linkedAttributes))
            {
                if (!Array.isArray(list))
                {
                    continue;
                }
                const before = JSON.stringify(list);
                const nextList = mapAttributeIdList(list, lookup);
                if (nextList.length && JSON.stringify(nextList) !== before)
                {
                    skill.linkedAttributes[key] = nextList;
                    entries.push({
                        label: `linkedAttributes.${key}`,
                        before,
                        after: JSON.stringify(nextList),
                    });
                }
            }
        }
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange(MIG_PATHS.balanceSkill, stableJson(skill), entries);
        }
    }

    if (filesMap[MIG_PATHS.balanceLevelUp])
    {
        const levelUp = JSON.parse(filesMap[MIG_PATHS.balanceLevelUp]);
        const entries = [];
        const walkLevelUp = (node, label) =>
        {
            if (!isPlainObject(node))
            {
                return;
            }
            if (isPlainObject(node.classPrimaryAttribute))
            {
                for (const [cls, attrId] of Object.entries(node.classPrimaryAttribute))
                {
                    const mapped = mapAttributeId(attrId, lookup);
                    if (mapped && mapped !== attrId)
                    {
                        node.classPrimaryAttribute[cls] = mapped;
                        entries.push({
                            label: `${label}.classPrimaryAttribute.${cls}`,
                            before: attrId,
                            after: mapped,
                        });
                    }
                }
            }
            for (const [k, v] of Object.entries(node))
            {
                if (isPlainObject(v))
                {
                    walkLevelUp(v, `${label}.${k}`);
                }
            }
        };
        walkLevelUp(levelUp, TOKENS.balanceLevelUpRoot);
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange(MIG_PATHS.balanceLevelUp, stableJson(levelUp), entries);
        }
    }

    if (filesMap[MIG_PATHS.balanceProgression])
    {
        const prog = JSON.parse(filesMap[MIG_PATHS.balanceProgression]);
        const entries = [];
        if (isPlainObject(prog.classAttributes))
        {
            for (const [cls, list] of Object.entries(prog.classAttributes))
            {
                if (!Array.isArray(list))
                {
                    continue;
                }
                const before = JSON.stringify(list);
                const nextList = mapAttributeIdList(list, lookup);
                if (nextList.length && JSON.stringify(nextList) !== before)
                {
                    prog.classAttributes[cls] = nextList;
                    entries.push({
                        label: `classAttributes.${cls}`,
                        before,
                        after: JSON.stringify(nextList),
                    });
                }
            }
        }
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange(MIG_PATHS.balanceProgression, stableJson(prog), entries);
        }
    }

    if (filesMap[MIG_PATHS.itemUpgradeChanges])
    {
        const upgradeCsv = filesMap[MIG_PATHS.itemUpgradeChanges];
        const lines = upgradeCsv.split(LINE_BREAK_REGEX);
        const entries = [];
        const nextLines = lines.map((line, index) =>
        {
            if (!line || line.startsWith(DELIMS.comment) || index === MIG_NUMS.zero)
            {
                return line;
            }
            const nextLine = line.replace(REQUIREMENT_CSV_REGEX, (full, attrId) =>
            {
                const mapped = mapAttributeId(attrId, lookup);
                if (mapped && mapped !== attrId)
                {
                    entries.push({
                        label: `line ${index + MIG_NUMS.one}`,
                        before: `requirement:${attrId}`,
                        after: `requirement:${mapped}`,
                    });
                    return `${TOKENS.requirementPrefix}${mapped}${TOKENS.requirementSuffix}`;
                }
                return full;
            });
            return nextLine;
        });
        if (entries.length > MIG_NUMS.zero)
        {
            const newline = upgradeCsv.includes(DELIMS.crlf) ? DELIMS.crlf : DELIMS.lf;
            recordChange(
                MIG_PATHS.itemUpgradeChanges,
                nextLines.join(newline),
                entries,
            );
        }
    }

    for (const leftover of MigrateLeftoverFiles(filesMap, lookup, LEFTOVER_HELPERS))
    {
        recordChange(leftover.path, leftover.nextText, leftover.entries);
    }

    const danglingLegacy = scanDanglingLegacyKeys(nextFiles, lookup);
    const byCategory = {};
    for (const change of changes)
    {
        byCategory[change.category] = (byCategory[change.category] || MIG_NUMS.zero) + MIG_NUMS.one;
    }

    return {
        targetAttributes: lookup.targetAttributes,
        retiredIds: lookup.retiredIds,
        changes,
        nextFiles,
        danglingLegacy,
        summary: {
            totalFilesChanged: changes.length,
            totalEntriesChanged: changes.reduce(
                (sum, item) => sum + item.changeCount,
                MIG_NUMS.zero,
            ),
            danglingCount: danglingLegacy.reduce((sum, item) => sum + item.count, MIG_NUMS.zero),
            byCategory,
        },
    };
}

/**
 * Builds an identity N -> N migration plan starting from the currently authored attributes,
 * ready for arbitrary renames, merges, or splits in Studio or CLI tools.
 */
export function BuildIdentityMigrationPlan(attributes = [], options = {})
{
    const list = Array.isArray(attributes)
        ? attributes
        : [];
    const policy = options.defaultPolicy || attributeMigrationConfig.defaultPolicy;
    return {
        name: options.name || attributeMigrationConfig.planName,
        mappings: list.map(attr => ({
            from: [attr.id],
            to: attr.id,
            policy,
        })),
        newAttributes: structuredClone(list),
    };
}

// Name and Short on a row describe its first target; the others keep their own label.
function buildNormalizedAttribute(
    targetId,
    row,
    isFirstTarget,
    context,
)
{
    const {
        meta,
        palette,
        order,
        existingById,
        currentById,
    } = context;
    const base = existingById.get(targetId) || currentById.get(targetId) || {};
    const head = targetId[meta.capitalizeIndex].toUpperCase();
    const fallbackLabel = head + targetId.slice(meta.capitalizeTailIndex);
    const fallbackShort = targetId
        .slice(meta.firstSliceIndex, meta.shortLabelLength)
        .toUpperCase();
    const fallbackSense = String(meta.senseTemplate || DELIMS.empty)
        .replace(meta.senseIdToken, targetId);
    const paletteIdx = (order - meta.initialOrder) % palette.length;
    const rowLabel = isFirstTarget
        ? row.label
        : undefined;
    const rowShort = isFirstTarget
        ? row.shortLabel
        : undefined;
    return {
        id: targetId,
        label: rowLabel || base.label || fallbackLabel,
        shortLabel: rowShort || base.shortLabel || fallbackShort,
        order,
        disclosure: base.disclosure || meta.disclosure,
        sense: base.sense || fallbackSense,
        icon: base.icon || meta.icon,
        color: base.color || palette[paletteIdx],
        startingValue: base.startingValue ?? meta.startingValue,
        triggeredRules: Array.isArray(base.triggeredRules)
            ? base.triggeredRules
            : [],
    };
}

function rowTargetIds(row)
{
    return ToTargetIds(row?.to)
        .map(id => id.replace(ID_SANITIZE_REGEX, DELIMS.empty))
        .filter(Boolean);
}

/**
 * Rebuilds `draft.newAttributes` cleanly from `draft.mappings` for N -> M edits.
 * A mapping's `to` may list several targets. Mutates and returns `draft.newAttributes`.
 */
export function NormalizeMigrationPlan(
    draft,
    currentAttributes = [],
    defaults = {},
)
{
    const meta = {
        ...attributeMigrationConfig,
        ...defaults,
    };
    const palette = Array.isArray(meta.palette) && meta.palette.length > meta.firstSliceIndex
        ? meta.palette
        : attributeMigrationConfig.palette;
    const context = {
        meta,
        palette,
        order: meta.initialOrder,
        existingById: new Map((draft?.newAttributes || []).map(attr => [attr.id, attr])),
        currentById: new Map((currentAttributes || []).map(attr => [attr.id, attr])),
    };
    const seen = new Set();
    const nextAttrs = [];
    for (const row of draft?.mappings || [])
    {
        rowTargetIds(row).forEach((targetId, index) =>
        {
            if (seen.has(targetId))
            {
                return;
            }
            seen.add(targetId);
            nextAttrs.push(buildNormalizedAttribute(
                targetId,
                row,
                index === MIG_NUMS.zero,
                context,
            ));
            context.order += meta.orderStep;
        });
    }
    if (draft && typeof draft === 'object')
    {
        draft.newAttributes = nextAttrs;
    }
    return nextAttrs;
}
