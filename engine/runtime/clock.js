// The fixed-step clock behind runtime.time tick (ADR-003; engine/runtime/SPEC.md section 3).
import config from './timeConfig.json' with { type: 'json' };
import { CoreMessage } from './coreOpState.js';
import { TakeNextDueTimer } from './timerQueue.js';

const MODES = config.modes;
const KEYS = config.handlerKeys;
const MESSAGES = config.messages;
const KNOWN_MODES = [
    MODES.turns,
    MODES.tick,
];

function fail(template, values)
{
    throw new Error(CoreMessage(template, values));
}

function requireMode(mode)
{
    if (KNOWN_MODES.includes(mode))
    {
        return;
    }

    fail(MESSAGES.unknownMode, {
        value: mode,
        expected: KNOWN_MODES.join(),
    });
}

function isWholeAtLeast(value, least)
{
    return Number.isInteger(value) && value >= least;
}

function requireDtMs(mode, dtMs)
{
    if (mode !== MODES.tick || isWholeAtLeast(dtMs, config.minDtMs))
    {
        return;
    }

    fail(MESSAGES.badDtMs, {
        value: dtMs,
        expected: config.minDtMs,
    });
}

function requireTickable(settings, steps)
{
    if (settings.mode !== MODES.tick)
    {
        fail(MESSAGES.needsTickMode, {
            value: settings.mode,
            expected: MODES.tick,
        });
    }

    if (!settings.generic)
    {
        fail(MESSAGES.needsV2, {});
    }

    if (!isWholeAtLeast(steps, 0))
    {
        fail(MESSAGES.badSteps, { value: steps });
    }
}

function withTime(state, time)
{
    return {
        ...state,
        time: {
            ...state.time,
            ...time,
        },
    };
}

function fireDueTimers(hooks, rt)
{
    let taken = TakeNextDueTimer(rt.state);

    while (taken.timer !== null)
    {
        rt.state = taken.state;
        hooks.dispatch(
            rt,
            KEYS.timerPrefix + taken.timer.id,
            structuredClone(taken.timer.payload),
        );
        taken = TakeNextDueTimer(rt.state);
    }
}

function advanceOneStep(hooks, rt)
{
    const tick = rt.state.time.tick + 1;

    rt.state = withTime(rt.state, { tick });
    hooks.dispatch(
        rt,
        KEYS.tick,
        { tick },
    );
    fireDueTimers(hooks, rt);
}

function runTicks(
    hooks,
    settings,
    state,
    steps,
)
{
    requireTickable(settings, steps);

    const rt = hooks.start(state);

    rt.state = withTime(rt.state, { dtMs: settings.dtMs });

    for (let stepIndex = 0; stepIndex < steps; stepIndex += 1)
    {
        advanceOneStep(hooks, rt);
    }

    return {
        state: hooks.finish(rt.state),
        events: rt.events,
    };
}

/**
 * Builds the clock a runtime's tick entry point runs on.
 * @param {object} options createRuntime options: time (the runtime.time value, default turns)
 *     and dtMs (the game's step length in whole milliseconds, needed for tick).
 * @param {object} hooks start(state) -> run, finish(state) -> state, dispatch(run, key,
 *     payload) and generic (true on runtime.state v2).
 * @returns {{Tick: Function}} Tick(state, steps) -> { state, events }.
 */
export function Clock(options, hooks)
{
    const settings = {
        mode: options.time ?? MODES.turns,
        dtMs: options.dtMs,
        generic: hooks.generic,
    };

    requireMode(settings.mode);
    requireDtMs(settings.mode, settings.dtMs);

    return {
        Tick: (state, steps) =>
        {
            return runTicks(
                hooks,
                settings,
                state,
                steps,
            );
        },
    };
}
