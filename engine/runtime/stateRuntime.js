// The runtime.state switch for the mechanics runtime: v1 keeps evaluator.mjs as it was,
// v2 starts, reads, writes and checks the generic state (engine/runtime/SPEC.md section 1).
import config from './stateConfig.json' with { type: 'json' };
import {
    ChecksState,
    CreateStateV2,
    DrawRandom,
    StateMessage,
    ValidateStateV2,
} from './stateV2.js';
import { ReadPath, SetRecordPath } from './statePaths.js';
import { EntityViews, FieldAliases, OpState } from './fieldViews.js';

const KNOWN_VERSIONS = Object.entries(config.versions)
    .filter(([key]) =>
    {
        return !key.startsWith(config.notePrefix);
    })
    .map(([, value]) =>
    {
        return value;
    });

function requireVersion(stateVersion)
{
    if (KNOWN_VERSIONS.includes(stateVersion))
    {
        return;
    }

    throw new Error(StateMessage(
        config.message.unknownVersion,
        stateVersion,
        KNOWN_VERSIONS.join(config.listSeparator),
    ));
}

function requireResolved(value, ref)
{
    if (value === undefined)
    {
        throw new Error(StateMessage(
            config.message.unresolved,
            ref,
        ));
    }

    return value;
}

function isEntityRef(state, value)
{
    return typeof value === config.typeName.string
        && Object.hasOwn(state.entities, value);
}

function resolveEntity(context, name)
{
    const { state, vars } = context;

    if (isEntityRef(state, name))
    {
        return state.entities[name];
    }

    const held = Object.hasOwn(vars, name)
        ? vars[name]
        : undefined;

    if (isEntityRef(state, held))
    {
        return state.entities[held];
    }

    throw new Error(StateMessage(
        config.message.unknownEntity,
        name,
    ));
}

function walkPath(
    context,
    start,
    keys,
)
{
    const entities = context.state.entities;
    let cursor = start;

    for (let index = 0; index < keys.length; index++)
    {
        if (cursor == null)
        {
            return undefined;
        }

        // As in v1, an entity ref met anywhere on the path reads the rest from that entity.
        if (isEntityRef(context.state, cursor))
        {
            return readEntity(
                context,
                entities[cursor],
                keys.slice(index),
            );
        }

        cursor = cursor[keys[index]];
    }

    return cursor;
}

function readEntity(
    context,
    entity,
    keys,
)
{
    const [field, ...rest] = keys;

    if (field === undefined)
    {
        return undefined;
    }

    // An aliased field missing from the entity reads its module default, as the ops see it.
    const start = Object.hasOwn(context.aliases, field)
        ? ReadPath(entity, context.aliases[field]) ?? context.fallbacks[field]
        : entity.components[field];

    return walkPath(
        context,
        start,
        rest,
    );
}

function readVariable(context, keys)
{
    const [name, ...rest] = keys;

    return walkPath(
        context,
        context.vars[name],
        rest,
    );
}

function readValue(context, keys)
{
    const [
        root,
        entityName,
        ...fields
    ] = keys;

    if (root !== config.entityRoot)
    {
        return readVariable(context, keys);
    }

    const entity = resolveEntity(context, entityName);

    return readEntity(
        context,
        entity,
        fields,
    );
}

function modelKeys(scope)
{
    const binding = scope.binding;

    return binding
        ? [config.modelRoots.binding, binding.stateKey || binding.id]
        : [config.modelRoots.mechanic, scope.slug];
}

function stateChecker(environment)
{
    const checks = ChecksState(environment);

    return (state) =>
    {
        return checks
            ? ValidateStateV2(state)
            : state;
    };
}

function startState(state, componentDefaults)
{
    const started = CreateStateV2(
        state ?? {},
        componentDefaults,
    );

    if (started.bindingGates)
    {
        started.bindingGates = { ...started.bindingGates };
    }

    return started;
}

function aliasFallbacks(stateAliases, fieldAliases)
{
    const aliased = fieldAliases.entity.filter((alias) =>
    {
        return Object.hasOwn(stateAliases, alias.field);
    });

    return Object.fromEntries(aliased.map((alias) =>
    {
        return [alias.field, alias.fallback];
    }));
}

function readPathHandler(aliases, fallbacks)
{
    return (
        state,
        vars,
        keys,
        ref,
    ) =>
    {
        const context = {
            state,
            vars,
            aliases,
            fallbacks,
        };

        return requireResolved(readValue(context, keys), ref);
    };
}

function setModel(
    state,
    scope,
    keys,
    value,
)
{
    const path = modelKeys(scope).concat(keys);

    return SetRecordPath(
        state,
        path,
        value,
    );
}

function readsPath(keys, vars)
{
    return keys[0] === config.entityRoot || Object.hasOwn(vars, keys[0]);
}

function drawRandom(run)
{
    const draw = DrawRandom(run.state);

    run.state = draw.state;

    return draw.value;
}

function createV2(options)
{
    const componentDefaults = options.componentDefaults ?? {};
    const check = stateChecker(options.environment);
    const aliases = FieldAliases(options);
    const stateAliases = options.stateAliases ?? {};

    return {
        StartState: (state) =>
        {
            return check(startState(state, componentDefaults));
        },
        FinishState: check,
        DetachValue: structuredClone,
        ReadsPath: readsPath,
        ReadPath: readPathHandler(
            stateAliases,
            aliasFallbacks(stateAliases, aliases),
        ),
        SetModel: setModel,
        OpState: (run) =>
        {
            return OpState(run, aliases);
        },
        EntityViews: (state) =>
        {
            return EntityViews(state, aliases);
        },
        Random: drawRandom,
    };
}

/**
 * Picks the state shape a runtime runs on, from the runtime.state switch value.
 * @param {object} options createRuntime options: stateVersion, environment, stateAliases,
 *     rootAliases and componentDefaults.
 * @returns {object|null} null for v1 (the evaluator's own path), else the v2 state handlers.
 */
export function StateRuntime(options = {})
{
    const stateVersion = options.stateVersion ?? config.versions.legacy;

    requireVersion(stateVersion);

    return stateVersion === config.versions.legacy
        ? null
        : createV2(options);
}
