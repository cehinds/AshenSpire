// Dynamic choices read from live Studio content and registries (attributes, stances, cards)
// so effects and auto-text never hardcode attribute or stance ids.
import dynamicConfig from './dynamicChoices.json' with { type: 'json' };
import { AttributeSenseLine } from '../../../src/model/attributeEffectText.js';
import { ApprovedStanceList } from './stanceTags.js';
import { Capitalise, studioRegistries } from './studioCore.js';
import { state } from './studioState.js';

const ATTRIBUTES_FILE = dynamicConfig.attributesFile;
const FALLBACK_ORDER = dynamicConfig.fallbackOrder;
const STANCE_TAG_KIND = dynamicConfig.stanceTagKind;
const STRING_TYPE = dynamicConfig.stringType;

function sortByOrder(entries)
{
    return entries.slice().sort((first, second) =>
    {
        const firstOrder = first.order ?? FALLBACK_ORDER;
        const secondOrder = second.order ?? FALLBACK_ORDER;
        if (firstOrder !== secondOrder)
        {
            return firstOrder - secondOrder;
        }
        return String(first.id || '').localeCompare(String(second.id || ''));
    });
}

/** Live attribute records from edited attributes.json when open, else the game registries. */
export function AttributeEntries(overrideEntries = null)
{
    const live = overrideEntries
        || state.gameContent?.[ATTRIBUTES_FILE]
        || studioRegistries.attributes?.all?.()
        || [];
    if (!Array.isArray(live))
    {
        return [];
    }
    return sortByOrder(live.filter((entry) => entry && typeof entry.id === STRING_TYPE));
}

/** Picker choices for attributes: { value, label, hint, tip } in attributes.json order. */
export function AttributeChoices(overrideEntries = null)
{
    return AttributeEntries(overrideEntries).map((entry) => (
        {
            value: entry.id,
            label: entry.label || Capitalise(entry.id),
            hint: entry.shortLabel || entry.id,
            tip: AttributeSenseLine(entry, studioRegistries),
        }
    ));
}

/** Display label of an attribute id from live attributes.json, falling back to capitalised id. */
export function AttributeLabel(attributeId, overrideEntries = null)
{
    if (!attributeId)
    {
        return '';
    }
    const found = AttributeEntries(overrideEntries).find((entry) => entry.id === attributeId);
    return found?.label || Capitalise(attributeId);
}

/** First configured attribute id in attributes.json order, or empty string when none exist. */
export function DefaultAttributeId(overrideEntries = null)
{
    return AttributeEntries(overrideEntries)[0]?.id || '';
}

/** Live stance records from the game registries, sorted by display name. */
export function StanceEntries()
{
    const entries = studioRegistries.stances?.all?.() || [];
    return entries
        .filter((entry) => entry && typeof entry.id === STRING_TYPE)
        .slice()
        .sort((first, second) => String(first.name || first.id)
            .localeCompare(String(second.name || second.id)));
}

/** Picker choices for stances: { value, label, hint }. */
export function StanceChoices()
{
    return StanceEntries().map((entry) => (
        {
            value: entry.id,
            label: entry.name || Capitalise(entry.id),
            hint: entry.id,
        }
    ));
}

/** Display label of a stance id from live registries, falling back to capitalised id. */
export function StanceLabel(stanceId)
{
    if (!stanceId)
    {
        return '';
    }
    const found = StanceEntries().find((entry) => entry.id === stanceId);
    return found?.name || Capitalise(stanceId);
}

/** Live enabled combat stances from the game's approved stance list, in list order. */
export function CombatStanceEntries(overrideEntries = null)
{
    const live = Array.isArray(overrideEntries)
        ? overrideEntries
        : ApprovedStanceList();
    return live.filter(
        (entry) => entry
            && typeof entry.id === STRING_TYPE
            && entry.kind !== STANCE_TAG_KIND
            && entry.enabled !== false,
    );
}

/** Picker choices for in-game combat stances: { value, label, hint } in stance-list order. */
export function CombatStanceChoices(overrideEntries = null)
{
    return CombatStanceEntries(overrideEntries).map((entry) => (
        {
            value: entry.id,
            label: entry.name || Capitalise(entry.id),
            hint: entry.id,
        }
    ));
}

/** Display label of a combat stance id from the live stance list, falling back to registry or id. */
export function CombatStanceLabel(stanceId, overrideEntries = null)
{
    if (!stanceId)
    {
        return '';
    }
    const list = Array.isArray(overrideEntries)
        ? overrideEntries
        : ApprovedStanceList();
    const found = list.find((entry) => entry && entry.id === stanceId);
    if (found)
    {
        return found.name || Capitalise(found.id);
    }
    return StanceLabel(stanceId);
}

/** Picker choices for cards (addCard, addBurden, castLinkedSpell): { value, label, hint }. */
export function CardChoices()
{
    const list = studioRegistries.cards?.all?.() || [];
    return list
        .filter((card) => card && card.id && card.name && !card.ruleTemplate)
        .map((card) => (
            {
                value: card.id,
                label: card.name,
                hint: card.id,
            }
        ))
        .sort((first, second) => first.label.localeCompare(second.label));
}

/** Display name of a card id from live registries, falling back to the id. */
export function CardLabel(cardId)
{
    if (!cardId)
    {
        return '';
    }
    const found = studioRegistries.cards?.has?.(cardId)
        ? studioRegistries.cards.get(cardId)
        : null;
    return found?.name || cardId;
}
