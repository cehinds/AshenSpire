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

/** Builds the live active-feature manifest from Studio's loaded content & profile switches. */
export function BuildStudioFeatureManifest(sources = {})
{
    return BuildActiveFeatureManifest({
        featureCatalog: sources.featureCatalog,
        actions: sources.actions,
        attributes: sources.attributes,
        statuses: sources.statuses,
        keywords: sources.keywords,
        stances: sources.stances,
        systemModules: sources.systemModules,
        includeProfileSwitches: true,
    });
}

/** Runs the full retroactive/live audit across Studio cards and equipment. */
export function RunStudioFeatureAudit(cards, items, manifest)
{
    return ReconcileContentBatch(cards, items, manifest);
}

/** Applies previewed auto-strip to cards and items, recording _strippedFeatures receipts. */
export function ApplyStudioAutoStrip(cards, items, audit)
{
    const nextCards = [...(cards || [])];
    const nextItems = [...(items || [])];
    let changedCards = ZERO;
    let changedItems = ZERO;
    for (const entry of audit?.cardEntries || [])
    {
        if (!entry.changed || !entry.sanitized)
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
        if (!entry.changed || !entry.sanitized)
        {
            continue;
        }
        nextItems[entry.index] = {
            ...entry.sanitized,
            _edited: true,
        };
        changedItems += ONE;
    }
    return { cards: nextCards, items: nextItems, changedCards, changedItems };
}

/** Quarantines (sets disabled = true) non-operational cards or items without deleting art/history. */
export function ApplyStudioQuarantine(cards, items, ids, kind)
{
    const targetSet = new Set(ids || []);
    let count = ZERO;
    if (kind === config.entityKinds.item)
    {
        const nextItems = (items || []).map((item) =>
        {
            const itemId = item.id || item.key;
            if (!targetSet.has(itemId))
            {
                return item;
            }
            count += ONE;
            return item.raw
                ? { ...item, disabled: true, _edited: true, raw: { ...item.raw, disabled: true } }
                : { ...item, disabled: true, _edited: true };
        });
        return { cards, items: nextItems, count };
    }
    const nextCards = (cards || []).map((card) =>
    {
        if (!targetSet.has(card.id))
        {
            return card;
        }
        count += ONE;
        return { ...card, disabled: true, _edited: true };
    });
    return { cards: nextCards, items, count };
}

/** Permanently deletes selected non-operational cards or items from Studio state. */
export function ApplyStudioDelete(cards, items, ids, kind)
{
    const targetSet = new Set(ids || []);
    if (kind === config.entityKinds.item)
    {
        const nextItems = (items || []).filter((item) => !targetSet.has(item.id || item.key));
        return { cards, items: nextItems, count: (items || []).length - nextItems.length };
    }
    const nextCards = (cards || []).filter((card) => !targetSet.has(card.id));
    return { cards: nextCards, items, count: (cards || []).length - nextCards.length };
}

/** Suggests ranked active replacement features for a removed/listed feature using scoring weights. */
export function StudioReplacementChoices(removedEntry, manifest, scoring)
{
    return SuggestFeatureReplacements(removedEntry, manifest, scoring);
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
        const remainingStripped = Array.isArray(card._strippedFeatures)
            ? card._strippedFeatures.filter((s) => !(s.kind === removedEntry.kind && s.id === removedEntry.id))
            : undefined;
        return {
            ...res.card,
            _edited: true,
            ...(remainingStripped ? { _strippedFeatures: remainingStripped } : {}),
        };
    });
    return { cards: nextCards, count };
}

/** Filters an audit result down to non-operational entries only. */
export function NonOperationalEntries(audit)
{
    return {
        cards: (audit?.cardEntries || []).filter((e) => e.status === RECONCILE_STATUS.nonOperational),
        items: (audit?.itemEntries || []).filter((e) => e.status === RECONCILE_STATUS.nonOperational),
    };
}
