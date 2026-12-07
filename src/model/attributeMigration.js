// src/model/attributeMigration.js — pure, headless retroactive attribute migration planner & transformer.
// Supports arbitrary attribute renames, merges (many-to-one with explicit merge policy), splits,
// additions, and removals across all authored content, CSVs, packs, and engine defaults.

import { attributeMigrationConfig } from '../content/generated/attributeMigrationConfig.js';

const ID_SANITIZE_REGEX = new RegExp(attributeMigrationConfig.idSanitizePattern, 'g');
const {
    numbers: MIG_NUMS,
    flags: MIG_FLAGS,
    policyIds: POLICY_IDS,
    legacyStatModFields: LEGACY_STAT_MOD_FIELDS,
    derivedRulesetVersion: DERIVED_RULESET_VERSION,
    defaultPlayerPointBudget: DEFAULT_PLAYER_POINT_BUDGET,
    defaultHpPerLevel: DEFAULT_HP_PER_LEVEL,
    defaultMpPerLevel: DEFAULT_MP_PER_LEVEL,
} = attributeMigrationConfig;

export const MERGE_POLICIES = Object.freeze(attributeMigrationConfig.mergePolicies);

export const DEFAULT_5_TO_4_MIGRATION = Object.freeze(
    attributeMigrationConfig.defaultFiveToFourMigration,
);

const DERIVED_NON_ATTR_KEYS = new Set(attributeMigrationConfig.derivedNonAttrKeys);
const NON_ATTR_STAT_KEYS = new Set(attributeMigrationConfig.nonAttrStatKeys);
const RATING_NON_ATTR_KEYS = new Set(attributeMigrationConfig.ratingNonAttrKeys);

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
    const zero = attributeMigrationConfig.firstSliceIndex;
    if (policy === POLICY_IDS.reset)
    {
        const val = Number.isFinite(defaultValue)
            ? defaultValue
            : attributeMigrationConfig.startingValue;
        return integer
            ? Math.round(val)
            : val;
    }
    if (!Array.isArray(entries) || entries.length === zero)
    {
        const val = Number.isFinite(defaultValue)
            ? defaultValue
            : zero;
        return integer
            ? Math.round(val)
            : val;
    }
    let result = zero;
    if (policy === POLICY_IDS.sum)
    {
        result = entries.reduce((acc, item) => acc + item.value, zero);
    }
    else if (policy === POLICY_IDS.average)
    {
        result = entries.reduce((acc, item) => acc + item.value, zero) / entries.length;
    }
    else if (policy === POLICY_IDS.weighted && isPlainObject(weights))
    {
        let weightedSum = zero;
        let totalWeight = zero;
        for (const item of entries)
        {
            const weight = Number(weights[item.id]);
            const safeWeight = Number.isFinite(weight) && weight >= zero
                ? weight
                : attributeMigrationConfig.defaultWeight;
            weightedSum += item.value * safeWeight;
            totalWeight += safeWeight;
        }
        result = totalWeight > zero
            ? weightedSum / totalWeight
            : Math.max(...entries.map(item => item.value));
    }
    else
    {
        result = Math.max(...entries.map(item => item.value));
    }
    const precision = attributeMigrationConfig.precisionScale;
    return integer
        ? Math.round(result)
        : Math.round(result * precision) / precision;
}

const CLEAN_SHORT_REGEX = new RegExp(attributeMigrationConfig.cleanShortPattern, 'g');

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
    const clean = raw.replace(CLEAN_SHORT_REGEX, '');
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
            sense: String(attr.sense || '').trim() || `${attr.label || attr.id} attribute.`,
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
        const to = String(mapping.to || '').trim();
        if (!to || !targetById.has(to))
        {
            continue;
        }
        const fromList = (Array.isArray(mapping.from) ? mapping.from : [mapping.from])
            .map(id => String(id || '').trim())
            .filter(Boolean);
        const policy = MERGE_POLICIES.includes(mapping.policy)
            ? mapping.policy
            : defaultPolicy;
        const group = {
            from: fromList,
            to,
            policy,
            weights: isPlainObject(mapping.weights) ? { ...mapping.weights } : null,
            defaultValue: Number.isFinite(mapping.defaultValue)
                ? mapping.defaultValue
                : (targetById.get(to)?.startingValue ?? defaultStarting),
        };
        newToGroup.set(to, group);
        for (const oldId of fromList)
        {
            oldToNew.set(oldId, group);
        }
    }

    const retiredIds = sourceIds.filter(id => !targetIds.includes(id));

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

function mapAttributeId(oldId, lookup)
{
    if (lookup.oldToNew.has(oldId))
    {
        return lookup.oldToNew.get(oldId).to;
    }
    if (lookup.targetById.has(oldId))
    {
        return oldId;
    }
    return null;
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
        const targetId = mapAttributeId(key, lookup);
        if (!targetId)
        {
            continue;
        }
        if (Number.isFinite(Number(rawVal)))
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
        if (entries.length === MIG_NUMS.one && group?.policy !== 'reset')
        {
            const firstVal = entries[MIG_NUMS.zero].value;
            out[targetId] = integer ? Math.round(firstVal) : firstVal;
            continue;
        }
        out[targetId] = MergeNumericValues(
            entries,
            group?.policy || 'max',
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
    for (const id of list)
    {
        const mapped = mapAttributeId(id, lookup);
        if (mapped && !seen.has(mapped))
        {
            seen.add(mapped);
            out.push(mapped);
        }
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
    const parts = modString.split('|').filter(Boolean);
    const mergedStatMods = new Map();
    const resultParts = [];

    for (const part of parts)
    {
        const selfStatMatch = /^self\.(stat[A-Z][A-Za-z0-9]*)=([+-]?\d+)$/.exec(part);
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
        const selfAttrMatch = /^self\.([a-z][A-Za-z0-9_]*)=([+-]?\d+)$/.exec(part);
        if (selfAttrMatch && lookup.oldToNew.has(selfAttrMatch[MIG_NUMS.one]))
        {
            const oldAttr = selfAttrMatch[MIG_NUMS.one];
            const newAttr = mapAttributeId(oldAttr, lookup);
            if (newAttr)
            {
                const key = `__direct__${newAttr}`;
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
        resultParts.push(`self.${fieldName}=${sign}`);
    }
    return resultParts.join('|');
}

function migrateDerivedStatRow(row, lookup)
{
    if (!isPlainObject(row))
    {
        return row;
    }
    const migrated = migrateAttributeRecord(row, lookup, {
        includeAllTargets: MIG_FLAGS.no,
        integer: MIG_FLAGS.no,
        preserveNonAttrKeys: MIG_FLAGS.yes,
        nonAttrKeys: DERIVED_NON_ATTR_KEYS,
    });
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
        const mapped = [
            ...new Set(row.maxOf.map(id => mapAttributeId(id, lookup)).filter(Boolean)),
        ];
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
        if (next.op === 'changeAttribute' && typeof next.attribute === 'string')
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
                            new RegExp(`\\b${oldDef.label}\\b`, 'g'),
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
                            new RegExp(`\\b${oldDef.shortLabel}\\b`, 'g'),
                            newDef.shortLabel,
                        );
                    }
                }
            }
            entries.push({
                label: next.name || next.id || 'card',
                before: localChanges.join(', '),
                after: next.textTemplate || localChanges.join(', '),
            });
        }
        return next;
    });
}

function migrateCsvLines(text, transformRow)
{
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = text.split(/\r?\n/);
    let header = null;
    const outLines = [];
    for (const line of lines)
    {
        if (!line.trim() || line.trimStart().startsWith('#'))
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
        const row = Object.fromEntries(header.map((col, idx) => [col, cells[idx] ?? '']));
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
            outLines.push(header.map(col => formatCsvCell(updated[col] ?? '')).join(','));
        }
    }
    return outLines.join(eol);
}

function parseCsvLine(line)
{
    const cells = [];
    let current = '';
    let quoted = MIG_FLAGS.no;
    for (let idx = MIG_NUMS.zero; idx < line.length; idx += MIG_NUMS.one)
    {
        const ch = line[idx];
        if (ch === '"' && quoted && line[idx + MIG_NUMS.one] === '"')
        {
            current += '"';
            idx += MIG_NUMS.one;
        }
        else if (ch === '"')
        {
            quoted = !quoted;
        }
        else if (ch === ',' && !quoted)
        {
            cells.push(current);
            current = '';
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
    const text = String(value ?? '');
    if (text.includes(',') || text.includes('"') || text.includes('\n'))
    {
        return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
}

function stableJson(data)
{
    return `${JSON.stringify(data, null, MIG_NUMS.two)}\n`;
}

function categoryForPath(path)
{
    for (const rule of attributeMigrationConfig.pathCategoryRules)
    {
        const hasInclude = (rule.includes || []).some(token => path.includes(token));
        const hasSuffix = (rule.endsWith || []).some(suffix => path.endsWith(suffix));
        if (hasInclude || hasSuffix)
        {
            return rule.category;
        }
    }
    return attributeMigrationConfig.defaultCategory;
}

function scanDanglingLegacyKeys(nextFiles, lookup)
{
    const retired = lookup.retiredIds;
    if (retired.length === MIG_NUMS.zero)
    {
        return [];
    }
    const findings = [];
    const keyRegex = new RegExp(`"(?:${retired.join('|')})"\\s*:`, 'g');
    const modFields = retired
        .map(id =>
        {
            const def = lookup.sourceById.get(id);
            const fallback = LEGACY_STAT_MOD_FIELDS[id];
            return [def ? statModFieldForAttr(def) : null, fallback].filter(Boolean);
        })
        .flat();
    const modRegex = modFields.length > MIG_NUMS.zero
        ? new RegExp(`self\\.(?:${[...new Set(modFields)].join('|')})=`, 'g')
        : null;

    for (const [path, text] of Object.entries(nextFiles))
    {
        // Skip status/feature files where strength/dexterity are combat status ids
        if (path.endsWith('statuses.json') || path.includes('/features/'))
        {
            continue;
        }
        if (path.endsWith('.json'))
        {
            const parsed = JSON.parse(text);
            const scanObj = path === 'content/source/scoring.json'
                ? {
                    items: parsed.items,
                    changeAttribute: parsed.effects?.changeAttribute,
                }
                : parsed;
            const scanText = JSON.stringify(scanObj);
            const matches = [...scanText.matchAll(keyRegex)]
                .map(match => match[MIG_NUMS.zero].replace(/["\s:]/g, ''));
            if (matches.length > MIG_NUMS.zero)
            {
                const unique = [...new Set(matches)];
                findings.push({ path, keys: unique, count: matches.length });
            }
        }
        if (modRegex && (path.endsWith('.csv') || path.endsWith('.json')))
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
    const sourceAttributes = filesMap['content/source/attributes.json']
        ? JSON.parse(filesMap['content/source/attributes.json'])
        : [];
    const creationModes = filesMap['content/source/creationModes.json']
        ? JSON.parse(filesMap['content/source/creationModes.json'])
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

    // 1. content/source/attributes.json
    if (filesMap['content/source/attributes.json'])
    {
        const entries = lookup.targetAttributes.map(attr =>
        {
            const policyName = lookup.newToGroup.get(attr.id)?.policy || 'new';
            return {
                label: `${attr.label} (${attr.shortLabel})`,
                before: (lookup.newToGroup.get(attr.id)?.from || []).join(' + ') || '(new)',
                after: `${attr.id} (order ${attr.order}, policy: ${policyName})`,
            };
        });
        recordChange(
            'content/source/attributes.json',
            stableJson(lookup.targetAttributes),
            entries,
        );
    }

    // 2. content/source/attributeRules.json
    if (filesMap['content/source/attributeRules.json'])
    {
        const rules = JSON.parse(filesMap['content/source/attributeRules.json']);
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
                    includeAllTargets: MIG_FLAGS.yes,
                    defaultMissing: mode?.baseline ?? MIG_NUMS.one,
                    integer: MIG_FLAGS.yes,
                });
                if (mode && mode.redistribution === 'fixedTotal')
                {
                    const floor = mode.belowBaseline === 'forbid'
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
        const migrations = [...lookup.newToGroup.values()]
            .filter(group => group.from.some(id => id !== group.to))
            .map(group =>
            {
                const defaultValObj = Number.isFinite(group.defaultValue)
                    ? { defaultValue: group.defaultValue }
                    : {};
                return {
                    from: group.from,
                    to: group.to,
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
        recordChange('content/source/attributeRules.json', stableJson(nextRules), entries);
    }

    // 3. content/source/derivedStatRules.json
    if (filesMap['content/source/derivedStatRules.json'])
    {
        const derived = JSON.parse(filesMap['content/source/derivedStatRules.json']);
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
                : '(implicit)';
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
        recordChange('content/source/derivedStatRules.json', stableJson(nextDerived), entries);
    }

    // 4. content/source/balanceClassLevelBonus.json
    if (filesMap['content/source/balanceClassLevelBonus.json'])
    {
        const bonus = JSON.parse(filesMap['content/source/balanceClassLevelBonus.json']);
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
            'content/source/balanceClassLevelBonus.json',
            stableJson({ ...bonus, attributeByClass: nextAttrByClass }),
            entries,
        );
    }

    // 5. content/source/spellTraditions.json
    if (filesMap['content/source/spellTraditions.json'])
    {
        const trad = JSON.parse(filesMap['content/source/spellTraditions.json']);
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
            'content/source/spellTraditions.json',
            stableJson({ ...trad, traditions: nextTraditions }),
            entries,
        );
    }

    // 6. content/source/fixCoreMechanics.json
    if (filesMap['content/source/fixCoreMechanics.json'])
    {
        const fix = JSON.parse(filesMap['content/source/fixCoreMechanics.json']);
        const entries = [];
        if (Array.isArray(fix.ratings?.prAttributes))
        {
            const before = [...fix.ratings.prAttributes];
            const mapped = [
                ...new Set(before.map(id => mapAttributeId(id, lookup)).filter(Boolean)),
            ];
            fix.ratings.prAttributes = mapped;
            entries.push({
                label: 'ratings.prAttributes',
                before: JSON.stringify(before),
                after: JSON.stringify(mapped),
            });
            recordChange('content/source/fixCoreMechanics.json', stableJson(fix), entries);
        }
    }

    // 7. content/source/cards/*.json
    for (const [path, text] of Object.entries(filesMap))
    {
        if (!path.startsWith('content/source/cards/') || !path.endsWith('.json'))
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

    // 8. content/source/act1/2/3Enemies.json
    for (const actFile of [
        'content/source/act1Enemies.json',
        'content/source/act2Enemies.json',
        'content/source/act3Enemies.json',
    ])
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
            const nextAttrs = migrateAttributeRecord(enemy.attributes, lookup, {
                includeAllTargets: MIG_FLAGS.yes,
                defaultMissing: MIG_NUMS.one,
                integer: MIG_FLAGS.yes,
            });
            entries.push({
                label: enemy.name || enemy.id,
                before: JSON.stringify(enemy.attributes),
                after: JSON.stringify(nextAttrs),
            });
            return { ...enemy, attributes: nextAttrs };
        });
        recordChange(actFile, stableJson(migrated), entries);
    }

    // 9. content/source/equipmentRequirements.csv
    if (filesMap['content/source/equipmentRequirements.csv'])
    {
        const entries = [];
        const nextText = migrateCsvLines(
            filesMap['content/source/equipmentRequirements.csv'],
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
        });
        recordChange('content/source/equipmentRequirements.csv', nextText, entries);
    }

    // 10. content/source/equipMods.csv
    if (filesMap['content/source/equipMods.csv'])
    {
        const entries = [];
        const emittedStatFields = new Set();
        const nextText = migrateCsvLines(filesMap['content/source/equipMods.csv'], row =>
        {
            if (row.apply !== 'statPoint' || row.op === 'poise')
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
        recordChange('content/source/equipMods.csv', nextText, entries);
    }

    // 11. content/source/weapons.csv and content/source/outfits.csv
    for (const csvPath of ['content/source/weapons.csv', 'content/source/outfits.csv'])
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

    // 12. content/source/equipmentTypes.json
    if (filesMap['content/source/equipmentTypes.json'])
    {
        const data = JSON.parse(filesMap['content/source/equipmentTypes.json']);
        const entries = [];
        const walkMods = (obj, prefix) =>
        {
            if (!isPlainObject(obj))
            {
                return;
            }
            for (const [key, val] of Object.entries(obj))
            {
                if (key === 'mods' && Array.isArray(val))
                {
                    const nextMods = val.map(item => migrateModString(item, lookup));
                    if (JSON.stringify(nextMods) !== JSON.stringify(val))
                    {
                        entries.push({
                            label: prefix,
                            before: val.join(' | '),
                            after: nextMods.join(' | '),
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
        walkMods(data, '');
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange('content/source/equipmentTypes.json', stableJson(data), entries);
        }
    }

    // 13. content/source/itemProperties.json
    if (filesMap['content/source/itemProperties.json'])
    {
        const data = JSON.parse(filesMap['content/source/itemProperties.json']);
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
                const nextStats = migrateAttributeRecord(node.stats, lookup, {
                    includeAllTargets: MIG_FLAGS.no,
                    integer: MIG_FLAGS.yes,
                    preserveNonAttrKeys: MIG_FLAGS.yes,
                    nonAttrKeys: NON_ATTR_STAT_KEYS,
                });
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
                        before: node.mods.join('|'),
                        after: nextMods.join('|'),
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
        walkProps(data, 'itemProperties');
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange('content/source/itemProperties.json', stableJson(data), entries);
        }
    }

    // 14. content/source/itemUpgradeChanges.csv
    if (filesMap['content/source/itemUpgradeChanges.csv'])
    {
        const entries = [];
        const nextText = migrateCsvLines(filesMap['content/source/itemUpgradeChanges.csv'], row =>
        {
            let changed = MIG_FLAGS.no;
            const next = { ...row };
            for (const [col, val] of Object.entries(row))
            {
                if (typeof val === 'string' && val.includes('self.'))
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
                    label: row.id || row.itemId || 'row',
                    before: JSON.stringify(row),
                    after: JSON.stringify(next),
                });
                return next;
            }
            return row;
        });
        recordChange('content/source/itemUpgradeChanges.csv', nextText, entries);
    }

    // 15. content/source/scoring.json (gear traits & attribute weights)
    if (filesMap['content/source/scoring.json'])
    {
        const scoring = JSON.parse(filesMap['content/source/scoring.json']);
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
            migrateWeightMap(scoring.items.gearTraits, 'items.gearTraits');
        }
        if (isPlainObject(scoring.items?.attributes))
        {
            migrateWeightMap(scoring.items.attributes, 'items.attributes');
        }
        if (isPlainObject(scoring.effects?.changeAttribute))
        {
            migrateWeightMap(scoring.effects.changeAttribute, 'effects.changeAttribute');
        }
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange('content/source/scoring.json', stableJson(scoring), entries);
        }
    }

    // 16. games/ashenspire/packs/core/stats.json
    if (filesMap['games/ashenspire/packs/core/stats.json'])
    {
        const stats = JSON.parse(filesMap['games/ashenspire/packs/core/stats.json']);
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
            label: 'handAttribute & levelGains',
            before: `${prevHand} / ${Object.keys(stats.levelGains || {}).join(', ')}`,
            after: `${nextHand} / ${lookup.targetIds.join(', ')}`,
        });
        recordChange('games/ashenspire/packs/core/stats.json', stableJson(nextStats), entries);
    }

    // 17. engine/modules/cards/defaults.json
    if (filesMap['engine/modules/cards/defaults.json'])
    {
        const cardsDefaults = JSON.parse(filesMap['engine/modules/cards/defaults.json']);
        const mapped = mapAttributeId(cardsDefaults.handAttribute, lookup);
        if (mapped && mapped !== cardsDefaults.handAttribute)
        {
            recordChange(
                'engine/modules/cards/defaults.json',
                stableJson({ ...cardsDefaults, handAttribute: mapped }),
                [{ label: 'handAttribute', before: cardsDefaults.handAttribute, after: mapped }],
            );
        }
    }

    // 18. engine/modules/characters/defaults.json
    if (filesMap['engine/modules/characters/defaults.json'])
    {
        const charsDefaults = JSON.parse(filesMap['engine/modules/characters/defaults.json']);
        const entries = [];
        const nextStatRules = {};
        for (const [statId, row] of Object.entries(charsDefaults.statRules || {}))
        {
            nextStatRules[statId] = migrateAttributeRecord(row, lookup, {
                includeAllTargets: MIG_FLAGS.no,
                integer: MIG_FLAGS.no,
                preserveNonAttrKeys: MIG_FLAGS.yes,
                nonAttrKeys: new Set(['perLevel']),
            });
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
            caps: migrateAttributeRecord(charsDefaults.attributeFill?.caps || {}, lookup, {
                includeAllTargets: MIG_FLAGS.no,
                integer: MIG_FLAGS.yes,
            }),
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
                        migrateAttributeRecord(caps, lookup, {
                            includeAllTargets: MIG_FLAGS.no,
                            integer: MIG_FLAGS.yes,
                        }),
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
            label: 'statRules & attributeFill',
            before: (charsDefaults.attributeFill?.defaultPriority || []).join(', '),
            after: nextFill.defaultPriority.join(', '),
        });
        recordChange(
            'engine/modules/characters/defaults.json',
            stableJson(nextCharsDefaults),
            entries,
        );
    }

    // 19. engine/modules/gear/defaults.json
    if (filesMap['engine/modules/gear/defaults.json'])
    {
        const gearDefaults = JSON.parse(filesMap['engine/modules/gear/defaults.json']);
        const entries = [];
        if (isPlainObject(gearDefaults.pointValues))
        {
            gearDefaults.pointValues = migrateAttributeRecord(gearDefaults.pointValues, lookup, {
                includeAllTargets: MIG_FLAGS.yes,
                defaultMissing: MIG_NUMS.one,
                integer: MIG_FLAGS.no,
                preserveNonAttrKeys: MIG_FLAGS.yes,
                nonAttrKeys: RATING_NON_ATTR_KEYS,
            });
        }
        const migrateBonusBlock = (block) =>
        {
            if (isPlainObject(block?.bonus))
            {
                block.bonus = migrateAttributeRecord(block.bonus, lookup, {
                    includeAllTargets: MIG_FLAGS.no,
                    integer: MIG_FLAGS.no,
                });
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
            label: 'pointValues & bonus weights',
            before: lookup.sourceIds.join(', '),
            after: lookup.targetIds.join(', '),
        });
        recordChange('engine/modules/gear/defaults.json', stableJson(gearDefaults), entries);
    }

    // 20. games/ashenspire/packs/core/gear.json
    if (filesMap['games/ashenspire/packs/core/gear.json'])
    {
        const gearList = JSON.parse(filesMap['games/ashenspire/packs/core/gear.json']);
        const entries = [];
        const migrated = gearList.map(item =>
        {
            const next = structuredClone(item);
            let touched = MIG_FLAGS.no;
            if (isPlainObject(next.points))
            {
                const nextPoints = migrateAttributeRecord(next.points, lookup, {
                    includeAllTargets: MIG_FLAGS.no,
                    integer: MIG_FLAGS.yes,
                    preserveNonAttrKeys: MIG_FLAGS.yes,
                    nonAttrKeys: RATING_NON_ATTR_KEYS,
                });
                if (JSON.stringify(nextPoints) !== JSON.stringify(next.points))
                {
                    next.points = nextPoints;
                    touched = MIG_FLAGS.yes;
                }
            }
            if (isPlainObject(next.weights?.bonus))
            {
                const nextBonus = migrateAttributeRecord(next.weights.bonus, lookup, {
                    includeAllTargets: MIG_FLAGS.no,
                    integer: MIG_FLAGS.no,
                });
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
            recordChange('games/ashenspire/packs/core/gear.json', stableJson(migrated), entries);
        }
    }

    // 21. games/ashenspire/packs/core/enemyRelics.json
    if (filesMap['games/ashenspire/packs/core/enemyRelics.json'])
    {
        const relics = JSON.parse(filesMap['games/ashenspire/packs/core/enemyRelics.json']);
        const entries = [];
        const migrated = relics.map(relic =>
        {
            if (!Array.isArray(relic.modifiers))
            {
                return relic;
            }
            const nextMods = migrateModString(relic.modifiers.join('|'), lookup)
                .split('|')
                .filter(Boolean);
            if (JSON.stringify(nextMods) !== JSON.stringify(relic.modifiers))
            {
                entries.push({
                    label: relic.id,
                    before: relic.modifiers.join(', '),
                    after: nextMods.join(', '),
                });
                return { ...relic, modifiers: nextMods };
            }
            return relic;
        });
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange(
                'games/ashenspire/packs/core/enemyRelics.json',
                stableJson(migrated),
                entries,
            );
        }
    }

    // 22. games/ashenspire/packs/core/cards.json & enemyCards.json
    for (const packCardsPath of [
        'games/ashenspire/packs/core/cards.json',
        'games/ashenspire/packs/core/enemyCards.json',
    ])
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

    // 23. games/ashenspire/packs/core/characters.json
    if (filesMap['games/ashenspire/packs/core/characters.json'])
    {
        const characters = JSON.parse(filesMap['games/ashenspire/packs/core/characters.json']);
        const statsJson = filesMap['games/ashenspire/packs/core/stats.json'];
        const playerBudget = statsJson
            ? (JSON.parse(statsJson).attributePointTotal || DEFAULT_PLAYER_POINT_BUDGET)
            : DEFAULT_PLAYER_POINT_BUDGET;
        const entries = [];
        const migrated = characters.map(row =>
        {
            const next = structuredClone(row);
            let touched = MIG_FLAGS.no;
            const isPlayer = Array.isArray(next.tags) && next.tags.includes('character.player');
            if (isPlainObject(next.attributes))
            {
                let nextAttrs = migrateAttributeRecord(next.attributes, lookup, {
                    includeAllTargets: isPlayer,
                    defaultMissing: MIG_NUMS.one,
                    integer: MIG_FLAGS.yes,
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
                next.attributeCaps = migrateAttributeRecord(next.attributeCaps, lookup, {
                    includeAllTargets: MIG_FLAGS.no,
                    integer: MIG_FLAGS.yes,
                });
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
                'games/ashenspire/packs/core/characters.json',
                stableJson(migrated),
                entries,
            );
        }
    }

    // 24. games/ashenspire/packs/core/characters/*.json and enemies/*.json
    const sheetStatsJson = filesMap['games/ashenspire/packs/core/stats.json'];
    const sheetPlayerBudget = sheetStatsJson
        ? (JSON.parse(sheetStatsJson).attributePointTotal || DEFAULT_PLAYER_POINT_BUDGET)
        : DEFAULT_PLAYER_POINT_BUDGET;
    for (const [path, text] of Object.entries(filesMap))
    {
        const isCharSheet = path.startsWith('games/ashenspire/packs/core/characters/')
            || path.startsWith('games/ashenspire/packs/core/enemies/');
        if (!isCharSheet || !path.endsWith('.json'))
        {
            continue;
        }
        const sheet = JSON.parse(text);
        const entries = [];
        let touched = MIG_FLAGS.no;
        const isPlayer = Array.isArray(sheet.tags) && sheet.tags.includes('character.player');
        if (isPlainObject(sheet.stats))
        {
            if (isPlainObject(sheet.stats.attributes))
            {
                const before = JSON.stringify(sheet.stats.attributes);
                let nextAttrs = migrateAttributeRecord(sheet.stats.attributes, lookup, {
                    includeAllTargets: isPlayer,
                    defaultMissing: MIG_NUMS.one,
                    integer: MIG_FLAGS.yes,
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
                    {
                        includeAllTargets: MIG_FLAGS.no,
                        integer: MIG_FLAGS.yes,
                    },
                );
                touched = MIG_FLAGS.yes;
            }
        }
        if (touched)
        {
            recordChange(path, stableJson(sheet), entries);
        }
    }

    // 25. games/ashenspire/templates.json
    if (filesMap['games/ashenspire/templates.json'])
    {
        const templates = JSON.parse(filesMap['games/ashenspire/templates.json']);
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
                node.attributes = migrateAttributeRecord(node.attributes, lookup, {
                    includeAllTargets: MIG_FLAGS.yes,
                    defaultMissing: MIG_NUMS.one,
                    integer: MIG_FLAGS.yes,
                });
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
        walkTemplates(templates, 'templates');
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange('games/ashenspire/templates.json', stableJson(templates), entries);
        }
    }

    // 26. content/source/balanceSkill.json (linkedAttributes)
    if (filesMap['content/source/balanceSkill.json'])
    {
        const skill = JSON.parse(filesMap['content/source/balanceSkill.json']);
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
                const nextList = [
                    ...new Set(list.map(id => mapAttributeId(id, lookup)).filter(Boolean)),
                ];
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
            recordChange('content/source/balanceSkill.json', stableJson(skill), entries);
        }
    }

    // 27. content/source/balanceLevelUp.json (classPrimaryAttribute)
    if (filesMap['content/source/balanceLevelUp.json'])
    {
        const levelUp = JSON.parse(filesMap['content/source/balanceLevelUp.json']);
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
        walkLevelUp(levelUp, 'balanceLevelUp');
        if (entries.length > MIG_NUMS.zero)
        {
            recordChange('content/source/balanceLevelUp.json', stableJson(levelUp), entries);
        }
    }

    // 28. content/source/balanceProgression.json (classAttributes)
    if (filesMap['content/source/balanceProgression.json'])
    {
        const prog = JSON.parse(filesMap['content/source/balanceProgression.json']);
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
                const nextList = [
                    ...new Set(list.map(id => mapAttributeId(id, lookup)).filter(Boolean)),
                ];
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
            recordChange('content/source/balanceProgression.json', stableJson(prog), entries);
        }
    }

    // 29. content/source/itemUpgradeChanges.csv (requirement:<attr>)
    if (filesMap['content/source/itemUpgradeChanges.csv'])
    {
        const upgradeCsv = filesMap['content/source/itemUpgradeChanges.csv'];
        const lines = upgradeCsv.split(/\r?\n/);
        const entries = [];
        const reqPattern = /,requirement:([a-zA-Z0-9_]+),/g;
        const nextLines = lines.map((line, index) =>
        {
            if (!line || line.startsWith('#') || index === MIG_NUMS.zero)
            {
                return line;
            }
            const nextLine = line.replace(reqPattern, (full, attrId) =>
            {
                const mapped = mapAttributeId(attrId, lookup);
                if (mapped && mapped !== attrId)
                {
                    entries.push({
                        label: `line ${index + MIG_NUMS.one}`,
                        before: `requirement:${attrId}`,
                        after: `requirement:${mapped}`,
                    });
                    return `,requirement:${mapped},`;
                }
                return full;
            });
            return nextLine;
        });
        if (entries.length > MIG_NUMS.zero)
        {
            const newline = upgradeCsv.includes('\r\n') ? '\r\n' : '\n';
            recordChange(
                'content/source/itemUpgradeChanges.csv',
                nextLines.join(newline),
                entries,
            );
        }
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

/**
 * Rebuilds `draft.newAttributes` cleanly from `draft.mappings` for N -> M edits.
 * Mutates and returns `draft.newAttributes`.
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
    const existingById = new Map((draft?.newAttributes || []).map(attr => [attr.id, attr]));
    const currentById = new Map((currentAttributes || []).map(attr => [attr.id, attr]));
    const seen = new Set();
    const nextAttrs = [];
    let order = meta.initialOrder;
    for (const row of draft?.mappings || [])
    {
        const targetId = String(row?.to || '')
            .trim()
            .replace(ID_SANITIZE_REGEX, '');
        if (!targetId || seen.has(targetId))
        {
            continue;
        }
        seen.add(targetId);
        const base = existingById.get(targetId) || currentById.get(targetId) || {};
        const head = targetId[meta.capitalizeIndex].toUpperCase();
        const fallbackLabel = head + targetId.slice(meta.capitalizeTailIndex);
        const fallbackShort = targetId
            .slice(meta.firstSliceIndex, meta.shortLabelLength)
            .toUpperCase();
        const fallbackSense = String(meta.senseTemplate || '')
            .replace(meta.senseIdToken, targetId);
        const paletteIdx = (order - meta.initialOrder) % palette.length;
        nextAttrs.push({
            id: targetId,
            label: row.label || base.label || fallbackLabel,
            shortLabel: row.shortLabel || base.shortLabel || fallbackShort,
            order,
            disclosure: base.disclosure || meta.disclosure,
            sense: base.sense || fallbackSense,
            icon: base.icon || meta.icon,
            color: base.color || palette[paletteIdx],
            startingValue: base.startingValue ?? meta.startingValue,
            triggeredRules: Array.isArray(base.triggeredRules)
                ? base.triggeredRules
                : [],
        });
        order += meta.orderStep;
    }
    if (draft && typeof draft === 'object')
    {
        draft.newAttributes = nextAttrs;
    }
    return nextAttrs;
}
