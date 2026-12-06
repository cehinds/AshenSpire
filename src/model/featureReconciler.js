// Pure shared feature & rule reconciler used by both the game engine and Score Studio.
// Audits cards and equipment against active features, ops, stats, statuses, keywords, and stances;
// auto-strips unlisted features, flags non-operational entries, and ranks category/tag replacements.
import { featureReconciler as CFG } from '../content/generated/featureReconciler.js';
import { ruleVocab } from '../content/generated/ruleVocab.js';
import { featureCatalog as DEFAULT_CATALOG } from '../content/generated/featureCatalog.js';
import { AttributeIdsOf } from './attributeIds.js';

export const RECONCILE_STATUS = CFG.status;
export const RECONCILE_KIND = CFG.kinds;

const STATUS_OPS = new Set(CFG.ops.statusOps);
const SELF_CATEGORIES = new Set(CFG.selfTargetCategories);
const ZERO = 0;
const ONE = 1;
const TOKEN_RE = /\{([^{}]+)\}/g;

function isPlainObject(value)
{
    return Boolean(value) && typeof value === typeof CFG && !Array.isArray(value);
}

function fillReason(template, id)
{
    return template.replace(TOKEN_RE, () => id);
}

function readPath(obj, path)
{
    let cur = obj;
    for (const key of path)
    {
        if (!isPlainObject(cur))
        {
            return undefined;
        }
        cur = cur[key];
    }
    return cur;
}

function resolveFeatureActive(id, features, switches, includeProfileSwitches, memo, visiting)
{
    if (memo.has(id))
    {
        return memo.get(id);
    }
    const row = features[id];
    if (!row)
    {
        memo.set(id, true);
        return true;
    }
    if (visiting.has(id))
    {
        memo.set(id, false);
        return false;
    }
    visiting.add(id);
    const hasProfileSwitch = Boolean(row.parts?.profileSwitch);
    const switchVal = switches.has(id) ? switches.get(id) : undefined;
    let on = hasProfileSwitch && !includeProfileSwitches
        ? true
        : (switchVal !== undefined ? Boolean(switchVal) : row.enabled !== false);
    if (on && Array.isArray(row.requires))
    {
        for (const reqId of row.requires)
        {
            if (!resolveFeatureActive(
                reqId,
                features,
                switches,
                includeProfileSwitches,
                memo,
                visiting,
            ))
            {
                on = false;
                break;
            }
        }
    }
    visiting.delete(id);
    memo.set(id, on);
    return on;
}

function buildFeatureSwitchMap(systemModules)
{
    const switches = new Map();
    if (!isPlainObject(systemModules))
    {
        return switches;
    }
    for (const [featureId, path] of Object.entries(CFG.profileSwitches))
    {
        const val = readPath(systemModules, path);
        if (typeof val === typeof true)
        {
            switches.set(featureId, val);
        }
    }
    return switches;
}

function collectFeatureMaps(catalog, systemModules, includeProfileSwitches)
{
    const features = catalog?.features || {};
    const switches = buildFeatureSwitchMap(systemModules);
    const memo = new Map();
    const activeFeatures = new Map();
    const inactiveFeatures = new Map();
    for (const [id, row] of Object.entries(features))
    {
        const active = resolveFeatureActive(
            id,
            features,
            switches,
            includeProfileSwitches,
            memo,
            new Set(),
        );
        const meta = {
            id,
            label: row.name || id,
            category: row.family || CFG.categories.fallback,
            tags: Array.isArray(row.tags) ? row.tags : [row.family || CFG.categories.fallback],
            statusId: row.statusId || null,
            requires: Array.isArray(row.requires) ? row.requires : [],
        };
        (active ? activeFeatures : inactiveFeatures).set(id, meta);
    }
    return { activeFeatures, inactiveFeatures };
}

function collectActionMaps(actions, activeFeatures, inactiveFeatures)
{
    const activeOps = new Map();
    const inactiveOps = new Map();
    for (const entry of actions || [])
    {
        if (!entry?.id)
        {
            continue;
        }
        const reqOff = entry.requiresFeature && inactiveFeatures.has(entry.requiresFeature);
        const active = entry.enabled !== false && !reqOff;
        const meta = {
            id: entry.id,
            label: entry.words || entry.id,
            category: entry.category || CFG.categories.fallback,
            tags: Array.isArray(entry.tags) ? entry.tags : [],
            scope: entry.scope || null,
            requiresFeature: entry.requiresFeature || null,
            spec: entry.spec || null,
        };
        (active ? activeOps : inactiveOps).set(entry.id, meta);
    }
    return { activeOps, inactiveOps };
}

function collectStatusMaps(statuses, activeFeatures, inactiveFeatures)
{
    const activeStatuses = new Map();
    const inactiveStatuses = new Map();
    const featureByStatus = new Map();
    for (const feat of [...activeFeatures.values(), ...inactiveFeatures.values()])
    {
        if (feat.statusId)
        {
            featureByStatus.set(feat.statusId, feat);
        }
    }
    for (const feat of inactiveFeatures.values())
    {
        if (feat.statusId)
        {
            inactiveStatuses.set(feat.statusId, feat);
        }
    }
    const list = Array.isArray(statuses)
        ? statuses
        : isPlainObject(statuses)
            ? Object.entries(statuses).map(([id, row]) => ({ id, ...row }))
            : null;
    if (list)
    {
        for (const row of list)
        {
            if (!row?.id)
            {
                continue;
            }
            const feat = featureByStatus.get(row.id);
            const active = row.enabled !== false && !inactiveStatuses.has(row.id);
            const meta = {
                id: row.id,
                label: row.name || feat?.label || row.id,
                category: row.category || feat?.category || CFG.categories.modifiers,
                tags: Array.isArray(row.tags) ? row.tags : (feat?.tags || [CFG.categories.status]),
            };
            if (active)
            {
                activeStatuses.set(row.id, meta);
            }
            else
            {
                inactiveStatuses.set(row.id, meta);
            }
        }
    }
    return { activeStatuses, inactiveStatuses, hasExplicitStatuses: Boolean(list) };
}

function collectKeywordMaps(keywords)
{
    const activeKeywords = new Map();
    const inactiveKeywords = new Map();
    const list = Array.isArray(keywords)
        ? keywords
        : isPlainObject(keywords)
            ? Object.entries(keywords).map(([id, row]) => ({ id, ...row }))
            : null;
    if (list)
    {
        for (const row of list)
        {
            if (!row?.id)
            {
                continue;
            }
            const meta = {
                id: row.id,
                label: row.name || row.id,
                category: row.category || CFG.categories.keyword,
                tags: Array.isArray(row.tags) ? row.tags : [CFG.categories.keyword],
            };
            (row.enabled !== false ? activeKeywords : inactiveKeywords).set(row.id, meta);
        }
    }
    return { activeKeywords, inactiveKeywords, hasExplicitKeywords: Boolean(list) };
}

function collectIdSet(rows)
{
    if (!rows)
    {
        return null;
    }
    const list = Array.isArray(rows)
        ? rows
        : isPlainObject(rows)
            ? Object.keys(rows)
            : [];
    return new Set(list.map((row) => (typeof row === typeof CFG.prefixes.stat ? row : row?.id)).filter(Boolean));
}

/** Builds a unified active-feature manifest from external JSON catalogs & profile switches. */
export function BuildActiveFeatureManifest(sources = {})
{
    const catalog = sources.featureCatalog ?? DEFAULT_CATALOG;
    const actions = sources.actions ?? ruleVocab.actions;
    const includeProfileSwitches = sources.includeProfileSwitches !== false;
    const { activeFeatures, inactiveFeatures } = collectFeatureMaps(
        catalog,
        sources.systemModules,
        includeProfileSwitches,
    );
    const { activeOps, inactiveOps } = collectActionMaps(actions, activeFeatures, inactiveFeatures);
    const statusMaps = collectStatusMaps(sources.statuses, activeFeatures, inactiveFeatures);
    const keywordMaps = collectKeywordMaps(sources.keywords);
    const activeAttributes = sources.attributes ? new Set(AttributeIdsOf(sources.attributes)) : null;
    const activeStances = collectIdSet(sources.stances);
    const hasRestrictions = inactiveOps.size > ZERO
        || statusMaps.inactiveStatuses.size > ZERO
        || keywordMaps.inactiveKeywords.size > ZERO
        || inactiveFeatures.size > ZERO
        || Boolean(activeAttributes)
        || Boolean(activeStances);
    return {
        activeFeatures,
        inactiveFeatures,
        activeOps,
        inactiveOps,
        ...statusMaps,
        ...keywordMaps,
        activeAttributes,
        activeStances,
        hasRestrictions,
    };
}

function effectAmount(eff)
{
    if (Number.isFinite(eff?.[CFG.fields.amount]))
    {
        return eff[CFG.fields.amount];
    }
    if (Number.isFinite(eff?.[CFG.fields.stacks]))
    {
        return eff[CFG.fields.stacks];
    }
    return CFG.weights.defaultAmount;
}

function isOpActive(op, manifest)
{
    if (!op)
    {
        return true;
    }
    if (manifest.inactiveOps.has(op))
    {
        return false;
    }
    if (manifest.activeOps.size > ZERO)
    {
        return manifest.activeOps.has(op);
    }
    return true;
}

function isStatusActive(statusId, manifest)
{
    if (!statusId)
    {
        return true;
    }
    if (manifest.inactiveStatuses.has(statusId))
    {
        return false;
    }
    if (manifest.hasExplicitStatuses)
    {
        return manifest.activeStatuses.has(statusId);
    }
    return true;
}

function isKeywordActive(keywordId, manifest)
{
    if (!keywordId)
    {
        return true;
    }
    if (manifest.inactiveKeywords.has(keywordId))
    {
        return false;
    }
    if (manifest.hasExplicitKeywords)
    {
        return manifest.activeKeywords.has(keywordId);
    }
    return true;
}

function buildRemovedRecord(kind, id, meta, eff, path)
{
    return {
        kind,
        id,
        label: meta?.label || id,
        category: meta?.category || CFG.categories.fallback,
        tags: Array.isArray(meta?.tags) ? meta.tags : [],
        amount: eff ? effectAmount(eff) : CFG.weights.defaultAmount,
        path,
        original: eff || id,
    };
}

function checkPredicateRule(pred, manifest, report)
{
    if (!isPlainObject(pred))
    {
        return;
    }
    if (pred.status && !isStatusActive(pred.status, manifest))
    {
        report.fatalReasons.push(fillReason(CFG.reasons.unlistedStatus, pred.status));
    }
    if (pred.stance && manifest.activeStances && !manifest.activeStances.has(pred.stance))
    {
        report.fatalReasons.push(fillReason(CFG.reasons.missingStance, pred.stance));
    }
}

function inspectEffectBranches(eff, manifest, path, report)
{
    let copy = eff;
    let changed = false;
    for (const branchKey of CFG.ops.branchKeys)
    {
        if (Array.isArray(copy?.[branchKey]))
        {
            const res = reconcileEffectList(copy[branchKey], manifest, path, report);
            if (res.changed)
            {
                copy = { ...copy, [branchKey]: res.list };
                changed = true;
            }
        }
    }
    return { eff: copy, changed };
}

function reconcileEffectList(effects, manifest, path, report)
{
    if (!Array.isArray(effects))
    {
        return { list: effects, changed: false };
    }
    const kept = [];
    let changed = false;
    for (const eff of effects)
    {
        if (eff?.op && !isOpActive(eff.op, manifest))
        {
            const meta = manifest.inactiveOps.get(eff.op);
            report.removed.push(buildRemovedRecord(CFG.kinds.op, eff.op, meta, eff, path));
            report.reasons.push(fillReason(CFG.reasons.unlistedOp, eff.op));
            changed = true;
            continue;
        }
        if (eff && STATUS_OPS.has(eff.op) && eff.status && !isStatusActive(eff.status, manifest))
        {
            const meta = manifest.inactiveStatuses.get(eff.status);
            report.removed.push(buildRemovedRecord(CFG.kinds.status, eff.status, meta, eff, path));
            report.reasons.push(fillReason(CFG.reasons.unlistedStatus, eff.status));
            changed = true;
            continue;
        }
        if (eff?.op === CFG.ops.changeAttribute && eff.attribute
            && manifest.activeAttributes && !manifest.activeAttributes.has(eff.attribute))
        {
            report.removed.push(buildRemovedRecord(
                CFG.kinds.attribute,
                eff.attribute,
                { category: CFG.categories.modifiers, tags: [] },
                eff,
                path,
            ));
            report.fatalReasons.push(fillReason(CFG.reasons.missingAttribute, eff.attribute));
            changed = true;
            continue;
        }
        if (eff?.op === CFG.ops.enterStance && eff.stance
            && manifest.activeStances && !manifest.activeStances.has(eff.stance))
        {
            report.fatalReasons.push(fillReason(CFG.reasons.missingStance, eff.stance));
        }
        checkPredicateRule(eff?.if, manifest, report);
        const nested = inspectEffectBranches(eff, manifest, path, report);
        if (nested.changed)
        {
            changed = true;
        }
        kept.push(nested.eff);
    }
    return { list: changed ? kept : effects, changed };
}

function reconcileKeywords(keywords, manifest, report)
{
    if (!Array.isArray(keywords))
    {
        return { list: keywords, changed: false };
    }
    const kept = [];
    let changed = false;
    for (const kw of keywords)
    {
        if (!isKeywordActive(kw, manifest))
        {
            const meta = manifest.inactiveKeywords.get(kw);
            report.removed.push(buildRemovedRecord(
                CFG.kinds.keyword,
                kw,
                meta,
                null,
                CFG.paths.keywords,
            ));
            report.reasons.push(fillReason(CFG.reasons.unlistedKeyword, kw));
            changed = true;
            continue;
        }
        kept.push(kw);
    }
    return { list: changed ? kept : keywords, changed };
}

function checkTextReferences(card, manifest, report)
{
    const text = card?.textTemplate || card?.text;
    if (typeof text !== typeof CFG.prefixes.stat || !manifest.activeAttributes)
    {
        return;
    }
    for (const match of text.matchAll(TOKEN_RE))
    {
        const key = match[ONE];
        if (manifest.inactiveFeatures.has(key) || manifest.inactiveStatuses.has(key))
        {
            report.reasons.push(fillReason(CFG.reasons.staleText, key));
        }
    }
}

/** Pure non-mutating reconciliation and operational health audit for one card. */
export function ReconcileCard(card, manifest)
{
    const report = { removed: [], reasons: [], fatalReasons: [] };
    if (!card || !manifest)
    {
        return {
            card,
            status: CFG.status.operational,
            changed: false,
            quarantined: false,
            removed: [],
            reasons: [],
        };
    }
    let copy = card;
    let changed = false;
    const hadEffects = Array.isArray(card.effects) && card.effects.length > ZERO;
    const main = reconcileEffectList(card.effects, manifest, CFG.paths.effects, report);
    if (main.changed)
    {
        copy = { ...copy, effects: main.list };
        changed = true;
    }
    if (isPlainObject(card.upgrade) && Array.isArray(card.upgrade.effects))
    {
        const up = reconcileEffectList(
            card.upgrade.effects,
            manifest,
            CFG.paths.upgradeEffects,
            report,
        );
        if (up.changed)
        {
            copy = { ...copy, upgrade: { ...copy.upgrade, effects: up.list } };
            changed = true;
        }
    }
    const kw = reconcileKeywords(card.keywords, manifest, report);
    if (kw.changed)
    {
        copy = { ...copy, keywords: kw.list };
        changed = true;
    }
    checkTextReferences(copy, manifest, report);
    const quarantined = card.disabled === true;
    if (quarantined)
    {
        report.fatalReasons.push(CFG.reasons.quarantined);
    }
    const emptyAfterStrip = hadEffects && Array.isArray(copy.effects) && copy.effects.length === ZERO;
    if (emptyAfterStrip)
    {
        report.fatalReasons.push(CFG.reasons.emptyEffects);
    }
    const reasons = [...new Set([...report.fatalReasons, ...report.reasons])];
    const nonOperational = quarantined || emptyAfterStrip || report.fatalReasons.length > ZERO;
    const status = nonOperational
        ? CFG.status.nonOperational
        : (changed || reasons.length > ZERO ? CFG.status.modified : CFG.status.operational);
    return {
        card: copy,
        status,
        changed,
        quarantined,
        removed: report.removed,
        reasons,
    };
}

function reconcileModifierList(modifiers, manifest, path, report)
{
    if (!Array.isArray(modifiers))
    {
        return { list: modifiers, changed: false };
    }
    const kept = [];
    let changed = false;
    for (const mod of modifiers)
    {
        const target = mod?.target;
        if (typeof target === typeof CFG.prefixes.stat
            && target.startsWith(CFG.prefixes.stat)
            && manifest.activeAttributes)
        {
            const attr = target.slice(CFG.prefixes.stat.length);
            if (!manifest.activeAttributes.has(attr))
            {
                report.removed.push(buildRemovedRecord(
                    CFG.kinds.attribute,
                    attr,
                    { category: CFG.categories.modifiers, tags: [] },
                    mod,
                    path,
                ));
                report.fatalReasons.push(fillReason(CFG.reasons.missingAttribute, attr));
                changed = true;
                continue;
            }
        }
        checkPredicateRule(mod?.if, manifest, report);
        kept.push(mod);
    }
    return { list: changed ? kept : modifiers, changed };
}

function reconcileTriggerArray(triggers, manifest, path, report)
{
    if (!Array.isArray(triggers))
    {
        return { list: triggers, changed: false };
    }
    const kept = [];
    let changed = false;
    for (const trig of triggers)
    {
        checkPredicateRule(trig?.if, manifest, report);
        const res = reconcileEffectList(trig?.do, manifest, path, report);
        if (res.changed)
        {
            changed = true;
            if (Array.isArray(res.list) && res.list.length > ZERO)
            {
                kept.push({ ...trig, do: res.list });
            }
            continue;
        }
        kept.push(trig);
    }
    return { list: changed ? kept : triggers, changed };
}

function reconcileEquipmentBody(rec, manifest, report)
{
    if (!isPlainObject(rec))
    {
        return { record: rec, changed: false, emptyAfterStrip: false };
    }
    let copy = rec;
    let changed = false;
    const hadAny = (rec.modifiers?.length || ZERO)
        + (rec.triggers?.length || ZERO)
        + (rec.eventTriggers?.length || ZERO) > ZERO;
    const mods = reconcileModifierList(rec.modifiers, manifest, CFG.paths.modifiers, report);
    if (mods.changed)
    {
        copy = { ...copy, modifiers: mods.list };
        changed = true;
    }
    const t1 = reconcileTriggerArray(rec.triggers, manifest, CFG.paths.triggers, report);
    if (t1.changed)
    {
        copy = { ...copy, triggers: t1.list };
        changed = true;
    }
    const t2 = reconcileTriggerArray(
        rec.eventTriggers,
        manifest,
        CFG.paths.eventTriggers,
        report,
    );
    if (t2.changed)
    {
        copy = { ...copy, eventTriggers: t2.list };
        changed = true;
    }
    const remaining = (copy.modifiers?.length || ZERO)
        + (copy.triggers?.length || ZERO)
        + (copy.eventTriggers?.length || ZERO);
    return { record: copy, changed, emptyAfterStrip: hadAny && remaining === ZERO };
}

/** Pure non-mutating reconciliation and operational audit for equipment/relics (direct or raw). */
export function ReconcileEquipment(item, manifest)
{
    const report = { removed: [], reasons: [], fatalReasons: [] };
    if (!item || !manifest)
    {
        return {
            item,
            status: CFG.status.operational,
            changed: false,
            quarantined: false,
            removed: [],
            reasons: [],
        };
    }
    const top = reconcileEquipmentBody(item, manifest, report);
    const raw = isPlainObject(top.record?.raw)
        ? reconcileEquipmentBody(top.record.raw, manifest, report)
        : { record: top.record?.raw, changed: false, emptyAfterStrip: false };
    const changed = top.changed || raw.changed;
    const copy = raw.changed ? { ...top.record, raw: raw.record } : top.record;
    const quarantined = item.disabled === true || item.raw?.disabled === true;
    if (quarantined)
    {
        report.fatalReasons.push(CFG.reasons.quarantined);
    }
    if (top.emptyAfterStrip || raw.emptyAfterStrip)
    {
        report.fatalReasons.push(CFG.reasons.emptyEffects);
    }
    const reasons = [...new Set([...report.fatalReasons, ...report.reasons])];
    const nonOperational = quarantined
        || top.emptyAfterStrip
        || raw.emptyAfterStrip
        || report.fatalReasons.length > ZERO;
    const status = nonOperational
        ? CFG.status.nonOperational
        : (changed || reasons.length > ZERO ? CFG.status.modified : CFG.status.operational);
    return { item: copy, status, changed, quarantined, removed: report.removed, reasons };
}

function recordByFeature(byFeature, removedList, entryId)
{
    for (const rem of removedList)
    {
        const key = rem.kind + CFG.keySeparator + rem.id;
        if (!byFeature[key])
        {
            byFeature[key] = {
                key,
                kind: rem.kind,
                id: rem.id,
                label: rem.label,
                category: rem.category,
                tags: rem.tags,
                count: ZERO,
                entityIds: [],
                sampleRemoved: rem,
            };
        }
        const bucket = byFeature[key];
        bucket.count += ONE;
        if (!bucket.entityIds.includes(entryId))
        {
            bucket.entityIds.push(entryId);
        }
    }
}

/** Audits all cards and equipment against the active feature manifest with aggregate breakdown. */
export function ReconcileContentBatch(cards, items, manifest)
{
    const cardEntries = [];
    const itemEntries = [];
    const byFeature = {};
    let changedCards = ZERO;
    let nonOperationalCards = ZERO;
    let quarantinedCards = ZERO;
    (cards || []).forEach((card, index) =>
    {
        const res = ReconcileCard(card, manifest);
        if (res.status === CFG.status.operational)
        {
            return;
        }
        if (res.changed)
        {
            changedCards += ONE;
        }
        if (res.status === CFG.status.nonOperational)
        {
            nonOperationalCards += ONE;
        }
        if (res.quarantined)
        {
            quarantinedCards += ONE;
        }
        recordByFeature(byFeature, res.removed, card.id);
        cardEntries.push({
            index,
            id: card.id,
            name: card.name || card.id,
            status: res.status,
            changed: res.changed,
            quarantined: res.quarantined,
            removed: res.removed,
            reasons: res.reasons,
            sanitized: res.card,
        });
    });
    let changedItems = ZERO;
    let nonOperationalItems = ZERO;
    let quarantinedItems = ZERO;
    (items || []).forEach((item, index) =>
    {
        const res = ReconcileEquipment(item, manifest);
        if (res.status === CFG.status.operational)
        {
            return;
        }
        if (res.changed)
        {
            changedItems += ONE;
        }
        if (res.status === CFG.status.nonOperational)
        {
            nonOperationalItems += ONE;
        }
        if (res.quarantined)
        {
            quarantinedItems += ONE;
        }
        const itemId = item.id || item.key;
        recordByFeature(byFeature, res.removed, itemId);
        itemEntries.push({
            index,
            id: itemId,
            name: item.name || item.raw?.name || itemId,
            status: res.status,
            changed: res.changed,
            quarantined: res.quarantined,
            removed: res.removed,
            reasons: res.reasons,
            sanitized: res.item,
        });
    });
    return {
        totalChanged: changedCards + changedItems,
        changedCards,
        changedItems,
        totalNonOperational: nonOperationalCards + nonOperationalItems,
        nonOperationalCards,
        nonOperationalItems,
        quarantinedCards,
        quarantinedItems,
        cardEntries,
        itemEntries,
        byFeature: Object.values(byFeature).sort((a, b) => b.count - a.count),
    };
}

function lookupScoringWeight(kind, id, scoring)
{
    if (!isPlainObject(scoring))
    {
        return CFG.weights.defaultWeight;
    }
    const table = kind === CFG.kinds.status ? scoring.statuses : scoring.effects;
    const raw = table?.[id];
    const num = typeof raw === typeof ZERO ? raw : raw?.weight;
    return Number.isFinite(num) && num > ZERO ? num : CFG.weights.defaultWeight;
}

/** Ranks active replacement features by same category, then overlapping tags, with power scaling. */
export function SuggestFeatureReplacements(removedEntry, manifest, scoring = null)
{
    if (!removedEntry || !manifest)
    {
        return [];
    }
    const isStatus = removedEntry.kind === CFG.kinds.status;
    const pool = isStatus && manifest.activeStatuses.size > ZERO
        ? [...manifest.activeStatuses.values()].map((s) => ({ ...s, kind: CFG.kinds.status }))
        : [...manifest.activeOps.values()]
            .filter((op) => op.scope !== CFG.ops.runScope)
            .map((op) => ({ ...op, kind: CFG.kinds.op }));
    const oldTags = new Set(removedEntry.tags || []);
    const oldWeight = lookupScoringWeight(removedEntry.kind, removedEntry.id, scoring);
    const rawAmount = Math.max(CFG.weights.minAmount, Number(removedEntry.amount) || CFG.weights.defaultAmount);
    return pool
        .filter((cand) => cand.id !== removedEntry.id)
        .map((cand) =>
        {
            const sameCategory = cand.category === removedEntry.category;
            const sharedTags = (cand.tags || []).filter((tag) => oldTags.has(tag));
            const score = (sameCategory ? CFG.weights.sameCategoryScore : ZERO)
                + (sharedTags.length * CFG.weights.sharedTagScore);
            const newWeight = lookupScoringWeight(cand.kind, cand.id, scoring);
            const scaledAmount = Math.max(
                CFG.weights.minAmount,
                Math.round((rawAmount * oldWeight) / newWeight),
            );
            return {
                ...cand,
                sameCategory,
                sharedTags,
                score,
                rawAmount,
                scaledAmount,
                oldWeight,
                newWeight,
            };
        })
        .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
}

function buildReplacementEffect(replacement, original, amount)
{
    const target = original?.[CFG.fields.target]
        || (SELF_CATEGORIES.has(replacement.category)
            ? CFG.fields.selfTarget
            : CFG.fields.defaultTarget);
    if (replacement.kind === CFG.kinds.status)
    {
        return {
            op: CFG.ops.applyStatus,
            target,
            status: replacement.id,
            [CFG.fields.stacks]: amount,
        };
    }
    return {
        op: replacement.id,
        target,
        [CFG.fields.amount]: amount,
    };
}

function replaceInEffectList(effects, removedEntry, replacement, amount)
{
    if (!Array.isArray(effects))
    {
        return { list: effects, replaced: false };
    }
    let replaced = false;
    const next = effects.map((eff) =>
    {
        const matchOp = removedEntry.kind === CFG.kinds.op && eff?.op === removedEntry.id;
        const matchStatus = removedEntry.kind === CFG.kinds.status
            && STATUS_OPS.has(eff?.op)
            && eff?.status === removedEntry.id;
        const matchAttr = removedEntry.kind === CFG.kinds.attribute
            && eff?.op === CFG.ops.changeAttribute
            && eff?.attribute === removedEntry.id;
        if (matchOp || matchStatus || matchAttr)
        {
            replaced = true;
            return buildReplacementEffect(replacement, eff, amount);
        }
        return eff;
    });
    return { list: replaced ? next : effects, replaced };
}

/** Replaces a removed/listed feature in a card (pre-strip or post-strip) with a chosen active one. */
export function ApplyFeatureReplacement(
    card,
    removedEntry,
    replacement,
    { matchPowerScore = true } = {},
)
{
    if (!card || !removedEntry || !replacement)
    {
        return { card, changed: false };
    }
    const amount = matchPowerScore
        ? (replacement.scaledAmount ?? replacement.rawAmount ?? CFG.weights.defaultAmount)
        : (replacement.rawAmount ?? CFG.weights.defaultAmount);
    let copy = card;
    let changed = false;
    const main = replaceInEffectList(card.effects, removedEntry, replacement, amount);
    if (main.replaced)
    {
        copy = { ...copy, effects: main.list };
        changed = true;
    }
    if (isPlainObject(card.upgrade) && Array.isArray(card.upgrade.effects))
    {
        const up = replaceInEffectList(card.upgrade.effects, removedEntry, replacement, amount);
        if (up.replaced)
        {
            copy = { ...copy, upgrade: { ...copy.upgrade, effects: up.list } };
            changed = true;
        }
    }
    // If the removed feature was already stripped earlier, append the replacement into effects.
    if (!changed && Array.isArray(card.effects))
    {
        const inserted = buildReplacementEffect(replacement, removedEntry.original, amount);
        copy = { ...copy, effects: [...card.effects, inserted] };
        changed = true;
    }
    return { card: copy, changed };
}

/** Fast runtime card sanitizer: strips unlisted features on load/play without mutating source. */
export function SanitizeCardForRuntime(card, manifest)
{
    if (!card || !manifest?.hasRestrictions)
    {
        return card;
    }
    const res = ReconcileCard(card, manifest);
    return res.changed ? res.card : card;
}
