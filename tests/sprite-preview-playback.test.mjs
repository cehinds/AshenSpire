import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import fixture from './fixtures/sprite-preview-playback.json' with { type: 'json' };
import {
    CreateSpritePreviewPlayback,
} from '../tools/score-studio/studio/workspace/sprites/spritePreviewPlayback.js';

const config = JSON.parse(
    readFileSync(new URL(fixture.configPath, import.meta.url), fixture.encoding),
);

function harness()
{
    let clock = fixture.zero;
    let acquired = fixture.zero;
    let released = fixture.zero;
    let listener = null;
    let acquireOverride = null;
    let timerError = null;
    let cancelError = null;
    const timers = new Map();
    const callbacks = [];
    const advances = [];
    const context = { identity: fixture.context };
    let input = {
        playing: true,
        key: fixture.key,
        frameIndex: fixture.zero,
        durations: [...fixture.durations],
        speed: fixture.speed,
        acquire()
        {
            acquired++;
            return acquireOverride ? acquireOverride() : {
                context,
                release()
                {
                    released++;
                },
            };
        },
    };
    const model = CreateSpritePreviewPlayback({
        now: () => clock,
        setTimer(callback, wait)
        {
            if (timerError)
            {
                throw timerError;
            }
            const timer = {};
            timers.set(timer, { callback, due: clock + wait });
            callbacks.push(callback);
            return timer;
        },
        clearTimer(timer)
        {
            timers.delete(timer);
            if (cancelError)
            {
                throw cancelError;
            }
        },
        onAdvance(frameIndex)
        {
            advances.push(frameIndex);
            input = { ...input, frameIndex };
            if (listener)
            {
                listener(frameIndex);
                return;
            }
            model.sync(input);
        },
    });
    return {
        model,
        timers,
        callbacks,
        advances,
        context,
        sync(patch = {})
        {
            input = { ...input, ...patch };
            model.sync(input);
        },
        setClock(value)
        {
            clock = value;
        },
        fire()
        {
            const [timer, scheduled] = [...timers][fixture.zero];
            timers.delete(timer);
            clock = scheduled.due;
            scheduled.callback();
        },
        listen(callback)
        {
            listener = callback;
        },
        acquireWith(callback)
        {
            acquireOverride = callback;
        },
        failTimer(error)
        {
            timerError = error;
        },
        failCancel(error)
        {
            cancelError = error;
        },
        get acquired()
        {
            return acquired;
        },
        get released()
        {
            return released;
        },
    };
}

test(fixture.redrawTitle, () =>
{
    const preview = harness();
    preview.sync();
    const callback = preview.callbacks[fixture.zero];
    preview.setClock(fixture.half);
    preview.sync({ zoom: fixture.two });
    preview.sync({ width: fixture.later });
    preview.sync({ sourceStatus: fixture.pendingStatus });
    preview.sync({ sourceStatus: fixture.readyStatus, durations: [...fixture.durations] });
    preview.sync({ sourceStatus: fixture.pendingStatus, durations: [] });
    assert.equal(preview.model.state.deadline, fixture.firstDeadline);
    assert.equal(preview.model.state.startedAt, fixture.zero);
    assert.equal(preview.model.state.elapsed, fixture.half);
    assert.equal(preview.callbacks[fixture.zero], callback);
    assert.equal(preview.callbacks.length, fixture.one);
    assert.equal(preview.acquired, fixture.one);
    assert.equal(preview.released, fixture.zero);
    assert.equal(preview.model.context, preview.context);
    preview.model.dispose();
});

test(fixture.advanceTitle, () =>
{
    const preview = harness();
    preview.sync();
    preview.fire();
    assert.deepEqual(preview.advances, [fixture.one]);
    assert.equal(preview.model.state.frameIndex, fixture.one);
    assert.equal(preview.model.state.deadline, fixture.secondDeadline);
    assert.equal(preview.model.context, preview.context);
    assert.equal(preview.timers.size, fixture.one);
    assert.equal(preview.acquired, fixture.one);
    preview.fire();
    assert.deepEqual(preview.advances, [fixture.one, fixture.two]);
    assert.equal(preview.timers.size, fixture.one);
    assert.equal(preview.acquired, fixture.one);
    preview.model.dispose();
    assert.equal(preview.released, fixture.one);
});

test(fixture.seekTitle, () =>
{
    const preview = harness();
    preview.sync();
    preview.setClock(fixture.half);
    preview.sync({ key: fixture.seekKey });
    assert.equal(preview.model.state.startedAt, fixture.half);
    assert.equal(preview.model.state.deadline, fixture.half + fixture.firstDeadline);
    assert.equal(preview.acquired, fixture.two);
    assert.equal(preview.released, fixture.one);
    preview.sync({ key: fixture.profileKey });
    preview.sync({ key: fixture.classKey });
    assert.equal(preview.acquired - preview.released, fixture.one);
    assert.equal(preview.timers.size, fixture.one);
    preview.model.dispose();
    assert.equal(preview.acquired, preview.released);
});

test(fixture.speedTitle, () =>
{
    const preview = harness();
    preview.sync();
    const stale = preview.callbacks[fixture.zero];
    preview.setClock(fixture.half);
    preview.sync({ speed: fixture.fasterSpeed });
    assert.equal(preview.model.state.deadline, fixture.fasterDeadline);
    assert.equal(preview.model.state.startedAt, fixture.quarter);
    preview.sync({ sourceStatus: fixture.readyStatus });
    assert.equal(preview.model.state.deadline, fixture.fasterDeadline);
    stale();
    assert.equal(preview.advances.length, fixture.zero);
    preview.fire();
    assert.equal(preview.model.state.deadline, fixture.fasterSecondDeadline);
    assert.equal(preview.acquired, fixture.one);
    assert.equal(preview.model.context, preview.context);
    assert.equal(preview.timers.size, fixture.one);
    preview.model.dispose();
});

test(fixture.waitingTitle, () =>
{
    const preview = harness();
    preview.acquireWith(() => undefined);
    preview.sync();
    assert.equal(preview.model.state.playing, false);
    assert.equal(preview.model.context, null);
    assert.equal(preview.timers.size, fixture.zero);
    preview.setClock(fixture.half);
    preview.acquireWith(() => ({
        context: preview.context,
        release()
        {},
    }));
    preview.sync();
    assert.equal(preview.model.state.playing, true);
    assert.equal(preview.model.state.startedAt, fixture.half);
    assert.equal(preview.model.state.deadline, fixture.half + fixture.firstDeadline);
    assert.equal(preview.acquired, fixture.two);
    preview.model.dispose();
});

test(fixture.genericTitle, () =>
{
    const preview = harness();
    preview.acquireWith(() => null);
    preview.sync();
    preview.fire();
    assert.equal(preview.model.context, null);
    assert.deepEqual(preview.advances, [fixture.one]);
    assert.equal(preview.timers.size, fixture.one);
    preview.model.dispose();
});

test(fixture.stopTitle, () =>
{
    const preview = harness();
    preview.sync();
    const stale = preview.callbacks[fixture.zero];
    preview.sync({ playing: false });
    preview.model.stop();
    preview.model.dispose();
    preview.model.dispose();
    preview.setClock(fixture.later);
    stale();
    preview.sync({ playing: true });
    assert.equal(preview.released, fixture.one);
    assert.equal(preview.acquired, fixture.one);
    assert.equal(preview.advances.length, fixture.zero);
    assert.equal(preview.timers.size, fixture.zero);
    assert.equal(preview.model.state.playing, false);
});

test(fixture.throwTitle, () =>
{
    const preview = harness();
    const failure = Error(fixture.failure);
    let released = fixture.zero;
    preview.acquireWith(() => ({
        context: preview.context,
        release()
        {
            released++;
            throw Error(fixture.cleanupFailure);
        },
    }));
    preview.listen(() =>
    {
        throw failure;
    });
    preview.sync();
    assert.throws(() => preview.fire(), error => error === failure);
    assert.equal(released, fixture.one);
    assert.equal(preview.timers.size, fixture.zero);
    assert.equal(preview.model.context, null);
    preview.model.dispose();
    assert.equal(released, fixture.one);
});

test(fixture.acquireTitle, () =>
{
    const preview = harness();
    const failure = Error(fixture.failure);
    preview.acquireWith(() =>
    {
        throw failure;
    });
    assert.throws(() => preview.sync(), error => error === failure);
    assert.equal(preview.timers.size, fixture.zero);
    assert.equal(preview.model.context, null);
    preview.acquireWith(() => null);
    preview.sync();
    assert.equal(preview.model.state.playing, true);
    preview.model.dispose();
});

test(fixture.reentryTitle, () =>
{
    for (const close of [preview => preview.model.stop(), preview => preview.model.dispose()])
    {
        const preview = harness();
        preview.sync();
        preview.listen(() => close(preview));
        preview.fire();
        assert.equal(preview.released, fixture.one);
        assert.equal(preview.timers.size, fixture.zero);
    }
    const preview = harness();
    preview.sync();
    preview.listen(() => preview.sync({ key: fixture.seekKey }));
    preview.fire();
    assert.equal(preview.acquired, fixture.two);
    assert.equal(preview.released, fixture.one);
    assert.equal(preview.timers.size, fixture.one);
    preview.model.dispose();
});

test(fixture.timerTitle, () =>
{
    const preview = harness();
    const failure = Error(fixture.failure);
    preview.failTimer(failure);
    assert.throws(() => preview.sync(), error => error === failure);
    assert.equal(preview.released, fixture.one);
    assert.equal(preview.model.context, null);
    assert.equal(preview.timers.size, fixture.zero);
    preview.model.dispose();
});

test(fixture.floorTitle, () =>
{
    const preview = harness();
    preview.sync({ durations: [fixture.one, fixture.zero] });
    assert.equal(preview.model.state.deadline, fixture.one);
    preview.fire();
    assert.equal(
        preview.model.state.deadline,
        fixture.one + config.limits.defaultFrameMs,
    );
    preview.model.dispose();
});

test(fixture.fractionalTitle, () =>
{
    const preview = harness();
    preview.sync({ durations: fixture.nativeIntervals });
    for (const boundary of fixture.nativeBoundaries)
    {
        assert.ok(Math.abs(preview.model.state.deadline - boundary) < fixture.epsilon);
        preview.fire();
    }
    assert.equal(preview.model.state.startedAt, fixture.nativeTotal);
    preview.model.dispose();
});

test(fixture.speedReentryTitle, () =>
{
    const preview = harness();
    preview.sync();
    preview.listen(() => preview.sync({ speed: fixture.fasterSpeed }));
    preview.fire();
    assert.equal(preview.model.state.deadline, fixture.firstDeadline + fixture.firstDeadline);
    assert.equal(preview.timers.size, fixture.one);
    assert.equal(preview.acquired, fixture.one);
    preview.model.dispose();
});

test(fixture.acquireCloseTitle, () =>
{
    const preview = harness();
    let released = fixture.zero;
    preview.acquireWith(() =>
    {
        preview.model.dispose();
        return {
            context: preview.context,
            release()
            {
                released++;
            },
        };
    });
    preview.sync();
    assert.equal(preview.model.state.playing, false);
    assert.equal(preview.timers.size, fixture.zero);
    assert.equal(released, fixture.one);
});

test(fixture.releaseReentryTitle, () =>
{
    const preview = harness();
    let released = fixture.zero;
    preview.acquireWith(() => ({
        context: preview.context,
        release()
        {
            released++;
            if (released === fixture.one)
            {
                preview.sync({ key: fixture.seekKey });
            }
        },
    }));
    preview.sync();
    const stale = preview.callbacks[fixture.zero];
    preview.sync({ key: fixture.profileKey });
    assert.equal(preview.model.state.key, fixture.seekKey);
    assert.equal(preview.acquired, fixture.two);
    assert.equal(released, fixture.one);
    assert.equal(preview.timers.size, fixture.one);
    stale();
    assert.equal(preview.advances.length, fixture.zero);
    preview.model.dispose();
    assert.equal(released, fixture.two);
});

test(fixture.releaseDisposeTitle, () =>
{
    const preview = harness();
    let released = fixture.zero;
    preview.acquireWith(() => ({
        context: preview.context,
        release()
        {
            released++;
            preview.model.dispose();
        },
    }));
    preview.sync();
    preview.sync({ key: fixture.seekKey });
    assert.equal(preview.acquired, fixture.one);
    assert.equal(released, fixture.one);
    assert.equal(preview.timers.size, fixture.zero);
    assert.equal(preview.model.state.playing, false);
});

test(fixture.cancelTitle, () =>
{
    const preview = harness();
    const failure = Error(fixture.failure);
    let released = fixture.zero;
    preview.acquireWith(() => ({
        context: preview.context,
        release()
        {
            released++;
            throw Error(fixture.cleanupFailure);
        },
    }));
    preview.sync();
    const stale = preview.callbacks[fixture.zero];
    preview.failCancel(failure);
    assert.throws(() => preview.model.stop(), error => error === failure);
    stale();
    assert.equal(preview.advances.length, fixture.zero);
    assert.equal(released, fixture.one);
    assert.equal(preview.model.context, null);
    preview.model.dispose();
});

test(fixture.acquireReentryTitle, () =>
{
    const preview = harness();
    let released = fixture.zero;
    preview.acquireWith(() =>
    {
        preview.acquireWith(() => null);
        preview.sync({ key: fixture.seekKey });
        return {
            context: preview.context,
            release()
            {
                released++;
            },
        };
    });
    preview.sync();
    assert.equal(preview.model.state.key, fixture.seekKey);
    assert.equal(preview.model.context, null);
    assert.equal(released, fixture.one);
    assert.equal(preview.acquired, fixture.two);
    assert.equal(preview.timers.size, fixture.one);
    preview.model.dispose();
});
