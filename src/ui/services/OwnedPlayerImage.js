import config from './playerSourceRasterLoaderConfig.json' with { type: 'json' };

function abortError()
{
    const error = new Error(config.messages.aborted);
    error.name = config.abortError;
    return error;
}

/**
 * Owns an Image instance while borrowing its URL unless an explicit URL release is transferred.
 * @param {object} options Captured URL, signal and optional privately owned URL cleanup.
 * @returns {Promise<object>} Decoded image and idempotent cleanup after listener handoff.
 */
export function LoadOwnedPlayerImage({
    url,
    signal,
    releaseUrl = () =>
    {},
})
{
    let image;
    let released = false;
    const release = () =>
    {
        if (released)
        {
            return;
        }
        released = true;
        try
        {
            if (image)
            {
                image.src = config.emptySource;
            }
        }
        finally
        {
            releaseUrl();
        }
    };
    return new Promise((resolve, reject) =>
    {
        const detach = () =>
        {
            if (image)
            {
                image.onload = null;
                image.onerror = null;
            }
            signal?.removeEventListener(config.abortEvent, abort);
        };
        const fail = error =>
        {
            detach();
            release();
            reject(error);
        };
        const abort = () => fail(abortError());
        try
        {
            if (signal?.aborted)
            {
                throw abortError();
            }
            image = new globalThis.Image();
            image.onload = () =>
            {
                detach();
                resolve({ image, release });
            };
            image.onerror = () => fail(new Error(config.messages.decode));
            signal?.addEventListener(config.abortEvent, abort, { once: true });
            image.src = url;
        }
        catch (error)
        {
            fail(error);
        }
    });
}
