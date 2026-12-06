// Shared feature kinds and prefix:id encoding for Add Feature values (effect:/status:/kw:/tag:).
import featuresConfig from '../config/features.json' with { type: 'json' };

const SEPARATOR = featuresConfig.separator;
const STRING_TYPE = featuresConfig.stringType;
const VALUE_PREFIXES = featuresConfig.valuePrefixes;
const PREFIX_TO_KIND = featuresConfig.prefixToKind;
const KINDS = featuresConfig.kinds;
const UNKNOWN_KIND_ERROR = featuresConfig.unknownKindError;

/** Canonical feature kinds across Studio (effect, status, keyword, tag, cost). */
export const FeatureKind = Object.freeze(KINDS);

/** Encoded Add Feature value prefixes (effect, status, kw, tag). */
export const FeaturePrefix = Object.freeze(VALUE_PREFIXES);

/** The combat opcode that carries a status id. */
export const APPLY_STATUS_OP = featuresConfig.applyStatusOp;

function prefixFor(kindOrPrefix)
{
    if (Object.hasOwn(VALUE_PREFIXES, kindOrPrefix))
    {
        return VALUE_PREFIXES[kindOrPrefix];
    }
    if (Object.hasOwn(PREFIX_TO_KIND, kindOrPrefix))
    {
        return kindOrPrefix;
    }
    throw new Error(`${UNKNOWN_KIND_ERROR}${String(kindOrPrefix)}`);
}

/** Maps a canonical kind or wire prefix ('kw' -> 'keyword') to its canonical kind, or null. */
export function NormalizeFeatureKind(kindOrPrefix)
{
    if (typeof kindOrPrefix !== STRING_TYPE)
    {
        return null;
    }
    if (Object.hasOwn(KINDS, kindOrPrefix))
    {
        return KINDS[kindOrPrefix];
    }
    if (Object.hasOwn(PREFIX_TO_KIND, kindOrPrefix))
    {
        return PREFIX_TO_KIND[kindOrPrefix];
    }
    return null;
}

/** Encodes a feature kind (or wire prefix) and id into a "prefix:id" option value. */
export function FeatureValue(kindOrPrefix, id)
{
    return `${prefixFor(kindOrPrefix)}${SEPARATOR}${id}`;
}

/** Parses a "prefix:id" option value into { kind, prefix, id }, or null when unrecognized. */
export function ParseFeatureValue(value)
{
    if (typeof value !== STRING_TYPE || !value)
    {
        return null;
    }
    const index = value.indexOf(SEPARATOR);
    if (index <= 0)
    {
        return null;
    }
    const prefix = value.slice(0, index);
    const id = value.slice(index + SEPARATOR.length);
    if (!id || !Object.hasOwn(PREFIX_TO_KIND, prefix))
    {
        return null;
    }
    return {
        kind: PREFIX_TO_KIND[prefix],
        prefix,
        id,
    };
}

/** Strips "prefix:" from a feature option value when it starts with that kind's prefix. */
export function StripFeaturePrefix(value, kindOrPrefix)
{
    const fullPrefix = `${prefixFor(kindOrPrefix)}${SEPARATOR}`;
    return typeof value === STRING_TYPE && value.startsWith(fullPrefix)
        ? value.slice(fullPrefix.length)
        : value;
}
