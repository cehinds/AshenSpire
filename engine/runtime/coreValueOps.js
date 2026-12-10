// Core value ops: set, add, sub, mul, clamp (engine/runtime/SPEC.md section 8.1).
import catalog from './coreOps.json' with { type: 'json' };
import { CoreMessage, PathText, ReadAt, WriteAt } from './coreOpState.js';

const MESSAGES = catalog.settings.messages;

function readNumber(
    state,
    keys,
    op,
)
{
    const found = ReadAt(state, keys);
    const current = found === undefined
        ? 0
        : found;

    if (Number.isFinite(current))
    {
        return current;
    }

    throw new Error(CoreMessage(MESSAGES.notNumber, {
        op,
        path: PathText(keys),
        value: JSON.stringify(current),
    }));
}

function writeNumber(
    state,
    keys,
    next,
    op,
)
{
    if (!Number.isFinite(next))
    {
        throw new Error(CoreMessage(MESSAGES.notFinite, {
            op,
            path: PathText(keys),
            value: next,
        }));
    }

    return WriteAt(
        state,
        keys,
        next,
        op,
    );
}

function arithmeticOp(combine)
{
    return (
        state,
        params,
        api,
    ) =>
    {
        const current = readNumber(
            state,
            params.path,
            api.op,
        );

        return writeNumber(
            state,
            params.path,
            combine(current, params),
            api.op,
        );
    };
}

function checkBounds(params, op)
{
    if (params.min === undefined && params.max === undefined)
    {
        throw new Error(CoreMessage(MESSAGES.clampNeedsBound, { op }));
    }

    if (params.min > params.max)
    {
        throw new Error(CoreMessage(MESSAGES.badRange, {
            op,
            value: params.min,
        }));
    }
}

function setOp(
    state,
    params,
    api,
)
{
    return WriteAt(
        state,
        params.path,
        params.value,
        api.op,
    );
}

function clampOp(
    state,
    params,
    api,
)
{
    checkBounds(params, api.op);

    const current = readNumber(
        state,
        params.path,
        api.op,
    );
    const floor = params.min ?? -Infinity;
    const ceiling = params.max ?? Infinity;

    return writeNumber(
        state,
        params.path,
        Math.min(ceiling, Math.max(floor, current)),
        api.op,
    );
}

/**
 * The value ops: each takes (state, params, api) and returns a new state.
 */
export const CoreValueOps = {
    set: setOp,
    add: arithmeticOp((current, params) =>
    {
        return current + params.amount;
    }),
    sub: arithmeticOp((current, params) =>
    {
        return current - params.amount;
    }),
    mul: arithmeticOp((current, params) =>
    {
        return current * params.factor;
    }),
    clamp: clampOp,
};
