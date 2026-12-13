import { EvaluateFormula } from '../../../engineAdapter.js';
import { CanStep, RecordRules, StartRuleSession } from '../ruleSimulation.js';
import config from './debug.json' with { type: 'json' };

/**
 * Keeps a bounded history and formula watches across draft and scenario changes.
 * @returns {object} A private debugger for one editor.
 */
export function DebugState()
{
    return {
        breaks: new Set(),
        watches: structuredClone(config.watches),
        history: [],
        session: null,
        frames: [],
    };
}

/**
 * Detaches a checkpoint, replacing intermediate steps from the same running fight.
 * @param {object} state Editor debugger.
 * @param {object} recording Card and normalized run.
 * @param {object} session Optional handle of an interactive run.
 */
export function Remember(
    state,
    recording,
    session = null,
)
{
    const latest = structuredClone(recording);
    if (session && session === state.lastRun)
    {
        state.history.shift();
    }
    state.lastRun = session;
    state.history.unshift(latest);
    state.history.splice(config.historyLimit);
}

/**
 * Read a formula at the current combat boundary without another event or condition roll.
 * @param {object} session Paused fight.
 * @param {object|number} expression Authored formula or literal.
 * @returns {number} Evaluated, floored number.
 */
export function Inspect(session, expression)
{
    const value = EvaluateFormula(expression, session.context());
    if (!Number.isFinite(value))
    {
        throw new Error(config.words.error);
    }
    return value;
}

/**
 * A broken watch must not interrupt combat.
 * @param {object} state Debugger at a queue boundary.
 * @returns {Array} Watched expressions and values.
 */
export function ReadWatches(state)
{
    return state.watches.map(expression =>
    {
        try
        {
            return { expression, value: Inspect(state.session, expression) };
        }
        catch (error)
        {
            return { expression, error: error.message };
        }
    });
}

/**
 * Discard only the running combat, retaining watches, breakpoints and prior captures.
 * @param {object} state Debugger to reset.
 */
export function ResetRun(state)
{
    state.session = null;
    state.lastRun = null;
    state.frames = [];
    state.pause = null;
}

function nextStep(state)
{
    const before = ReadWatches(state);
    const start = performance.now();
    const nodes = [];
    const step = state.session.next(nodes);
    const elapsed = performance.now() - start;
    state.frames.push({
        before,
        after: ReadWatches(state),
        elapsed,
        nodes,
        step,
    });
    return step;
}

/**
 * Execute real transactions until the next breakpoint, completion, or one event in step mode.
 * @param {object} state Debugger.
 * @param {object} request Card, scenario and stepping flag.
 * @returns {object} Replayable checkpoint containing only the events already dispatched.
 */
export function Advance(state, {
    card,
    settings,
    single = false,
    full = false,
})
{
    if (!state.session)
    {
        state.session = StartRuleSession(card, settings);
    }
    state.pause = null;
    while (!state.session.done())
    {
        const step = nextStep(state);
        const hit = step.decisions.find(row => row.fired > 0 && state.breaks.has(row.number));
        if (!full && (single || hit))
        {
            state.pause = hit?.number;
            break;
        }
    }
    const recording = state.session.record();
    Remember(
        state,
        recording,
        state.session,
    );
    return recording;
}

/**
 * The side panel runs to completion. Custom providers retain their original full-run API.
 * @param {object} state Current debugger.
 * @param {object} request Fresh inputs.
 * @returns {object} Unmodified replayable recording.
 */
export function TestScenario(state, { card, settings })
{
    ResetRun(state);
    if (CanStep(settings))
    {
        return Advance(state, {
            card,
            settings,
            full: true,
        });
    }
    const record = RecordRules(card, settings);
    Remember(state, record);
    return record;
}
