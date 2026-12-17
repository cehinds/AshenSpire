// src/model/damageChannels.js — schema-driven combat channel mappings (`ar`, `dr`, `pr`).
// Channel attribute bindings and labels are read dynamically from `derivedStatRules.json`
// and `attributes.json` rather than hardcoded stat names.
import {
    DynamicChannelLabel,
    PrimaryChannelAttribute,
} from './attributeCatalog.js';

const CHANNEL_IDS = Object.freeze(['ar', 'dr', 'pr']);

/** Dynamic effects-module weight keys (supports both modern generic and legacy named keys). */
export const CHANNEL_WEIGHT_KEY = Object.freeze({
    ar: 'damageWeight',
    dr: 'blockWeight',
    pr: 'magicWeight',
});

const LEGACY_NAMED_WEIGHT_KEY = Object.freeze({
    ar: 'strengthDamageWeight',
    dr: 'dexterityBlockWeight',
    pr: 'magicStatWeight',
});

const LEGACY_RATING_WEIGHT_KEY = Object.freeze({
    ar: 'attackRatingWeight',
    dr: 'defenseRatingWeight',
    pr: 'attackRatingWeight',
});

/** Backward-compatible read of current primary attributes for channels. */
const CHANNEL_ATTRIBUTE = Object.freeze({
    get ar()
    {
        return PrimaryChannelAttribute('ar');
    },
    get dr()
    {
        return PrimaryChannelAttribute('dr');
    },
    get pr()
    {
        return PrimaryChannelAttribute('pr');
    },
});

const CHANNEL_LABEL = Object.freeze({
    get ar()
    {
        return DynamicChannelLabel('ar');
    },
    get dr()
    {
        return DynamicChannelLabel('dr');
    },
    get pr()
    {
        return DynamicChannelLabel('pr');
    },
});

export const IsChannelId = (id) => CHANNEL_IDS.includes(id);

/** ChannelLabel(id, source?) -> short display label for a channel derived from authored rules. */
export function ChannelLabel(id, source = null)
{
    if (IsChannelId(id))
    {
        return source
            ? DynamicChannelLabel(id, source)
            : CHANNEL_LABEL[id];
    }
    const text = String(id ?? '');
    return text
        ? text[0].toUpperCase() + text.slice(1)
        : text;
}

/** ChannelAttribute(stat, source?) -> primary attribute driving channel `ar`/`dr`/`pr`, else `stat` unchanged. */
export function ChannelAttribute(stat, source = null)
{
    return IsChannelId(stat)
        ? (source ? PrimaryChannelAttribute(stat, source) : CHANNEL_ATTRIBUTE[stat])
        : stat;
}

/** ChannelWeight(effects, id) -> per-point multiplier for a channel in an effects module. */
export function ChannelWeight(effects, id)
{
    const modern = effects?.[CHANNEL_WEIGHT_KEY[id]];
    if (Number.isFinite(modern))
    {
        return modern;
    }
    const named = effects?.[LEGACY_NAMED_WEIGHT_KEY[id]];
    if (Number.isFinite(named))
    {
        return named;
    }
    const legacy = effects?.[LEGACY_RATING_WEIGHT_KEY[id]];
    return Number.isFinite(legacy)
        ? legacy
        : 0;
}
