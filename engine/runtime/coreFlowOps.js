// Core flow ops: emit, random, schedule, cancel (engine/runtime/SPEC.md section 8.1).
import catalog from './coreOps.json' with { type: 'json' };
import timeConfig from './timeConfig.json' with { type: 'json' };
import { CoreMessage, PathText, WriteAt } from './coreOpState.js';
import { DrawRandom } from './stateV2.js';
import { CancelTimer, ScheduleTimer } from './timerQueue.js';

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

function scheduleOp(
    state,
    params,
    api,
)
{
    if (params.delay < timeConfig.minDelay)
    {
        throw new Error(CoreMessage(timeConfig.messages.badDelay, {
            op: api.op,
            value: params.delay,
            expected: timeConfig.minDelay,
        }));
    }

    return ScheduleTimer(state, {
        id: params.id,
        delay: params.delay,
        payload: params.payload ?? {},
    });
}

function cancelOp(state, params)
{
    return CancelTimer(state, params.id);
}

/**
 * The flow ops: each takes (state, params, api) and returns a new state.
 */
export const CoreFlowOps = {
    emit: emitOp,
    random: randomOp,
    schedule: scheduleOp,
    cancel: cancelOp,
};
