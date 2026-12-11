// Pure shared feature & rule reconciler used by both the game engine and Score Studio.
// Audits cards & equipment against active features, ops, stats, statuses, keywords, and stances;
// strips unlisted features, flags non-operational entries, and ranks category/tag replacements.
import { featureReconciler as CFG } from '../content/generated/featureReconciler.js';
import { ruleVocab } from '../content/generated/ruleVocab.js';
import { featureCatalog as DEFAULT_CATALOG } from '../content/generated/featureCatalog.js';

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

function resolveFeatureActive(id, features, switches, includeSwitches, memo, visiting)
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
    const hasSwitch = Boolean(row.parts?.profileSwitch);
    const switchVal = switches.has(id) ? switches.get(id) : undefined;
    let on = hasSwitch && !includeSwitches
        ? true
        : (switchVal !== undefined ? Boolean(switchVal) : row.enabled !== false);
    if (on && Array.isArray(row.requires))
    {
        on = row.requires.every((reqId) =>
            resolveFeatureActive(reqId, features, switches, includeSwitches, memo, visiting));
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

function collectFeatureMaps(catalog, systemModules, includeSwitches)
{
    const features = catalog?.features || {};
    const switches = buildFeatureSwitchMap(systemModules);
    const memo = new Map();
    const activeFeatures = new Map();
    const inactiveFeatures = new Map();
    for (const [id, row] of Object.entries(features))
    {
        const active = resolveFeatureActive(id, features, switches, includeSwitches, memo, new Set());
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

function collectActionMaps(actions, inactiveFeatures)
{
    const activeOps = new Map();
    const inactiveOps = new Map();
    const list = Array.isArray(actions) ? actions : [];
    for (const entry of list)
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

function normalizeRowList(rows)
{
    if (Array.isArray(rows))
    {
        return rows;
    }
    if (isPlainObject(rows))
    {
        return Object.entries(rows).map(([id, row]) =>
            (isPlainObject(row) ? { id, ...row } : { id }));
    }
    return null;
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
    const list = normalizeRowList(statuses);
    for (const row of list || [])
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
        (active ? activeStatuses : inactiveStatuses).set(row.id, meta);
    }
    return { activeStatuses, inactiveStatuses, hasExplicitStatuses: Boolean(list) };
}

function collectKeywordMaps(keywords)
{
    const activeKeywords = new Map();
    const inactiveKeywords = new Map();
    const list = normalizeRowList(keywords);
    for (const row of list || [])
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
    return { activeKeywords, inactiveKeywords, hasExplicitKeywords: Boolean(list) };
}

function collectExplicitIdSet(rows, extraIds = [])
{
    if (rows == null)
    {
        return null;
    }
    const list = Array.isArray(rows)
        ? rows
        : (isPlainObject(rows) ? Object.keys(rows) : []);
    const ids = list
        .map((row) => (typeof row === typeof CFG.prefixes.stat ? row : row?.id))
        .filter(Boolean);
    return new Set([...extraIds, ...ids]);
}

/** Builds a unified active-feature manifest from external JSON catalogs & profile switches. */
export function BuildActiveFeatureManifest(rawSources = {})
{
    const sources = isPlainObject(rawSources) ? rawSources : {};
    const catalog = sources.featureCatalog ?? DEFAULT_CATALOG;
    const hasExplicitActions = sources.actions != null;
    const actions = hasExplicitActions ? sources.actions : ruleVocab.actions;
    const includeSwitches = sources.includeProfileSwitches !== false;
    const { activeFeatures, inactiveFeatures } = collectFeatureMaps(
        catalog,
        sources.systemModules,
        includeSwitches,
    );
    const { activeOps, inactiveOps } = collectActionMaps(actions, inactiveFeatures);
    const statusMaps = collectStatusMaps(sources.statuses, activeFeatures, inactiveFeatures);
    const keywordMaps = collectKeywordMaps(sources.keywords);
    const activeAttributes = collectExplicitIdSet(sources.attributes);
    const activeStances = collectExplicitIdSet(sources.stances, CFG.builtinStances);
    const hasRestrictions = hasExplicitActions
        || inactiveOps.size > ZERO
        || statusMaps.inactiveStatuses.size > ZERO
        || statusMaps.hasExplicitStatuses
        || keywordMaps.inactiveKeywords.size > ZERO
        || keywordMaps.hasExplicitKeywords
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
    return manifest.activeOps.size > ZERO ? manifest.activeOps.has(op) : true;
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
    return manifest.hasExplicitStatuses ? manifest.activeStatuses.has(statusId) : true;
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
    return manifest.hasExplicitKeywords ? manifest.activeKeywords.has(keywordId) : true;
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
    if (Array.isArray(pred[CFG.fields.statuses]))
    {
        for (const st of pred[CFG.fields.statuses])
        {
            if (st && !isStatusActive(st, manifest))
            {
                report.fatalReasons.push(fillReason(CFG.reasons.unlistedStatus, st));
            }
        }
    }
    if (pred.stance && manifest.activeStances && !manifest.activeStances.has(pred.stance))
    {
        report.fatalReasons.push(fillReason(CFG.reasons.missingStance, pred.stance));
    }
    if (Array.isArray(pred[CFG.fields.preds]))
    {
        for (const child of pred[CFG.fields.preds])
        {
            checkPredicateRule(child, manifest, report);
        }
    }
    if (isPlainObject(pred[CFG.fields.pred]))
    {
        checkPredicateRule(pred[CFG.fields.pred], manifest, report);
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

function checkRemovedEffect(eff, manifest, path, report)
{
    if (eff?.op && !isOpActive(eff.op, manifest))
    {
        const meta = manifest.inactiveOps.get(eff.op);
        const reason = meta?.requiresFeature
            ? CFG.reasons.offFeatureOp
            : CFG.reasons.unlistedOp;
        report.removed.push(buildRemovedRecord(CFG.kinds.op, eff.op, meta, eff, path));
        report.reasons.push(fillReason(reason, eff.op));
        return true;
    }
    if (eff && STATUS_OPS.has(eff.op) && eff.status && !isStatusActive(eff.status, manifest))
    {
        const meta = manifest.inactiveStatuses.get(eff.status);
        const reason = meta?.statusId
            ? CFG.reasons.offFeatureStatus
            : CFG.reasons.unlistedStatus;
        report.removed.push(buildRemovedRecord(CFG.kinds.status, eff.status, meta, eff, path));
        report.reasons.push(fillReason(reason, eff.status));
        return true;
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
        return true;
    }
    if (eff?.op === CFG.ops.enterStance && eff.stance
        && manifest.activeStances && !manifest.activeStances.has(eff.stance))
    {
        report.removed.push(buildRemovedRecord(
            CFG.kinds.stance,
            eff.stance,
            { category: CFG.categories.fallback, tags: [] },
            eff,
            path,
        ));
        report.fatalReasons.push(fillReason(CFG.reasons.missingStance, eff.stance));
        return true;
    }
    return false;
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
        if (checkRemovedEffect(eff, manifest, path, report))
        {
            changed = true;
            continue;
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

function reconcileKeywords(keywords, manifest, path, report)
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
            report.removed.push(buildRemovedRecord(CFG.kinds.keyword, kw, meta, null, path));
            report.reasons.push(fillReason(CFG.reasons.unlistedKeyword, kw));
            changed = true;
            continue;
        }
        kept.push(kw);
    }
    return { list: changed ? kept : keywords, changed };
}

function scanTextForInactiveTokens(value, manifest, report)
{
    if (typeof value === typeof CFG.prefixes.stat)
    {
        for (const match of value.matchAll(TOKEN_RE))
        {
            const key = match[ONE];
            if (manifest.inactiveFeatures.has(key) || manifest.inactiveStatuses.has(key))
            {
                report.reasons.push(fillReason(CFG.reasons.staleText, key));
            }
        }
        return;
    }
    if (Array.isArray(value))
    {
        value.forEach((item) => scanTextForInactiveTokens(item, manifest, report));
    }
    else if (isPlainObject(value))
    {
        Object.values(value).forEach((item) => scanTextForInactiveTokens(item, manifest, report));
    }
}

function checkTextReferences(card, manifest, report)
{
    if (manifest.inactiveFeatures.size === ZERO && manifest.inactiveStatuses.size === ZERO)
    {
        return;
    }
    scanTextForInactiveTokens(card?.textTemplate || card?.text, manifest, report);
    scanTextForInactiveTokens(card?.faceTemplate, manifest, report);
    scanTextForInactiveTokens(card?.upgrade?.textTemplate, manifest, report);
    scanTextForInactiveTokens(card?.upgrade?.faceTemplate, manifest, report);
}

function reconcileCardUpgrade(upgrade, manifest, report)
{
    if (!isPlainObject(upgrade))
    {
        return { upgrade, changed: false, emptyAfterStrip: false };
    }
    let copy = upgrade;
    let changed = false;
    const hadUp = Array.isArray(upgrade.effects) && upgrade.effects.length > ZERO;
    const up = reconcileEffectList(upgrade.effects, manifest, CFG.paths.upgradeEffects, report);
    if (up.changed)
    {
        copy = { ...copy, effects: up.list };
        changed = true;
    }
    const kw = reconcileKeywords(upgrade.keywords, manifest, CFG.paths.upgradeKeywords, report);
    if (kw.changed)
    {
        copy = { ...copy, keywords: kw.list };
        changed = true;
    }
    const emptyAfterStrip = hadUp && Array.isArray(copy.effects) && copy.effects.length === ZERO;
    return { upgrade: copy, changed, emptyAfterStrip };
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
    const up = reconcileCardUpgrade(card.upgrade, manifest, report);
    if (up.changed)
    {
        copy = { ...copy, upgrade: up.upgrade };
        changed = true;
    }
    const kw = reconcileKeywords(card.keywords, manifest, CFG.paths.keywords, report);
    if (kw.changed)
    {
        copy = { ...copy, keywords: kw.list };
        changed = true;
    }
    const tr = reconcileTriggerArray(card.triggers, manifest, CFG.paths.triggers, report);
    if (tr.changed)
    {
        copy = { ...copy, triggers: tr.list };
        changed = true;
    }
    checkPredicateRule(card.playIf, manifest, report);
    checkTextReferences(copy, manifest, report);
    const quarantined = card.disabled === true;
    if (quarantined)
    {
        report.fatalReasons.push(CFG.reasons.quarantined);
    }
    const emptyBase = hadEffects && Array.isArray(copy.effects) && copy.effects.length === ZERO;
    if (emptyBase || up.emptyAfterStrip)
    {
        report.fatalReasons.push(CFG.reasons.emptyEffects);
    }
    const reasons = [...new Set([...report.fatalReasons, ...report.reasons])];
    const nonOp = quarantined || emptyBase || up.emptyAfterStrip || report.fatalReasons.length > ZERO;
    const status = nonOp
        ? CFG.status.nonOperational
        : (changed || reasons.length > ZERO ? CFG.status.modified : CFG.status.operational);
    return { card: copy, status, changed, quarantined, removed: report.removed, reasons };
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

function qualifyPath(prefix, name)
{
    return prefix ? prefix + CFG.pathDot + name : name;
}

function reconcileEquipmentBody(rec, manifest, prefix, report)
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
    const mods = reconcileModifierList(
        rec.modifiers,
        manifest,
        qualifyPath(prefix, CFG.paths.modifiers),
        report,
    );
    if (mods.changed)
    {
        copy = { ...copy, modifiers: mods.list };
        changed = true;
    }
    const t1 = reconcileTriggerArray(
        rec.triggers,
        manifest,
        qualifyPath(prefix, CFG.paths.triggers),
        report,
    );
    if (t1.changed)
    {
        copy = { ...copy, triggers: t1.list };
        changed = true;
    }
    const t2 = reconcileTriggerArray(
        rec.eventTriggers,
        manifest,
        qualifyPath(prefix, CFG.paths.eventTriggers),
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
    const top = reconcileEquipmentBody(item, manifest, null, report);
    const raw = isPlainObject(top.record?.raw)
        ? reconcileEquipmentBody(top.record.raw, manifest, CFG.paths.raw, report)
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
    const nonOp = quarantined
        || top.emptyAfterStrip
        || raw.emptyAfterStrip
        || report.fatalReasons.length > ZERO;
    const status = nonOp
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

function auditEntityList(list, reconcileFn, idOf, nameOf, sanitizedOf, manifest, byFeature)
{
    const entries = [];
    let changed = ZERO;
    let nonOperational = ZERO;
    let quarantined = ZERO;
    const safeList = Array.isArray(list) ? list : [];
    safeList.forEach((entity, index) =>
    {
        const res = reconcileFn(entity, manifest);
        if (res.status === CFG.status.operational)
        {
            return;
        }
        if (res.changed)
        {
            changed += ONE;
        }
        if (res.status === CFG.status.nonOperational)
        {
            nonOperational += ONE;
        }
        if (res.quarantined)
        {
            quarantined += ONE;
        }
        const id = idOf(entity);
        recordByFeature(byFeature, res.removed, id);
        entries.push({
            index,
            id,
            name: nameOf(entity, id),
            status: res.status,
            changed: res.changed,
            quarantined: res.quarantined,
            removed: res.removed,
            reasons: res.reasons,
            sanitized: sanitizedOf(res),
        });
    });
    return { entries, changed, nonOperational, quarantined };
}

/** Audits all cards and equipment against the active feature manifest with aggregate breakdown. */
export function ReconcileContentBatch(cards, items, manifest)
{
    const byFeature = {};
    const cardAudit = auditEntityList(
        cards,
        ReconcileCard,
        (c) => c.id,
        (c, id) => c.name || id,
        (res) => res.card,
        manifest,
        byFeature,
    );
    const itemAudit = auditEntityList(
        items,
        ReconcileEquipment,
        (it) => it.id || it.key,
        (it, id) => it.name || it.raw?.name || id,
        (res) => res.item,
        manifest,
        byFeature,
    );
    return {
        totalChanged: cardAudit.changed + itemAudit.changed,
        changedCards: cardAudit.changed,
        changedItems: itemAudit.changed,
        totalNonOperational: cardAudit.nonOperational + itemAudit.nonOperational,
        nonOperationalCards: cardAudit.nonOperational,
        nonOperationalItems: itemAudit.nonOperational,
        quarantinedCards: cardAudit.quarantined,
        quarantinedItems: itemAudit.quarantined,
        cardEntries: cardAudit.entries,
        itemEntries: itemAudit.entries,
        byFeature: Object.values(byFeature).sort((a, b) => b.count - a.count),
    };
}

function rawScoringEntry(kind, id, scoring)
{
    if (!isPlainObject(scoring))
    {
        return null;
    }
    const table = kind === CFG.kinds.status ? scoring.statuses : scoring.effects;
    return table?.[id] ?? null;
}

function lookupScoringWeight(kind, id, scoring)
{
    const raw = rawScoringEntry(kind, id, scoring);
    if (typeof raw === typeof ZERO)
    {
        return raw;
    }
    if (isPlainObject(raw) && Number.isFinite(raw[CFG.fields.weight]))
    {
        const per = Number(raw[CFG.fields.per]);
        return Number.isFinite(per) && per > ZERO
            ? raw[CFG.fields.weight] / per
            : raw[CFG.fields.weight];
    }
    return CFG.weights.defaultWeight;
}

function isConstructibleOp(op)
{
    if (op.scope === CFG.ops.runScope)
    {
        return false;
    }
    const required = op.spec?.required;
    if (!Array.isArray(required) || required.length === ZERO)
    {
        return true;
    }
    return required.every((field) => field === CFG.fields.amount);
}

function candidatePoolFor(removedEntry, manifest)
{
    if (removedEntry.kind === CFG.kinds.status && manifest.activeStatuses.size > ZERO)
    {
        return [...manifest.activeStatuses.values()].map((s) => ({ ...s, kind: CFG.kinds.status }));
    }
    if (removedEntry.kind === CFG.kinds.keyword && manifest.activeKeywords.size > ZERO)
    {
        return [...manifest.activeKeywords.values()].map((k) => ({ ...k, kind: CFG.kinds.keyword }));
    }
    return [...manifest.activeOps.values()]
        .filter(isConstructibleOp)
        .map((op) => ({ ...op, kind: CFG.kinds.op }));
}

/** Ranks active replacement features by same category, then overlapping tags, with power scaling. */
export function SuggestFeatureReplacements(removedEntry, manifest, scoring = null)
{
    if (!removedEntry || !manifest)
    {
        return [];
    }
    const pool = candidatePoolFor(removedEntry, manifest);
    const oldTags = new Set(Array.isArray(removedEntry.tags) ? removedEntry.tags : []);
    const oldRawWeight = lookupScoringWeight(removedEntry.kind, removedEntry.id, scoring);
    const oldWeight = oldRawWeight > ZERO ? oldRawWeight : CFG.weights.defaultWeight;
    const rawAmount = Math.max(
        CFG.weights.minAmount,
        Number(removedEntry.amount) || CFG.weights.defaultAmount,
    );
    return pool
        .filter((cand) => cand.id !== removedEntry.id)
        .filter((cand) => lookupScoringWeight(cand.kind, cand.id, scoring) > ZERO)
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

function scaledEffectAmount(original, replacement, matchPowerScore)
{
    const effRaw = original ? effectAmount(original) : replacement.rawAmount;
    const base = Math.max(CFG.weights.minAmount, Number(effRaw) || CFG.weights.defaultAmount);
    if (!matchPowerScore)
    {
        return base;
    }
    const oldW = replacement.oldWeight > ZERO ? replacement.oldWeight : CFG.weights.defaultWeight;
    const newW = replacement.newWeight > ZERO ? replacement.newWeight : CFG.weights.defaultWeight;
    return Math.max(CFG.weights.minAmount, Math.round((base * oldW) / newW));
}

function buildReplacementEffect(replacement, original, matchPowerScore)
{
    const amount = scaledEffectAmount(original, replacement, matchPowerScore);
    const target = original?.[CFG.fields.target]
        || (SELF_CATEGORIES.has(replacement.category)
            ? CFG.fields.selfTarget
            : CFG.fields.defaultTarget);
    const preserved = {};
    if (original?.if)
    {
        preserved.if = original.if;
    }
    if (original?.repeat !== undefined)
    {
        preserved.repeat = original.repeat;
    }
    if (original?.mode !== undefined)
    {
        preserved.mode = original.mode;
    }
    if (replacement.kind === CFG.kinds.status)
    {
        return {
            op: CFG.ops.applyStatus,
            target,
            status: replacement.id,
            [CFG.fields.stacks]: amount,
            ...preserved,
        };
    }
    return {
        op: replacement.id,
        target,
        [CFG.fields.amount]: amount,
        ...preserved,
    };
}

function matchesRemovedEffect(eff, removedEntry)
{
    if (!eff)
    {
        return false;
    }
    if (removedEntry.kind === CFG.kinds.op && eff.op === removedEntry.id)
    {
        return true;
    }
    if (removedEntry.kind === CFG.kinds.status
        && STATUS_OPS.has(eff.op)
        && eff.status === removedEntry.id)
    {
        return true;
    }
    if (removedEntry.kind === CFG.kinds.stance
        && eff.op === CFG.ops.enterStance
        && eff.stance === removedEntry.id)
    {
        return true;
    }
    return removedEntry.kind === CFG.kinds.attribute
        && eff.op === CFG.ops.changeAttribute
        && eff.attribute === removedEntry.id;
}

function replaceInEffectList(effects, removedEntry, replacement, matchPowerScore)
{
    if (!Array.isArray(effects))
    {
        return { list: effects, replaced: false };
    }
    let replaced = false;
    const next = effects.map((eff) =>
    {
        if (matchesRemovedEffect(eff, removedEntry))
        {
            replaced = true;
            return buildReplacementEffect(replacement, eff, matchPowerScore);
        }
        let copy = eff;
        for (const branchKey of CFG.ops.branchKeys)
        {
            if (Array.isArray(copy?.[branchKey]))
            {
                const sub = replaceInEffectList(
                    copy[branchKey],
                    removedEntry,
                    replacement,
                    matchPowerScore,
                );
                if (sub.replaced)
                {
                    copy = { ...copy, [branchKey]: sub.list };
                    replaced = true;
                }
            }
        }
        return copy;
    });
    return { list: replaced ? next : effects, replaced };
}

function replaceInTriggerList(triggers, removedEntry, replacement, matchPowerScore)
{
    if (!Array.isArray(triggers))
    {
        return { list: triggers, replaced: false };
    }
    let replaced = false;
    const next = triggers.map((trig) =>
    {
        const sub = replaceInEffectList(trig?.do, removedEntry, replacement, matchPowerScore);
        if (!sub.replaced)
        {
            return trig;
        }
        replaced = true;
        return { ...trig, do: sub.list };
    });
    return { list: replaced ? next : triggers, replaced };
}

function replaceKeywordInCard(card, removedEntry, replacement)
{
    let copy = card;
    let changed = false;
    const swap = (list) =>
    {
        if (!Array.isArray(list))
        {
            return { list, replaced: false };
        }
        let hit = false;
        const next = list.map((kw) =>
        {
            if (kw === removedEntry.id)
            {
                hit = true;
                return replacement.id;
            }
            return kw;
        });
        return { list: hit ? [...new Set(next)] : list, replaced: hit };
    };
    const base = swap(card.keywords);
    if (base.replaced)
    {
        copy = { ...copy, keywords: base.list };
        changed = true;
    }
    const up = swap(card.upgrade?.keywords);
    if (up.replaced)
    {
        copy = { ...copy, upgrade: { ...copy.upgrade, keywords: up.list } };
        changed = true;
    }
    if (!changed && Array.isArray(card.keywords))
    {
        copy = { ...copy, keywords: [...new Set([...card.keywords, replacement.id])] };
        changed = true;
    }
    return { card: copy, changed };
}

/** Replaces a removed/listed feature in a card or equipment (pre-strip or post-strip). */
export function ApplyFeatureReplacement(entity, removedEntry, replacement, rawOptions = {})
{
    const options = isPlainObject(rawOptions) ? rawOptions : {};
    const matchPowerScore = options.matchPowerScore !== false;
    if (!entity || !removedEntry || !replacement)
    {
        return { card: entity, item: entity, changed: false };
    }
    if (removedEntry.kind === CFG.kinds.keyword && replacement.kind === CFG.kinds.keyword)
    {
        const res = replaceKeywordInCard(entity, removedEntry, replacement);
        return { ...res, item: res.card };
    }
    let copy = entity;
    let changed = false;
    const main = replaceInEffectList(entity.effects, removedEntry, replacement, matchPowerScore);
    if (main.replaced)
    {
        copy = { ...copy, effects: main.list };
        changed = true;
    }
    if (isPlainObject(entity.upgrade) && Array.isArray(entity.upgrade.effects))
    {
        const up = replaceInEffectList(
            entity.upgrade.effects,
            removedEntry,
            replacement,
            matchPowerScore,
        );
        if (up.replaced)
        {
            copy = { ...copy, upgrade: { ...copy.upgrade, effects: up.list } };
            changed = true;
        }
    }
    const t1 = replaceInTriggerList(entity.triggers, removedEntry, replacement, matchPowerScore);
    if (t1.replaced)
    {
        copy = { ...copy, triggers: t1.list };
        changed = true;
    }
    const t2 = replaceInTriggerList(
        entity.eventTriggers,
        removedEntry,
        replacement,
        matchPowerScore,
    );
    if (t2.replaced)
    {
        copy = { ...copy, eventTriggers: t2.list };
        changed = true;
    }
    if (isPlainObject(entity.raw))
    {
        const sub = ApplyFeatureReplacement(entity.raw, removedEntry, replacement, options);
        if (sub.changed)
        {
            copy = { ...copy, raw: sub.item };
            changed = true;
        }
    }
    // Post-strip fallback: insert into the matching path (upgrade.effects vs effects).
    if (!changed)
    {
        const inserted = buildReplacementEffect(replacement, removedEntry.original, matchPowerScore);
        if (removedEntry.path === CFG.paths.upgradeEffects && Array.isArray(entity.upgrade?.effects))
        {
            copy = {
                ...copy,
                upgrade: { ...copy.upgrade, effects: [...copy.upgrade.effects, inserted] },
            };
            changed = true;
        }
        else if (Array.isArray(entity.effects))
        {
            copy = { ...copy, effects: [...copy.effects, inserted] };
            changed = true;
        }
    }
    return { card: copy, item: copy, changed };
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
