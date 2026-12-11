// Checks a value against a command's JSON schema with the engine's own validator, after
// replacing each {"$ref": "#/defs/<name>"} with the registry's shared schema.
import config from './commandsConfig.json' with { type: 'json' };
import { validateGameSchema } from '../kernel/gameConfig.js';

const TOKENS = config.tokens;

function isRecord(value)
{
    return value !== null
        && typeof value === config.jsTypes.object
        && !Array.isArray(value);
}

function refName(schema)
{
    const reference = schema[config.refKey];

    if (typeof reference !== config.jsTypes.string || !reference.startsWith(config.refPrefix))
    {
        return null;
    }

    return reference.slice(config.refPrefix.length);
}

function resolveRef(
    name,
    defs,
    seen,
)
{
    if (seen.includes(name))
    {
        throw new Error(CommandMessage(
            config.messages.refCycle,
            { [TOKENS.name]: name },
        ));
    }

    if (!Object.hasOwn(defs, name))
    {
        throw new Error(CommandMessage(
            config.messages.unknownRef,
            { [TOKENS.name]: name },
        ));
    }

    return ResolveRefs(
        defs[name],
        defs,
        [
            ...seen,
            name,
        ],
    );
}

function resolveParts(
    schema,
    defs,
    seen,
)
{
    const resolvePart = (part) =>
    {
        return ResolveRefs(
            part,
            defs,
            seen,
        );
    };

    if (Array.isArray(schema))
    {
        return schema.map(resolvePart);
    }

    return Object.fromEntries(
        Object.entries(schema).map(([key, part]) =>
        {
            return [
                key,
                resolvePart(part),
            ];
        }),
    );
}

/**
 * Fills a message's {token} holes.
 * @param {string} template Message with holes.
 * @param {Record<string, string>} values Hole to text.
 * @returns {string} The filled message.
 */
export function CommandMessage(template, values)
{
    return Object.entries(values).reduce(
        (text, [token, value]) =>
        {
            return text.replaceAll(token, String(value));
        },
        template,
    );
}

/**
 * Returns a copy of a schema with every shared-schema reference replaced by its definition.
 * @param {*} schema A JSON schema or part of one.
 * @param {Record<string, object>} defs The registry's shared schemas.
 * @param {string[]} [seen] Reference names already being expanded.
 * @returns {*} The schema without references.
 */
export function ResolveRefs(
    schema,
    defs,
    seen = [],
)
{
    if (!Array.isArray(schema) && !isRecord(schema))
    {
        return schema;
    }

    const name = Array.isArray(schema)
        ? null
        : refName(schema);

    if (name !== null)
    {
        return resolveRef(
            name,
            defs,
            seen,
        );
    }

    return resolveParts(
        schema,
        defs,
        seen,
    );
}

/**
 * Lists why a value does not match a schema; an empty list means it matches.
 * @param {object} schema A JSON schema without references.
 * @param {*} value The value to check.
 * @returns {string[]} The problems found.
 */
export function SchemaErrors(schema, value)
{
    try
    {
        validateGameSchema(
            value,
            schema,
        );
    }
    catch (error)
    {
        return [error.message];
    }

    return [];
}
