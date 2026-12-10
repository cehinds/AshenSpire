// The timer queue in runtime state v2: timers sorted by the step they fall due, then by id.
import config from './timeConfig.json' with { type: 'json' };

const FIELD = config.timersField;

function compareTimers(left, right)
{
    if (left.atTick !== right.atTick)
    {
        return left.atTick - right.atTick;
    }

    if (left.id === right.id)
    {
        return 0;
    }

    // Code-unit order, never locale order, so every host sorts ids the same way.
    return left.id < right.id
        ? -1
        : 1;
}

function timersOf(state)
{
    return state[FIELD] ?? [];
}

function withTimers(state, timers)
{
    return {
        ...state,
        [FIELD]: timers,
    };
}

/**
 * Adds a timer that falls due delay steps after the state's current step.
 * A timer with the same id is replaced, so scheduling again restarts it.
 * @param {object} state Runtime state v2 (not mutated).
 * @param {{id: string, delay: number, payload: object}} timer The timer to add.
 * @returns {object} New state.
 */
export function ScheduleTimer(state, timer)
{
    const kept = timersOf(state).filter((queued) =>
    {
        return queued.id !== timer.id;
    });
    const queued = {
        id: timer.id,
        atTick: state.time.tick + timer.delay,
        payload: timer.payload,
    };

    return withTimers(
        state,
        [...kept, queued].sort(compareTimers),
    );
}

/**
 * Removes the timer with this id; an unknown id leaves the state as it is.
 * @param {object} state Runtime state v2 (not mutated).
 * @param {string} id The timer id.
 * @returns {object} New state.
 */
export function CancelTimer(state, id)
{
    const timers = timersOf(state);
    const kept = timers.filter((queued) =>
    {
        return queued.id !== id;
    });

    return kept.length === timers.length
        ? state
        : withTimers(state, kept);
}

/**
 * Takes every timer due at or before the state's current step out of the queue.
 * @param {object} state Runtime state v2 (not mutated).
 * @returns {{state: object, due: object[]}} The state without them, and them in firing order.
 */
export function TakeDueTimers(state)
{
    const timers = timersOf(state);
    const now = state.time.tick;
    const due = timers.filter((queued) =>
    {
        return queued.atTick <= now;
    });

    if (due.length === 0)
    {
        return {
            state,
            due,
        };
    }

    const waiting = timers.filter((queued) =>
    {
        return queued.atTick > now;
    });

    return {
        state: withTimers(state, waiting),
        due: due.sort(compareTimers),
    };
}
