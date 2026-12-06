// The Pause, Step and Run state of the Studio debugger: which commands run, which are held.
// It holds no page state and draws nothing, so the bridge and the tests share it.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';

const { modes, gate } = protocol;
const NO_PERMITS = 0;
const ONE_PERMIT = 1;
const FIRST_HELD = 0;
const ONE_ENTRY = 1;

/** The verdicts Decide gives a command. */
export const Verdict = Object.freeze({
    run: 'run',
    stepped: 'stepped',
    hold: 'hold',
});

/** A gate that starts running. */
export function CreateGate()
{
    const state = {
        mode: modes.running,
        permits: NO_PERMITS,
        held: [],
    };
    const ungated = new Set(gate.ungatedIntents);
    let nextId = ONE_PERMIT;

    return {
        /** What to do with a command: run it, run it as a step, or hold it. */
        Decide(intent, isRelease = false)
        {
            if (isRelease)
            {
                return Verdict.stepped;
            }
            if (state.mode === modes.running || ungated.has(intent.type))
            {
                return Verdict.run;
            }
            if (state.permits > NO_PERMITS)
            {
                state.permits -= ONE_PERMIT;
                return Verdict.stepped;
            }
            return Verdict.hold;
        },

        /** Remembers a held command in order; returns it with its id. */
        Hold(entry)
        {
            const held = {
                ...entry,
                id: nextId,
            };
            nextId += ONE_PERMIT;
            state.held.push(held);
            return held;
        },

        Pause()
        {
            state.mode = modes.paused;
        },

        /** Resumes; returns the held commands, oldest first, for the caller to play. */
        Run()
        {
            const released = state.held;
            state.mode = modes.running;
            state.permits = NO_PERMITS;
            state.held = [];
            return released;
        },

        /**
         * Returns the oldest held command, which the caller plays under its own release token.
         * With nothing held it allows the next command instead.
         */
        Step()
        {
            if (state.mode !== modes.paused)
            {
                return null;
            }
            const released = state.held.splice(FIRST_HELD, ONE_ENTRY)[FIRST_HELD] ?? null;
            if (!released)
            {
                state.permits = ONE_PERMIT;
            }
            return released;
        },

        /** Removes and returns the held commands for which `matches(entry)` is true. */
        Drop(matches)
        {
            const dropped = state.held.filter(matches);
            state.held = state.held.filter((entry) => !matches(entry));
            return dropped;
        },

        /** The state Studio shows: { mode, permits, held }. */
        Snapshot()
        {
            return {
                mode: state.mode,
                permits: state.permits,
                held: state.held.length,
            };
        },
    };
}
