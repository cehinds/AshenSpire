import config from './spriteStudioConfig.json' with { type: 'json' };

const ZERO = config.defaults.frameIndex;
const ONE = config.defaults.speed;

function frameDuration(session)
{
    const nativeDuration = Number(session.durations[session.frameIndex]);
    const duration = Number.isFinite(nativeDuration) && nativeDuration > ZERO
        ? nativeDuration
        : config.limits.defaultFrameMs;
    return duration / session.speed;
}

/**
 * Owns one preview lease and frame deadline independently of pane redraws.
 * @param {object} options Clock, timer and frame notification adapters.
 * @returns {object} Playback synchronization, ownership and observation methods.
 */
export function CreateSpritePreviewPlayback({
    now = () => performance.now(),
    setTimer = setTimeout,
    clearTimer = clearTimeout,
    onAdvance,
})
{
    let active = null;
    let disposed = false;
    let generation = {};

    function cancelTimer(session)
    {
        const timer = session.timer;
        session.timer = null;
        session.token = null;
        if (timer !== null)
        {
            clearTimer(timer);
        }
    }

    function release(session)
    {
        if (active === session)
        {
            active = null;
        }
        const lease = session.lease;
        session.lease = null;
        let failure = null;
        try
        {
            cancelTimer(session);
        }
        catch (error)
        {
            failure = error;
        }
        try
        {
            lease?.release();
        }
        catch (error)
        {
            failure ??= error;
        }
        if (failure)
        {
            throw failure;
        }
    }

    function fail(session, error)
    {
        try
        {
            release(session);
        }
        catch
        {
            // A cleanup failure must not replace the initiating callback error.
        }
        throw error;
    }

    function schedule(session)
    {
        const token = {};
        session.token = token;
        session.timer = setTimer(
            () => advance(session, token),
            Math.max(ZERO, session.deadline - now()),
        );
    }

    function advance(session, token)
    {
        if (disposed || active !== session || session.token !== token)
        {
            return;
        }
        session.timer = null;
        session.token = null;
        session.frameIndex = (session.frameIndex + ONE) % session.durations.length;
        session.startedAt = now();
        session.duration = frameDuration(session);
        session.deadline = session.startedAt + session.duration;
        try
        {
            onAdvance(session.frameIndex);
            if (active === session && !disposed && session.token === null)
            {
                schedule(session);
            }
        }
        catch (error)
        {
            fail(session, error);
        }
    }

    function changeSpeed(session, speed)
    {
        if (session.speed === speed)
        {
            return;
        }
        const changedAt = now();
        const remaining = Math.max(ZERO, session.deadline - changedAt) / session.duration;
        session.speed = speed;
        session.duration = frameDuration(session);
        session.deadline = changedAt + remaining * session.duration;
        session.startedAt = session.deadline - session.duration;
        cancelTimer(session);
        schedule(session);
    }

    function stop()
    {
        const intent = {};
        generation = intent;
        if (active)
        {
            release(active);
        }
        return intent;
    }

    function start({ key, frameIndex, durations, speed, acquire })
    {
        const intent = generation;
        const lease = acquire();
        if (disposed || generation !== intent)
        {
            lease?.release();
            return;
        }
        if (lease === undefined)
        {
            return;
        }
        const session = {
            key,
            frameIndex,
            durations: [...durations],
            speed,
            lease,
            context: lease?.context ?? null,
            startedAt: now(),
            timer: null,
            token: null,
        };
        active = session;
        try
        {
            session.duration = frameDuration(session);
            session.deadline = session.startedAt + session.duration;
            schedule(session);
        }
        catch (error)
        {
            fail(session, error);
        }
    }

    function sync(input)
    {
        if (disposed)
        {
            return;
        }
        if (!input.playing)
        {
            stop();
            return;
        }
        const requestedSpeed = Number(input.speed);
        const speed = Number.isFinite(requestedSpeed) && requestedSpeed > ZERO
            ? requestedSpeed
            : ONE;
        if (active?.key === input.key)
        {
            const session = active;
            try
            {
                changeSpeed(session, speed);
            }
            catch (error)
            {
                fail(session, error);
            }
            return;
        }
        if (input.durations.length <= ONE)
        {
            stop();
            return;
        }
        const intent = stop();
        if (disposed || generation !== intent)
        {
            return;
        }
        start({ ...input, speed });
    }

    return {
        sync,
        stop,
        dispose()
        {
            disposed = true;
            stop();
        },
        get context()
        {
            return active?.context ?? null;
        },
        get state()
        {
            return {
                playing: active !== null,
                key: active?.key ?? null,
                frameIndex: active?.frameIndex ?? ZERO,
                deadline: active?.deadline ?? null,
                startedAt: active?.startedAt ?? null,
                elapsed: active ? Math.max(ZERO, now() - active.startedAt) : ZERO,
            };
        },
    };
}
