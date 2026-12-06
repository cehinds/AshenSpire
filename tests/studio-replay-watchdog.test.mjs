// A replay that plays longer than the start wait is given up on only after silence, never mid-play.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CreateReplayWatchdog } from '../tools/score-studio/studio/playDebug/replayWatchdog.js';

const START_MS = 100;
const PROGRESS_MS = 100;
const STEP_MS = 60;
const COMMANDS = 5;

function clock()
{
    let now = 0;
    const pending = new Map();
    let next = 1;
    return {
        timers: {
            set: (run, milliseconds) =>
            {
                pending.set(next, {
                    run,
                    due: now + milliseconds,
                });
                next += 1;
                return next - 1;
            },
            clear: (id) => pending.delete(id),
        },
        advance(milliseconds)
        {
            now += milliseconds;
            [...pending].filter(([, timer]) => timer.due <= now).forEach(([id, timer]) =>
            {
                pending.delete(id);
                timer.run();
            });
        },
    };
}

test('playback longer than the start wait is not given up on while commands play', () =>
{
    const time = clock();
    let gaveUp = 0;
    const watchdog = CreateReplayWatchdog({
        startMs: START_MS,
        progressMs: PROGRESS_MS,
        onGiveUp: () =>
        {
            gaveUp += 1;
        },
        timers: time.timers,
    });
    watchdog.Progress();
    for (let command = 0; command < COMMANDS; command += 1)
    {
        time.advance(STEP_MS);
        watchdog.Progress();
    }
    assert.equal(
        gaveUp,
        0,
        'STEP_MS x COMMANDS is longer than the start wait, yet nothing gave up',
    );
    time.advance(PROGRESS_MS);
    assert.equal(gaveUp, 1, 'only silence gives up');
});

test('the start wait is replaced once the fight shows', () =>
{
    const time = clock();
    let noGame = 0;
    const watchdog = CreateReplayWatchdog({
        startMs: START_MS,
        progressMs: PROGRESS_MS,
        onGiveUp: () => undefined,
        timers: time.timers,
    });
    watchdog.WaitForFight(() =>
    {
        noGame += 1;
    });
    watchdog.Progress();
    time.advance(START_MS);
    assert.equal(noGame, 0, 'the start timer was cleared when playback began');
});
