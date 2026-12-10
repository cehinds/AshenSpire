// Implementation switches: per-module choices between a legacy and a new path, set per game and
// environment. The host reads the files and passes the environment name; nothing here reads env.
import schema from '../../contracts/switches.schema.json' with { type: 'json' };
import config from './switchFiles.json' with { type: 'json' };
import { validateGameSchema } from '../../kernel/gameConfig.js';
import { MergeSettings } from '../settings/merge.js';

function fillMessage(template, values)
{
    return Object.entries(values).reduce(
        (text, [token, value]) =>
        {
            return text.replaceAll(
                token,
                value,
            );
        },
        template,
    );
}

function isNote(key)
{
    return key.startsWith(config.notePrefix);
}

// Only a missing file (undefined) adds nothing; false, 42, [] or null in a file is an error.
function withoutNotes(layer)
{
    if (layer === undefined)
    {
        return {};
    }

    validateGameSchema(
        layer,
        { type: schema.type },
    );

    return Object.fromEntries(
        Object.entries(layer).filter(([key]) =>
        {
            return !isNote(key);
        }),
    );
}

function requireScope(scope)
{
    if (Object.values(config.scopes).includes(scope))
    {
        return;
    }

    throw new Error(fillMessage(
        config.message.unknownScope,
        { [config.messageTokens.scope]: scope },
    ));
}

function scopedSchema(scope)
{
    requireScope(scope);

    const properties = Object.fromEntries(
        Object.entries(schema.properties).filter(([, definition]) =>
        {
            return definition[config.scopeKeyword] === scope;
        }),
    );

    return {
        ...schema,
        properties,
    };
}

// Own keys only: inherited names such as constructor or __proto__ are not switches.
function requireKnownKeys(values, schemaOfScope)
{
    const unknown = Object.keys(values).find((key) =>
    {
        return !Object.hasOwn(schemaOfScope.properties, key);
    });

    if (unknown === undefined)
    {
        return;
    }

    throw new Error(fillMessage(
        config.message.unknownKey,
        { [config.messageTokens.key]: unknown },
    ));
}

function filePath(
    pattern,
    gameId,
    environment,
)
{
    return fillMessage(
        pattern,
        {
            [config.tokens.game]: gameId,
            [config.tokens.environment]: environment,
        },
    );
}

/**
 * Lists the switch keys of one scope with their allowed and legacy values.
 * @param {string} scope game | studio.
 * @returns {object[]} Entries of key, values, legacy, implemented, story and note.
 */
export function SwitchKeys(scope)
{
    return Object.entries(scopedSchema(scope).properties).map(([key, definition]) =>
    {
        return {
            key,
            values: definition.enum,
            legacy: definition.default,
            implemented: definition[config.implementedKeyword],
            story: definition[config.storyKeyword],
            note: definition.description,
        };
    });
}

/**
 * The legacy value of every switch of one scope: today's behavior.
 * @param {string} scope game | studio.
 * @returns {Readonly<Record<string, string>>} Switch values.
 */
export function LegacySwitches(scope)
{
    return Object.freeze(Object.fromEntries(
        SwitchKeys(scope).map((entry) =>
        {
            return [entry.key, entry.legacy];
        }),
    ));
}

/**
 * Checks one switch layer: an unknown key or a value outside the key's list throws.
 * @param {object} layer Switch values; keys starting with $ are notes.
 * @param {string} scope game | studio.
 * @returns {Record<string, string>} The layer without its notes.
 */
export function ValidateSwitches(layer, scope)
{
    const values = withoutNotes(layer);
    const schemaOfScope = scopedSchema(scope);

    requireKnownKeys(
        values,
        schemaOfScope,
    );
    validateGameSchema(
        values,
        schemaOfScope,
    );

    return values;
}

/**
 * Merges switch layers over the legacy values, base first, after checking each layer.
 * @param {object[]} layers The base layer, then the overrides; a missing layer adds nothing.
 * @param {string} scope game | studio.
 * @returns {Readonly<Record<string, string>>} Every switch of the scope with its value.
 */
export function ResolveSwitches(layers, scope)
{
    const merged = layers.reduce(
        (current, layer) =>
        {
            return MergeSettings(
                current,
                ValidateSwitches(
                    layer,
                    scope,
                ),
            );
        },
        LegacySwitches(scope),
    );

    return Object.freeze(merged);
}

/**
 * Names the switch files of one game and environment, base first.
 * @param {string} gameId Game folder name under games/.
 * @param {string} environment local | dev | test | release | main.
 * @returns {string[]} Repository-relative paths.
 */
export function SwitchFilePaths(gameId, environment)
{
    if (!config.environments.includes(environment))
    {
        throw new Error(fillMessage(
            config.message.unknownEnvironment,
            {
                [config.messageTokens.environment]: environment,
                [config.messageTokens.environments]: config.environments.join(config.listSeparator),
            },
        ));
    }

    return [
        filePath(
            config.files.base,
            gameId,
            environment,
        ),
        filePath(
            config.files.environment,
            gameId,
            environment,
        ),
    ];
}

/**
 * Loads the switches for one game and environment.
 * @param {string} gameId Game folder name under games/.
 * @param {string} environment local | dev | test | release | main.
 * @param {Function} read Reads a repository-relative JSON file; undefined when it is missing.
 * @returns {Promise<Readonly<Record<string, string>>>} Switch values.
 */
export async function LoadSwitches(
    gameId,
    environment,
    read,
)
{
    const layers = await Promise.all(
        SwitchFilePaths(gameId, environment).map((path) =>
        {
            return read(path);
        }),
    );

    return ResolveSwitches(
        layers,
        config.scopes.game,
    );
}
