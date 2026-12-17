// Converts runtime state v1 to v2 and back by walking v1Paths.json (engine/runtime/SPEC.md
// section 1). v2 fields with no v1 place (version, scene, time) are dropped by ToV1.
import paths from './v1Paths.json' with { type: 'json' };
import stateConfig from '../stateConfig.json' with { type: 'json' };
import { ReadPath, WritePath } from '../statePaths.js';

function tableEntries(table)
{
    return Object.entries(table).filter(([key]) =>
    {
        return !key.startsWith(stateConfig.notePrefix);
    });
}

const ENTITY_PATHS = tableEntries(paths.entity);
const STATE_PATHS = tableEntries(paths.state);

function copySame(
    source,
    target,
    fields,
)
{
    fields
        .filter((field) =>
        {
            return source[field] !== undefined;
        })
        .forEach((field) =>
        {
            target[field] = structuredClone(source[field]);
        });

    return target;
}

function fieldsToV2(
    source,
    target,
    fieldPaths,
)
{
    return fieldPaths.reduce((built, [field, path]) =>
    {
        if (source[field] === undefined)
        {
            return built;
        }

        return WritePath(
            built,
            path,
            structuredClone(source[field]),
        );
    }, target);
}

function fieldsToV1(
    source,
    target,
    fieldPaths,
)
{
    fieldPaths.forEach(([field, path]) =>
    {
        const value = ReadPath(source, path);

        if (value !== undefined)
        {
            target[field] = structuredClone(value);
        }
    });

    return target;
}

function mapEntities(entities, convert)
{
    const converted = Object.entries(entities).map(([key, entity]) =>
    {
        return [key, convert(entity)];
    });

    return Object.fromEntries(converted);
}

function entityToV2(entity)
{
    const shared = copySame(
        entity,
        {},
        paths.same.entity,
    );

    return fieldsToV2(
        entity,
        {
            ...shared,
            components: {},
        },
        ENTITY_PATHS,
    );
}

function entityToV1(entity)
{
    const shared = copySame(
        entity,
        {},
        paths.same.entity,
    );

    return fieldsToV1(
        entity,
        shared,
        ENTITY_PATHS,
    );
}

// v1 advances its seed on every draw; v2 keeps the seed and counts draws in the cursor.
function rngToV1(rng)
{
    const { cursor, ...rest } = rng;
    const draws = cursor ?? stateConfig.defaults.rng.cursor;

    return {
        ...rest,
        seed: (rng.seed + Math.imul(draws, stateConfig.rng.increment)) >>> 0,
    };
}

function rngToV2(rng)
{
    return {
        ...rng,
        seed: rng.seed ?? stateConfig.defaults.rng.seed,
        cursor: stateConfig.defaults.rng.cursor,
    };
}

/**
 * Converts a v1 state (or a partial one) to v2; fields it lacks stay absent.
 * @param {object} stateV1 A v1 state (not mutated).
 * @returns {object} The v2 state.
 */
export function ToV2(stateV1)
{
    const stateV2 = copySame(
        stateV1,
        {
            version: stateConfig.version,
        },
        paths.same.state,
    );

    if (stateV1.entities)
    {
        stateV2.entities = mapEntities(stateV1.entities, entityToV2);
    }

    if (stateV1.rng)
    {
        stateV2.rng = rngToV2(stateV1.rng);
    }

    return fieldsToV2(
        stateV1,
        stateV2,
        STATE_PATHS,
    );
}

/**
 * Converts a v2 state back to v1; ToV1(ToV2(state)) equals a v1 state.
 * @param {object} stateV2 A v2 state (not mutated).
 * @returns {object} The v1 state.
 */
export function ToV1(stateV2)
{
    const stateV1 = copySame(
        stateV2,
        {},
        paths.same.state,
    );

    if (stateV2.entities)
    {
        stateV1.entities = mapEntities(stateV2.entities, entityToV1);
    }

    if (stateV2.rng)
    {
        stateV1.rng = rngToV1(stateV2.rng);
    }

    return fieldsToV1(
        stateV2,
        stateV1,
        STATE_PATHS,
    );
}

/**
 * The createRuntime options that run v1-shaped mechanics on v2 state.
 * @param {object} componentDefaults Component and global name to default data (module defaults).
 * @param {object} [options] Further createRuntime options, such as environment.
 * @returns {object} Options with stateVersion, stateAliases, rootAliases and componentDefaults.
 */
export function V1RuntimeOptions(componentDefaults, options = {})
{
    return {
        ...options,
        stateVersion: stateConfig.versions.generic,
        stateAliases: Object.fromEntries(ENTITY_PATHS),
        rootAliases: Object.fromEntries(STATE_PATHS),
        componentDefaults,
    };
}
