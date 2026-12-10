// Core flow ops: emit, random, schedule, cancel (engine/runtime/SPEC.md section 8.1).
import catalog from './coreOps.json' with { type: 'json' };
import { CoreMessage, PathText, WriteAt } from './coreOpState.js';
import { DrawRandom } from './stateV2.js';

const MESSAGES = catalog.settings.messages;

function emitOp(
    state,
    params,
    api,
)
{
    return api.emit(
        state,
        params.event,
        params.payload ?? {},
    );
}

function randomOp(
    state,
    params,
    api,
)
{
    if (params.min > params.max)
    {
        throw new Error(CoreMessage(MESSAGES.badRange, {
            op: api.op,
            value: params.min,
        }));
    }

    const draw = DrawRandom(state);
    const span = params.max - params.min + 1;
    const result = params.min + Math.floor(draw.value * span);

    if (!Number.isFinite(result))
    {
        throw new Error(CoreMessage(MESSAGES.notFinite, {
            op: api.op,
            path: PathText(params.path),
            value: result,
        }));
    }

    return WriteAt(
        draw.state,
        params.path,
        result,
        api.op,
    );
}

function needsTimerQueue(
    state,
    params,
    api,
)
{
    throw new Error(CoreMessage(MESSAGES.needsTimerQueue, { op: api.op }));
}

/**
 * The flow ops: each takes (state, params, api) and returns a new state.
 */
export const CoreFlowOps = {
    emit: emitOp,
    random: randomOp,
    schedule: needsTimerQueue,
    cancel: needsTimerQueue,
};
