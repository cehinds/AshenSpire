// Pure model & searchable option catalogs for Global Overlay Rules (cards & items)
// in the unified Design Studio. Reuses engine facts so match counts stay 1:1 with renderers.
import designCfg from '../config/designStudio.json' with { type: 'json' };
import { reviewedCardArtCatalog } from '../../../../../src/content/reviewedCardArt.generated.js';
import { ItemArtFacts } from '../../../../../src/ui/itemArtComposition.js';
import { StudioText } from '../../../studioText.js';
import { ITEM_MOTIF_OPTIONS } from '../../../itemStudio.js';
import { state } from '../../studioState.js';
import { Clone, SafeNum, studioRegistries } from '../../studioCore.js';
import { ArtAssetCatalog } from '../../cardArtRows.js';

const {
    defaults,
    externalTextKeys: ExtKeys,
    itemKinds: ALL_ITEM_KINDS,
    matchKinds,
    modes,
    prefixes,
    punctuation,
    scopes,
    targets,
    textKeys: Keys,
} = designCfg;
const ZERO = defaults.zero;
const ONE = defaults.one;

function splitList(value)
{
    return String(value || '')
        .split(punctuation.comma)
        .map((part) => part.trim().toLowerCase())
        .filter(Boolean);
}

function tagFamilyGroup(tagId)
{
    const text = String(tagId || '');
    const colon = text.indexOf(punctuation.colon);
    if (colon <= ZERO)
    {
        return StudioText(Keys.groupOther);
    }
    const family = text.slice(ZERO, colon);
    return StudioText(Keys.groupFamilyPrefix, { family });
}

function cardStatusesOf(def)
{
    return (def?.effects || [])
        .filter((effect) => effect?.op === defaults.applyStatusOp && effect.status)
        .map((effect) => effect.status);
}

/** True when a card matches a card global overlay rule (ignoring enabled flag when checkEnabled is false). */
export function MatchesCardOverlayRule(rule, def, { checkEnabled = false } = {})
{
    if (!rule || !def)
    {
        return false;
    }
    if (checkEnabled && rule.enabled === false)
    {
        return false;
    }
    const kind = rule.matchKind;
    if (kind === matchKinds.default)
    {
        return true;
    }
    const value = String(rule.matchValue || '');
    if (kind === matchKinds.type)
    {
        return def.type === value;
    }
    if (kind === matchKinds.tag)
    {
        return (def.tags || []).includes(value);
    }
    if (kind === matchKinds.status)
    {
        return cardStatusesOf(def).includes(value);
    }
    return false;
}

/** True when an item matches an item global overlay rule (mirroring src/ui/itemArtComposition.js). */
export function MatchesItemOverlayRule(rule, item, { checkEnabled = false, registries = studioRegistries } = {})
{
    if (!rule || !item)
    {
        return false;
    }
    if (checkEnabled && rule.enabled === false)
    {
        return false;
    }
    const facts = ItemArtFacts(item, { kind: item.kind, registries });
    const allowedKinds = Array.isArray(rule.entityKinds) && rule.entityKinds.length
        ? rule.entityKinds
        : ALL_ITEM_KINDS;
    if (!allowedKinds.includes(facts.itemKind))
    {
        return false;
    }
    if (rule.matchKind === matchKinds.default)
    {
        return true;
    }
    const targetsList = splitList(rule.matchValue);
    if (!targetsList.length)
    {
        return false;
    }
    switch (rule.matchKind)
    {
        case matchKinds.element:
            return targetsList.some((token) => facts.elements.has(token));
        case matchKinds.trait:
            return targetsList.some((token) => facts.traits.has(token));
        case matchKinds.tag:
            return targetsList.some((token) => facts.tags.has(token));
        case matchKinds.gearType:
            return Boolean(facts.gearType) && targetsList.includes(String(facts.gearType).toLowerCase());
        case matchKinds.armourGroup:
            return Boolean(facts.armourGroup) && targetsList.includes(String(facts.armourGroup).toLowerCase());
        case matchKinds.rarity:
            return targetsList.includes(facts.rarity);
        case matchKinds.poise:
            return targetsList.some((token) =>
            {
                if (token === defaults.poiseHeavy || token === defaults.poiseTwoPlus)
                {
                    return facts.poiseDamage >= defaults.poiseHeavyThreshold
                        || facts.armourPoiseBonus > ZERO;
                }
                const numeric = Number(token);
                return Number.isFinite(numeric)
                    ? facts.poiseDamage >= numeric || facts.poiseThreshold >= numeric
                    : false;
            });
        default:
            return false;
    }
}

/** Returns all cards or items matching the given global overlay rule. */
export function MatchingEntitiesForOverlay(
    rule,
    isItems,
    { cards = state.cards, items = state.items, registries = studioRegistries } = {},
)
{
    if (isItems)
    {
        return (items || []).filter((item) => MatchesItemOverlayRule(rule, item, { registries }));
    }
    return (cards || []).filter((card) => MatchesCardOverlayRule(rule, card));
}

/** Formats a match count into a human-readable badge string ("12 cards", "1 item", "0 matches"). */
export function FormatMatchCount(count, isItems)
{
    if (!count)
    {
        return StudioText(Keys.matchCountZero);
    }
    if (isItems)
    {
        return count === ONE
            ? StudioText(Keys.itemMatchCountOne)
            : StudioText(Keys.itemMatchCountMany, { count });
    }
    return count === ONE
        ? StudioText(Keys.matchCountOne)
        : StudioText(Keys.matchCountMany, { count });
}

function addCount(map, key)
{
    if (!key)
    {
        return;
    }
    map.set(key, (map.get(key) || ZERO) + ONE);
}

function cardMatchChoices(matchKind, cards, registries)
{
    if (matchKind === matchKinds.default)
    {
        return [
            {
                value: '',
                label: StudioText(Keys.matchValueAll),
                hint: FormatMatchCount(cards.length, false),
            },
        ];
    }
    const counts = new Map();
    if (matchKind === matchKinds.tag)
    {
        for (const tag of registries?.tags?.list?.() || [])
        {
            if (tag?.id)
            {
                counts.set(tag.id, ZERO);
            }
        }
        for (const card of cards)
        {
            for (const tag of new Set(card.tags || []))
            {
                addCount(counts, tag);
            }
        }
        return [...counts.entries()]
            .sort((first, second) => second[1] - first[1] || first[0].localeCompare(second[0]))
            .map(([value, count]) => ({
                value,
                label: value,
                hint: FormatMatchCount(count, false),
                group: tagFamilyGroup(value),
            }));
    }
    if (matchKind === matchKinds.status)
    {
        for (const status of registries?.statuses?.list?.() || [])
        {
            if (status?.id)
            {
                counts.set(status.id, ZERO);
            }
        }
        for (const card of cards)
        {
            for (const status of new Set(cardStatusesOf(card)))
            {
                addCount(counts, status);
            }
        }
        return [...counts.entries()]
            .sort((first, second) => second[1] - first[1] || first[0].localeCompare(second[0]))
            .map(([value, count]) => ({
                value,
                label: value,
                hint: FormatMatchCount(count, false),
            }));
    }
    if (matchKind === matchKinds.type)
    {
        for (const card of cards)
        {
            addCount(counts, card.type);
        }
        return [...counts.entries()]
            .sort((first, second) => second[1] - first[1] || first[0].localeCompare(second[0]))
            .map(([value, count]) => ({
                value,
                label: value,
                hint: FormatMatchCount(count, false),
            }));
    }
    return [];
}

function itemMatchChoices(matchKind, items, registries)
{
    if (matchKind === matchKinds.default)
    {
        return [
            {
                value: '',
                label: StudioText(Keys.matchValueAll),
                hint: FormatMatchCount(items.length, true),
            },
        ];
    }
    const candidates = new Set();
    for (const item of items)
    {
        const facts = ItemArtFacts(item, { kind: item.kind, registries });
        if (matchKind === matchKinds.element)
        {
            facts.elements.forEach((value) => candidates.add(value));
        }
        else if (matchKind === matchKinds.trait)
        {
            facts.traits.forEach((value) => candidates.add(value));
        }
        else if (matchKind === matchKinds.tag)
        {
            facts.tags.forEach((value) => candidates.add(value));
        }
        else if (matchKind === matchKinds.gearType && facts.gearType)
        {
            candidates.add(facts.gearType);
        }
        else if (matchKind === matchKinds.armourGroup && facts.armourGroup)
        {
            candidates.add(facts.armourGroup);
        }
        else if (matchKind === matchKinds.rarity && facts.rarity)
        {
            candidates.add(facts.rarity);
        }
        else if (matchKind === matchKinds.poise)
        {
            if (facts.poiseDamage >= defaults.poiseHeavyThreshold || facts.armourPoiseBonus > ZERO)
            {
                candidates.add(defaults.poiseHeavy);
                candidates.add(defaults.poiseTwoPlus);
            }
            if (facts.poiseDamage > ZERO)
            {
                candidates.add(String(facts.poiseDamage));
            }
        }
    }
    return [...candidates]
        .map((value) => ({
            value,
            count: MatchingEntitiesForOverlay(
                { matchKind, matchValue: value },
                true,
                { items, registries },
            ).length,
        }))
        .sort((first, second) => second.count - first.count || first.value.localeCompare(second.value))
        .map(({ value, count }) => ({
            value,
            label: value,
            hint: FormatMatchCount(count, true),
            group: matchKind === matchKinds.tag
                ? tagFamilyGroup(value)
                : undefined,
        }));
}

/** Builds searchable ValuePicker choices for an overlay rule's Match Value field. */
export function OverlayMatchChoices(
    matchKind,
    isItems,
    { cards = state.cards || [], items = state.items || [], registries = studioRegistries } = {},
)
{
    return isItems
        ? itemMatchChoices(matchKind, items, registries)
        : cardMatchChoices(matchKind, cards, registries);
}

/** Builds searchable ValuePicker choices with thumbnails for PNG Asset IDs. */
export function OverlayAssetChoices(catalog = null)
{
    const entries = catalog || ArtAssetCatalog();
    return entries.map((entry) => ({
        value: entry.id,
        label: entry.name || entry.id,
        hint: entry.id,
        thumbUrl: entry.thumbUrl || reviewedCardArtCatalog.assets?.[entry.id]?.path || '',
        group: entry.kind
            ? entry.kind.charAt(ZERO).toUpperCase() + entry.kind.slice(ONE)
            : StudioText(Keys.groupOther),
    }));
}

/** Builds searchable ValuePicker choices for item overlay motifs. */
export function OverlayMotifChoices()
{
    return ITEM_MOTIF_OPTIONS.map((motif) => ({
        value: motif,
        label: motif || StudioText(ExtKeys.noMotif),
    }));
}

/** Resolves the preview thumbnail URL for a reviewed PNG asset ID or custom path. */
export function OverlayAssetThumbUrl(assetId)
{
    if (!assetId)
    {
        return '';
    }
    return reviewedCardArtCatalog.assets?.[assetId]?.path
        || (String(assetId).includes(punctuation.slash) ? assetId : '');
}

/** Extracts the overlay array index from a layerId like "overlay:0", or null. */
export function OverlayIndexOf(layerId)
{
    if (typeof layerId !== defaults.stringType || !layerId.startsWith(prefixes.overlay))
    {
        return null;
    }
    const index = Number(layerId.slice(prefixes.overlay.length));
    return Number.isInteger(index) && index >= ZERO
        ? index
        : null;
}

/** Returns the layerId string for an overlay rule at the given index. */
export function OverlayLayerId(index)
{
    return `${prefixes.overlay}${index}`;
}

/** Builds unified Design Studio layer rows for global overlay rules (cards or items). */
export function OverlayRuleRows(
    entity,
    isItems,
    {
        layers = null,
        cards = state.cards || [],
        items = state.items || [],
        registries = studioRegistries,
    } = {},
)
{
    const list = layers || (isItems ? state.itemArtLayers?.layers : state.artLayers?.layers) || [];
    return list.map((rule, index) =>
    {
        const matchesActive = entity
            ? (isItems
                ? MatchesItemOverlayRule(rule, entity, { registries })
                : MatchesCardOverlayRule(rule, entity))
            : false;
        const matched = MatchingEntitiesForOverlay(rule, isItems, { cards, items, registries });
        const xPct = SafeNum(rule.x, defaults.overlayX);
        const yPct = SafeNum(rule.y, defaults.overlayY);
        const scalePct = SafeNum(rule.scale, defaults.overlayScale);
        const opacityPct = SafeNum(rule.opacity, defaults.overlayOpacity);
        const assetEntry = reviewedCardArtCatalog.assets?.[rule.assetId];
        return {
            layerId: OverlayLayerId(index),
            overlayIndex: index,
            isOverlay: true,
            isComponent: false,
            isItems,
            scope: scopes.global,
            rule,
            label: rule.name || rule.id || `${punctuation.hash}${index + ONE}`,
            value: rule.enabled !== false,
            isLocked: false,
            matchesActive,
            matchCount: matched.length,
            matchedNames: matched
                .slice(ZERO, defaults.matchedNamesLimit)
                .map((entry) => entry.name || entry.id),
            asset: {
                value: rule.assetId || '',
                effectiveId: rule.assetId || '',
                name: assetEntry?.name || rule.assetId || '',
                thumbUrl: OverlayAssetThumbUrl(rule.assetId),
            },
            box: {
                leftPct: xPct,
                topPct: yPct,
                baseLeftPct: defaults.overlayX,
                baseTopPct: defaults.overlayY,
                widthPct: defaults.maxOpacity,
                heightPct: defaults.maxOpacity,
                baseRotationDeg: ZERO,
            },
            transform: {
                x: xPct - defaults.overlayX,
                y: yPct - defaults.overlayY,
                scale: scalePct / defaults.maxOpacity,
                scaleX: scalePct / defaults.maxOpacity,
                scaleY: scalePct / defaults.maxOpacity,
                rotation: ZERO,
                opacity: opacityPct / defaults.maxOpacity,
                blendMode: rule.blendMode || defaults.defaultBlendMode,
            },
        };
    });
}

/** Suggests one-click overlay rule presets based on the currently inspected card or item. */
export function OverlayRulePresetsFor(
    entity,
    isItems,
    { cards = state.cards || [], items = state.items || [], registries = studioRegistries } = {},
)
{
    const presets = [];
    if (!isItems && entity)
    {
        const preferredTags = (entity.tags || []).slice(ZERO, defaults.preferredTagsLimit);
        for (const tag of preferredTags)
        {
            const count = MatchingEntitiesForOverlay(
                { matchKind: matchKinds.tag, matchValue: tag },
                false,
                { cards },
            ).length;
            presets.push({
                label: StudioText(Keys.presetMatchTag, {
                    value: tag,
                    count: FormatMatchCount(count, false),
                }),
                patch: {
                    name: `${tag}${punctuation.overlaySuffix}`,
                    matchKind: matchKinds.tag,
                    matchValue: tag,
                },
            });
        }
        if (entity.type)
        {
            const count = MatchingEntitiesForOverlay(
                { matchKind: matchKinds.type, matchValue: entity.type },
                false,
                { cards },
            ).length;
            presets.push({
                label: StudioText(Keys.presetMatchType, {
                    value: entity.type,
                    count: FormatMatchCount(count, false),
                }),
                patch: {
                    name: `${entity.type}${punctuation.overlaySuffix}`,
                    matchKind: matchKinds.type,
                    matchValue: entity.type,
                },
            });
        }
    }
    else if (isItems && entity)
    {
        const facts = ItemArtFacts(entity, { kind: entity.kind, registries });
        for (const element of [...facts.elements].slice(ZERO, defaults.preferredElementsLimit))
        {
            const count = MatchingEntitiesForOverlay(
                { matchKind: matchKinds.element, matchValue: element, entityKinds: [facts.itemKind] },
                true,
                { items, registries },
            ).length;
            presets.push({
                label: StudioText(Keys.presetMatchTag, {
                    value: element,
                    count: FormatMatchCount(count, true),
                }),
                patch: {
                    name: `${element}${punctuation.overlaySuffix}`,
                    matchKind: matchKinds.element,
                    matchValue: element,
                    entityKinds: [facts.itemKind],
                },
            });
        }
        if (facts.gearType)
        {
            const count = MatchingEntitiesForOverlay(
                { matchKind: matchKinds.gearType, matchValue: facts.gearType, entityKinds: [facts.itemKind] },
                true,
                { items, registries },
            ).length;
            presets.push({
                label: StudioText(Keys.presetMatchType, {
                    value: facts.gearType,
                    count: FormatMatchCount(count, true),
                }),
                patch: {
                    name: `${facts.gearType}${punctuation.overlaySuffix}`,
                    matchKind: matchKinds.gearType,
                    matchValue: facts.gearType,
                    entityKinds: [facts.itemKind],
                },
            });
        }
    }
    presets.push({
        label: StudioText(Keys.presetMatchAll, {
            count: FormatMatchCount(isItems ? items.length : cards.length, isItems),
        }),
        patch: {
            name: defaults.globalOverlayName,
            matchKind: matchKinds.default,
            matchValue: '',
        },
    });
    presets.push({
        label: StudioText(Keys.presetBlank),
        patch: {},
    });
    return presets;
}

/** True when global overlay layers differ from their repo baseline. */
export function AreOverlaysDirty()
{
    const cardsDirty = JSON.stringify(state.artLayers) !== JSON.stringify(state.repoArtLayers);
    const itemsDirty = JSON.stringify(state.itemArtLayers) !== JSON.stringify(state.repoItemArtLayers);
    return {
        cards: cardsDirty,
        items: itemsDirty,
        any: cardsDirty || itemsDirty,
    };
}

/** Creates a normalized new overlay rule object with optional preset overrides. */
export function BuildNewOverlayRule(existingCount, isItems, presetPatch = {})
{
    const stamp = Date.now().toString(defaults.idRadix);
    const base = isItems
        ? {
            id: [defaults.itemIdPrefix, stamp].join(punctuation.dash),
            name: defaults.newItemName,
            enabled: true,
            entityKinds: Clone(ALL_ITEM_KINDS),
            matchKind: matchKinds.trait,
            matchValue: '',
            mode: modes.stack,
            motif: '',
            assetId: '',
            color: defaults.defaultTint,
            glow: '',
            blendMode: defaults.itemBlendMode,
            opacity: defaults.itemOpacity,
            scale: defaults.overlayScale,
            x: defaults.overlayX,
            y: defaults.overlayY,
            zIndex: existingCount + ONE,
        }
        : {
            id: [defaults.cardIdPrefix, stamp].join(punctuation.dash),
            name: defaults.newCardName,
            enabled: true,
            matchKind: matchKinds.tag,
            matchValue: '',
            assetId: '',
            mode: modes.stack,
            blendMode: defaults.defaultBlendMode,
            opacity: defaults.overlayOpacity,
            scale: defaults.overlayScale,
            x: defaults.overlayX,
            y: defaults.overlayY,
            zIndex: existingCount + ONE,
        };
    return {
        ...base,
        ...presetPatch,
        id: base.id,
    };
}

export const DesignTargets = Object.freeze(targets);
