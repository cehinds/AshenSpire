// The runtime.state switch for the mechanics runtime: v1 keeps evaluator.mjs as it was,
// v2 starts, reads, writes and checks the generic state (engine/runtime/SPEC.md section 1).
import config from './stateConfig.json' with { type: 'json' };
import { ChecksState, CreateStateV2, StateMessage, ValidateStateV2 } from './stateV2.js';
import { ReadPath, SetRecordPath } from './statePaths.js';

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

    if (Object.hasOwn(context.aliases, field))
    {
        const aliasKeys = context.aliases[field].split(config.pathSeparator);

        return ReadPath(entity, aliasKeys.concat(rest));
    }

    return ReadPath(entity.components, keys);
}

function readVariable(context, keys)
{
    const { state, vars } = context;
    let cursor = vars[keys[0]];

    for (let index = 1; index < keys.length; index++)
    {
        if (cursor == null)
        {
            return undefined;
        }

        if (isEntityRef(state, cursor))
        {
            const entity = state.entities[cursor];

            return readEntity(
                context,
                entity,
                keys.slice(index),
            );
        }

        cursor = cursor[keys[index]];
    }

    return cursor;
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

function readPathHandler(aliases)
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

function createV2(options)
{
    const componentDefaults = options.componentDefaults ?? {};
    const check = stateChecker(options.environment);

    return {
        StartState: (state) =>
        {
            return check(startState(state, componentDefaults));
        },
        FinishState: check,
        DetachValue: structuredClone,
        ReadsPath: readsPath,
        ReadPath: readPathHandler(options.stateAliases ?? {}),
        SetModel: setModel,
    };
}

/**
 * Picks the state shape a runtime runs on, from the runtime.state switch value.
 * @param {object} options createRuntime options: stateVersion, environment, stateAliases and
 *     componentDefaults.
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
