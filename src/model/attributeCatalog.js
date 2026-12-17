// src/model/attributeCatalog.js — single dynamic reader for authored attribute definitions and channel bindings.
import { attributes as generatedAttributes } from '../content/generated/attributes.js';
import { derivedStatRules as generatedDerivedStatRules } from '../content/generated/derivedStatRules.js';
import { attributeRules as generatedAttributeRules } from '../content/generated/attributeRules.js';
import { MigrationHeir } from './attributeMigrationTargets.js';

/** Combat channel ids and the retired attribute ids callers still name, so no caller types them. */
export const PHYSICAL_CHANNEL = 'ar';
export const FINESSE_CHANNEL = 'dr';
export const MAGIC_CHANNEL = 'pr';
export const RETIRED_STRENGTH = 'strength';
export const RETIRED_WISDOM = 'wisdom';
export const RETIRED_INTELLIGENCE = 'intelligence';

const LEGACY_ATTRIBUTE_IDS = Object.freeze([
    RETIRED_STRENGTH,
    'dexterity',
    'constitution',
    RETIRED_WISDOM,
    RETIRED_INTELLIGENCE,
]);

function extractAttributeList(source)
{
    if (source?.attributes && typeof source.attributes.all === 'function')
    {
        return source.attributes.all();
    }
    if (Array.isArray(source?.attributes))
    {
        return source.attributes;
    }
    if (Array.isArray(source))
    {
        return source;
    }
    return Array.isArray(generatedAttributes)
        ? generatedAttributes
        : [];
}

/** Ordered list of authored attribute definitions from registries/source or compiled content. */
export function ActiveAttributes(source = null)
{
    return extractAttributeList(source)
        .filter(entry => entry && typeof entry.id === 'string' && entry.id)
        .slice()
        .sort((left, right) => (left.order ?? 0) - (right.order ?? 0));
}

/** Ordered list of active attribute ids. */
export function ActiveAttributeIds(source = null)
{
    return ActiveAttributes(source).map(entry => entry.id);
}

/** Union of active attribute ids and legacy 5-stat ids for backward-compatible snapshot reading. */
export function KnownAttributeIds(source = null)
{
    return [...new Set([
        ...ActiveAttributeIds(source),
        ...LEGACY_ATTRIBUTE_IDS,
    ])];
}

function attributeMigrations(source)
{
    const rules = source?.attributeRules || generatedAttributeRules;
    return Array.isArray(rules?.migrations)
        ? rules.migrations
        : [];
}

/** The live attribute an id stands for: itself when active, else the heir its authored migration names. */
export function AttributeHeir(id, source = null)
{
    if (ActiveAttributeIds(source).includes(id))
    {
        return id;
    }
    const migration = attributeMigrations(source)
        .find(entry => Array.isArray(entry?.from) && entry.from.includes(id));
    return migration
        ? MigrationHeir(migration)
        : null;
}

/** Look up one attribute definition by id. */
export function AttributeDefinition(id, source = null)
{
    return ActiveAttributes(source).find(entry => entry.id === id) || null;
}

/** Human-readable full label for an attribute id. */
export function AttributeLabel(id, source = null)
{
    const def = AttributeDefinition(id, source);
    if (def?.label)
    {
        return def.label;
    }
    const text = String(id || '');
    return text
        ? text[0].toUpperCase() + text.slice(1)
        : '';
}

/** Short uppercase label (e.g. MGT, AGI, CON, MND) for an attribute id. */
export function AttributeShortLabel(id, source = null)
{
    const def = AttributeDefinition(id, source);
    if (def?.shortLabel)
    {
        return def.shortLabel;
    }
    const text = String(id || '');
    return text.slice(0, 3).toUpperCase();
}

/** Extracts the active derived-stat rules table from registries, run, or compiled defaults. */
export function ActiveDerivedStatTable(source = null)
{
    if (source?.derivedStatRules?.rules)
    {
        return source.derivedStatRules;
    }
    if (source?.rules && typeof source.rules === 'object')
    {
        return source;
    }
    return generatedDerivedStatRules;
}

const NON_ATTR_ROW_KEYS = new Set([
    'base',
    'perLevel',
    'min',
    'max',
    'cap',
    'attributeBaseline',
    'byClass',
    'rounding',
    'channels',
    'schools',
    'pointsPerIncrease',
    'gain',
    'perLevelEvery',
    'pointsBaseline',
    'multiplier',
    'maxOf',
    'sourceStat',
    'pointsPerTier',
    'gainPerTier',
]);

/** Returns all `[attributeId, weight]` pairs weighted on a derived stat row (e.g. `ar`, `dr`, `pr`). */
export function ChannelAttributeWeights(channelId, source = null)
{
    const table = ActiveDerivedStatTable(source);
    const row = table?.rules?.[channelId];
    if (!row || typeof row !== 'object')
    {
        return [];
    }
    return Object.entries(row)
        .filter(([key, value]) => !NON_ATTR_ROW_KEYS.has(key) && Number.isFinite(value) && value !== 0);
}

/** Returns the primary attribute id driving a combat channel (`ar`, `dr`, `pr`, etc.). */
export function PrimaryChannelAttribute(channelId, source = null)
{
    const weights = ChannelAttributeWeights(channelId, source);
    if (weights.length > 0)
    {
        weights.sort((left, right) => right[1] - left[1]);
        return weights[0][0];
    }
    const active = ActiveAttributeIds(source);
    if (channelId === PHYSICAL_CHANNEL)
    {
        return active.includes('might')
            ? 'might'
            : active.includes('strength')
                ? 'strength'
                : active[0] || 'might';
    }
    if (channelId === FINESSE_CHANNEL)
    {
        return active.includes('agility')
            ? 'agility'
            : active.includes('dexterity')
                ? 'dexterity'
                : active[1] || active[0] || 'agility';
    }
    if (channelId === MAGIC_CHANNEL)
    {
        return active.includes('mind')
            ? 'mind'
            : active.includes('might')
                ? 'might'
                : active.includes('intelligence')
                    ? 'intelligence'
                    : active[active.length - 1] || 'mind';
    }
    return active[0] || null;
}

/** Human-readable short label for a combat channel, derived from the attributes weighted on its rule row. */
export function DynamicChannelLabel(channelId, source = null)
{
    const weights = ChannelAttributeWeights(channelId, source);
    if (weights.length > 0)
    {
        return weights
            .map(([attrId]) => AttributeShortLabel(attrId, source))
            .join('/');
    }
    const primary = PrimaryChannelAttribute(channelId, source);
    if (primary)
    {
        return AttributeShortLabel(primary, source);
    }
    const text = String(channelId ?? '');
    return text
        ? text[0].toUpperCase() + text.slice(1)
        : text;
}
