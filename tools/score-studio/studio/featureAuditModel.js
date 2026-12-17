// Pure Score Studio adapter over src/model/featureReconciler.js for audit, auto-strip,
// quarantine/delete of non-operational cards & items, and category/tag-ranked replacement.
import {
    ApplyFeatureReplacement,
    BuildActiveFeatureManifest,
    RECONCILE_STATUS,
    ReconcileContentBatch,
    SuggestFeatureReplacements,
} from './studioCore.js';
import config from './featureAudit.json' with { type: 'json' };

const ZERO = config.zero;
const ONE = config.one;

function parseJsonSafe(raw)
{
    if (typeof raw !== config.types.string)
    {
        return null;
    }
    try
    {
        return JSON.parse(raw);
    }
    catch
    {
        return null;
    }
}

function mergeFeatureOverrides(baseCatalog, gameContent)
{
    const prefix = config.contentPaths.featuresPrefix;
    const overrides = Object.entries(gameContent || {})
        .filter(([path]) => path.startsWith(prefix))
        .map(([, raw]) => parseJsonSafe(raw))
        .filter((doc) => doc && typeof doc === config.types.object);
    if (!overrides.length)
    {
        return baseCatalog;
    }
    const merged = { ...(baseCatalog || {}) };
    for (const doc of overrides)
    {
        const id = doc.id || doc.key;
        if (id)
        {
            merged[id] = doc;
        }
    }
    return merged;
}

function extractSystemModules(gameContent)
{
    const suffix = config.contentPaths.gameJsonSuffix;
    for (const [path, raw] of Object.entries(gameContent || {}))
    {
        if (!path.endsWith(suffix))
        {
            continue;
        }
        const doc = parseJsonSafe(raw);
        if (doc?.systemModules || doc?.modules)
        {
            return doc.systemModules || doc.modules;
        }
    }
    return undefined;
}

/** Builds the live active-feature manifest from Studio's loaded content & live Game Rules edits. */
export function BuildStudioFeatureManifest(sources = {})
{
    const live = sources.gameContent || {};
    const paths = config.contentPaths;
    const overrideOr = (path, fallback) => parseJsonSafe(live[path]) ?? fallback;
    return BuildActiveFeatureManifest({
        featureCatalog: mergeFeatureOverrides(sources.featureCatalog, live),
        actions: sources.actions,
        attributes: overrideOr(paths.attributes, sources.attributes),
        statuses: overrideOr(paths.statuses, sources.statuses),
        keywords: overrideOr(paths.keywords, sources.keywords),
        stances: overrideOr(paths.stances, sources.stances),
        systemModules: sources.systemModules ?? extractSystemModules(live),
        includeProfileSwitches: true,
    });
}

function attachItemKeys(audit, items)
{
    const list = items || [];
    const itemEntries = (audit.itemEntries || []).map((entry) =>
    {
        const item = list[entry.index];
        return {
            ...entry,
            key: item?.key || entry.id,
            disabled: Boolean(item?.disabled || item?.raw?.disabled),
        };
    });
    const cardEntries = (audit.cardEntries || []).map((entry) => ({
        ...entry,
        disabled: Boolean(entry.sanitized?.disabled),
    }));
    const activeNonOpCards = cardEntries.filter(
        (e) => e.status === RECONCILE_STATUS.nonOperational && !e.disabled,
    );
    const activeNonOpItems = itemEntries.filter(
        (e) => e.status === RECONCILE_STATUS.nonOperational && !e.disabled,
    );
    const strippableCards = cardEntries.filter(
        (e) => e.changed && e.status !== RECONCILE_STATUS.nonOperational,
    );
    const strippableItems = itemEntries.filter(
        (e) => e.changed && e.status !== RECONCILE_STATUS.nonOperational,
    );
    return {
        ...audit,
        cardEntries,
        itemEntries,
        activeNonOperational: activeNonOpCards.length + activeNonOpItems.length,
        strippableCount: strippableCards.length + strippableItems.length,
    };
}

/** Runs the full retroactive/live audit across Studio cards and equipment. */
export function RunStudioFeatureAudit(cards, items, manifest)
{
    const raw = ReconcileContentBatch(cards, items, manifest);
    return attachItemKeys(raw, items);
}

/** Returns operational cards that already have `_strippedFeatures` receipts ready for Replace. */
export function PostStripReplaceableCards(cards)
{
    return (cards || [])
        .map((card, index) => ({ card, index }))
        .filter(({ card }) => Array.isArray(card?._strippedFeatures)
            && card._strippedFeatures.length > ZERO
            && !card.disabled);
}

/** Applies previewed auto-strip to operational cards/items (never wipes non-operational cards). */
export function ApplyStudioAutoStrip(cards, items, audit)
{
    const nextCards = [...(cards || [])];
    const nextItems = [...(items || [])];
    let changedCards = ZERO;
    let changedItems = ZERO;
    for (const entry of audit?.cardEntries || [])
    {
        if (!entry.changed || !entry.sanitized
            || entry.status === RECONCILE_STATUS.nonOperational)
        {
            continue;
        }
        const prevStripped = Array.isArray(nextCards[entry.index]?._strippedFeatures)
            ? nextCards[entry.index]._strippedFeatures
            : [];
        nextCards[entry.index] = {
            ...entry.sanitized,
            _edited: true,
            _strippedFeatures: [...prevStripped, ...entry.removed],
        };
        changedCards += ONE;
    }
    for (const entry of audit?.itemEntries || [])
    {
        if (!entry.changed || !entry.sanitized
            || entry.status === RECONCILE_STATUS.nonOperational)
        {
            continue;
        }
        const prevStripped = Array.isArray(nextItems[entry.index]?._strippedFeatures)
            ? nextItems[entry.index]._strippedFeatures
            : [];
        nextItems[entry.index] = {
            ...entry.sanitized,
            _edited: true,
            _strippedFeatures: [...prevStripped, ...entry.removed],
        };
        changedItems += ONE;
    }
    return { cards: nextCards, items: nextItems, changedCards, changedItems };
}

function matchesItemTarget(item, targetSet)
{
    return targetSet.has(item.key) || (item.id && targetSet.has(item.id));
}

function quarantineItems(items, targetSet)
{
    let count = ZERO;
    const nextItems = (items || []).map((item) =>
    {
        if (!matchesItemTarget(item, targetSet) || item.disabled || item.raw?.disabled)
        {
            return item;
        }
        count += ONE;
        return item.raw
            ? { ...item, disabled: true, _edited: true, raw: { ...item.raw, disabled: true } }
            : { ...item, disabled: true, _edited: true };
    });
    return { items: nextItems, count };
}

function quarantineCards(cards, targetSet)
{
    let count = ZERO;
    const nextCards = (cards || []).map((card) =>
    {
        if (!targetSet.has(card.id) || card.disabled)
        {
            return card;
        }
        count += ONE;
        return { ...card, disabled: true, _edited: true };
    });
    return { cards: nextCards, count };
}

/** Quarantines (sets disabled = true) non-operational cards/items, skipping already-disabled. */
export function ApplyStudioQuarantine(cards, items, ids, kind)
{
    const targetSet = new Set(ids || []);
    if (kind === config.entityKinds.item)
    {
        const res = quarantineItems(items, targetSet);
        return { cards, items: res.items, count: res.count };
    }
    const res = quarantineCards(cards, targetSet);
    return { cards: res.cards, items, count: res.count };
}

/** Permanently deletes selected non-operational cards or items from Studio state. */
export function ApplyStudioDelete(cards, items, ids, kind)
{
    const targetSet = new Set(ids || []);
    if (kind === config.entityKinds.item)
    {
        const nextItems = (items || []).filter((item) => !matchesItemTarget(item, targetSet));
        return { cards, items: nextItems, count: (items || []).length - nextItems.length };
    }
    const nextCards = (cards || []).filter((card) => !targetSet.has(card.id));
    return { cards: nextCards, items, count: (cards || []).length - nextCards.length };
}

/** Suggests ranked active replacement features for a removed feature using scoring weights. */
export function StudioReplacementChoices(removedEntry, manifest, scoring)
{
    return SuggestFeatureReplacements(removedEntry, manifest, scoring);
}

function stripReceiptMatch(receipt, removedEntry)
{
    return receipt.kind === removedEntry.kind && receipt.id === removedEntry.id;
}

/** Replaces a removed/listed feature across selected cards (pre-strip or post-strip). */
export function ApplyStudioFeatureReplace(
    cards,
    removedEntry,
    replacement,
    { cardIds = null, matchPowerScore = config.defaultMatchPowerScore } = {},
)
{
    const idFilter = cardIds ? new Set(cardIds) : null;
    let count = ZERO;
    const nextCards = (cards || []).map((card) =>
    {
        if (idFilter && !idFilter.has(card.id))
        {
            return card;
        }
        const res = ApplyFeatureReplacement(card, removedEntry, replacement, { matchPowerScore });
        if (!res.changed)
        {
            return card;
        }
        count += ONE;
        const remaining = Array.isArray(card._strippedFeatures)
            ? card._strippedFeatures.filter((item) => !stripReceiptMatch(item, removedEntry))
            : undefined;
        return {
            ...res.card,
            _edited: true,
            ...(remaining?.length ? { _strippedFeatures: remaining } : {}),
        };
    });
    return { cards: nextCards, count };
}

/** Filters an audit result down to non-operational entries only. */
export function NonOperationalEntries(audit)
{
    const isNonOp = (entry) => entry.status === RECONCILE_STATUS.nonOperational;
    return {
        cards: (audit?.cardEntries || []).filter(isNonOp),
        items: (audit?.itemEntries || []).filter(isNonOp),
    };
}
