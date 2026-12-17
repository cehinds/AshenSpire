// Runs a core op step: checks it against coreOps.json, resolves its params, applies the op.
import catalog from './coreOps.json' with { type: 'json' };
import stateConfig from './stateConfig.json' with { type: 'json' };
import { CoreOps } from './coreOps.js';
import { CoreMessage, PathText } from './coreOpState.js';

const SETTINGS = catalog.settings;
const MESSAGES = SETTINGS.messages;

function isString(value)
{
    return typeof value === SETTINGS.typeName.string;
}

function isRecord(value)
{
    return value !== null
        && typeof value === SETTINGS.typeName.object
        && !Array.isArray(value);
}

function isStringList(value)
{
    return Array.isArray(value) && value.every(isString);
}

const PARAM_CHECKS = {
    value: Number.isFinite,
    integer: Number.isInteger,
    string: isString,
    object: isRecord,
    stringList: isStringList,
    any: () =>
    {
        return true;
    },
};

function fail(template, values)
{
    throw new Error(CoreMessage(template, values));
}

function knownType(type)
{
    return type === SETTINGS.pathType || Object.hasOwn(PARAM_CHECKS, type);
}

function checkCatalog()
{
    const declared = Object.keys(catalog.ops);
    const implemented = Object.keys(CoreOps);
    const names = [...new Set([...declared, ...implemented])];
    const mismatch = names.find((name) =>
    {
        const params = Object.values(catalog.ops[name]?.params ?? {});

        return !declared.includes(name)
            || !implemented.includes(name)
            || !params.every((param) =>
            {
                return knownType(param.type);
            });
    });

    if (mismatch !== undefined)
    {
        fail(MESSAGES.implementationMismatch, { op: mismatch });
    }
}

function resolveKey(context, key)
{
    if (!key.startsWith(SETTINGS.variablePrefix))
    {
        return key;
    }

    const resolved = context.hooks.resolveValue(
        context.rt,
        context.scope,
        key,
    );

    if (isString(resolved) || Number.isInteger(resolved))
    {
        return String(resolved);
    }

    return fail(MESSAGES.badPathKey, {
        op: context.op,
        value: key,
    });
}

function checkPath(context, keys)
{
    const path = PathText(keys);
    const op = context.op;

    if (keys.some((key) => key.length === 0))
    {
        fail(MESSAGES.badPathKey, {
            op,
            value: path,
        });
    }

    if (!SETTINGS.pathRoots.includes(keys[0]))
    {
        fail(MESSAGES.badPathRoot, {
            op,
            path,
            value: SETTINGS.pathRoots.join(SETTINGS.pathListSeparator),
        });
    }

    if (keys.length < SETTINGS.minPathKeys)
    {
        fail(MESSAGES.shortPath, {
            op,
            path,
        });
    }
}

function checkEntity(context, keys)
{
    const entities = context.rt.state.entities;

    if (keys[0] !== SETTINGS.entityRoot || Object.hasOwn(entities, keys[1]))
    {
        return;
    }

    fail(MESSAGES.unknownEntity, {
        op: context.op,
        value: keys[1],
    });
}

function resolvePath(
    context,
    name,
    raw,
)
{
    if (!isString(raw))
    {
        fail(MESSAGES.badParam, {
            op: context.op,
            param: name,
            type: SETTINGS.pathType,
        });
    }

    const keys = raw.split(stateConfig.pathSeparator).map((key) =>
    {
        return resolveKey(context, key);
    });

    checkPath(context, keys);
    checkEntity(context, keys);

    return keys;
}

function resolveValue(
    context,
    name,
    raw,
    type,
)
{
    const resolved = structuredClone(context.hooks.resolveValue(
        context.rt,
        context.scope,
        raw,
    ));

    if (!PARAM_CHECKS[type](resolved))
    {
        fail(MESSAGES.badParam, {
            op: context.op,
            param: name,
            type,
        });
    }

    return resolved;
}

function checkGiven(
    context,
    given,
    declared,
)
{
    const unknown = Object.keys(given).find((name) =>
    {
        return !Object.hasOwn(declared, name);
    });

    if (unknown !== undefined)
    {
        fail(MESSAGES.unknownParam, {
            op: context.op,
            param: unknown,
        });
    }
}

function resolveParam(
    context,
    name,
    raw,
    param,
)
{
    if (raw === undefined && param.required)
    {
        fail(MESSAGES.missingParam, {
            op: context.op,
            param: name,
        });
    }

    if (raw === undefined)
    {
        return undefined;
    }

    return param.type === SETTINGS.pathType
        ? resolvePath(
            context,
            name,
            raw,
        )
        : resolveValue(
            context,
            name,
            raw,
            param.type,
        );
}

function resolveParams(context, step)
{
    const { op, ...given } = step;
    const declared = catalog.ops[op].params;

    checkGiven(
        context,
        given,
        declared,
    );

    const resolved = Object.entries(declared).map(([name, param]) =>
    {
        return [
            name,
            resolveParam(
                context,
                name,
                given[name],
                param,
            ),
        ];
    });

    return Object.fromEntries(resolved);
}

function opApi(context)
{
    const {
        rt,
        hooks,
        op,
    } = context;

    return {
        op,
        componentDefaults: hooks.componentDefaults,
        emit: (
            state,
            event,
            payload,
        ) =>
        {
            rt.state = state;
            hooks.dispatch(
                rt,
                event,
                payload,
            );

            return rt.state;
        },
    };
}

function runStep(
    hooks,
    rt,
    scope,
    step,
)
{
    const op = step.op;

    if (!Object.hasOwn(catalog.ops, op))
    {
        fail(MESSAGES.unknownOp, { op });
    }

    if (!hooks.generic)
    {
        fail(MESSAGES.needsV2, { op });
    }

    const context = {
        hooks,
        rt,
        scope,
        op,
    };
    const params = resolveParams(context, step);

    rt.state = CoreOps[op](
        rt.state,
        params,
        opApi(context),
    );
}

/**
 * Builds the core op runner a runtime hands op steps that ops.json does not list.
 * @param {object} hooks resolveValue(rt, scope, node), dispatch(rt, name, payload), generic
 *     (true on runtime.state v2) and componentDefaults.
 * @returns {{Run: Function}} Run(rt, scope, step) applies the step to rt.state.
 */
export function CoreOpRunner(hooks)
{
    checkCatalog();

    return {
        Run: (
            rt,
            scope,
            step,
        ) =>
        {
            runStep(
                hooks,
                rt,
                scope,
                step,
            );
        },
    };
}
