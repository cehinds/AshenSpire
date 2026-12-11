import config from './playerSourceRasterLoaderConfig.json' with { type: 'json' };
import { sha256Hex } from '../../model/sha256.js';
import { alternativeArtUrl } from '../alternativeArt.js';

const hashPattern = new RegExp(config.hashPattern);

function freezeMetadata(value)
{
    if (value && typeof value === config.objectType && !Object.isFrozen(value))
    {
        Object.values(value).forEach(freezeMetadata);
        Object.freeze(value);
    }
    return value;
}

function abortError()
{
    const error = new Error(config.messages.aborted);
    error.name = config.abortError;
    return error;
}

function checkAbort(signal)
{
    if (signal?.aborted)
    {
        throw abortError();
    }
}

function releaseOnce(cleanup)
{
    let released = false;
    return () =>
    {
        if (!released)
        {
            released = true;
            cleanup();
        }
    };
}

function discardLate(value, cleanup)
{
    try
    {
        Promise.resolve(cleanup?.(value)).catch(() => {});
    }
    catch
    {
        // The caller already owns an abort rejection; cleanup cannot replace it.
    }
}

function waitForStep(start, signal, lateCleanup)
{
    checkAbort(signal);
    return new Promise((resolve, reject) =>
    {
        let finished = false;
        const detach = () => signal?.removeEventListener(config.abortEvent, abort);
        const abort = () =>
        {
            finished = true;
            detach();
            reject(abortError());
        };
        signal?.addEventListener(config.abortEvent, abort, { once: true });
        Promise.resolve().then(() =>
        {
            checkAbort(signal);
            return start();
        }).then(value =>
        {
            if (finished)
            {
                discardLate(value, lateCleanup);
                return;
            }
            finished = true;
            detach();
            resolve(value);
        }, error =>
        {
            if (!finished)
            {
                finished = true;
                detach();
                reject(error);
            }
        });
    });
}

function validSize(size)
{
    return Array.isArray(size) && size.length === config.coordinateCount
        && size.every(value => Number.isFinite(value) && value > 0);
}

function captureRequest(descriptor, calibrationFor, resolveUrl, revision)
{
    const identity = structuredClone(descriptor);
    if (!config.variants.includes(identity?.variant)
        || typeof identity?.canonicalPath !== config.stringType || !identity.canonicalPath.length)
    {
        throw new Error(config.messages.metadata);
    }
    const calibration = calibrationFor(identity.canonicalPath);
    const variant = identity.variant === config.fullVariant
        ? {
            path: identity.canonicalPath,
            sha256: calibration?.exportSha256,
            nativeSize: calibration?.nativeReferenceSize,
        }
        : calibration?.rasterVariants?.[identity.variant];
    if (!validSize(variant?.nativeSize)
        || identity.path !== variant.path || identity.sha256 !== variant.sha256
        || !hashPattern.test(identity.sha256))
    {
        throw new Error(config.messages.metadata);
    }
    const url = resolveUrl(identity.path);
    if (typeof url !== config.stringType || !url.length)
    {
        throw new Error(config.messages.metadata);
    }
    return freezeMetadata({
        identity: {
            canonicalPath: identity.canonicalPath,
            path: identity.path,
            variant: identity.variant,
            url,
        },
        expected: {
            sha256: identity.sha256,
            nativeSize: [...variant.nativeSize],
        },
        contextRevision: structuredClone(revision),
    });
}

function decodeImageBytes(bytes, signal)
{
    checkAbort(signal);
    const image = new globalThis.Image();
    const revoke = URL.revokeObjectURL.bind(URL);
    const url = URL.createObjectURL(new Blob([bytes]));
    const release = releaseOnce(() =>
    {
        try
        {
            image.src = config.emptySource;
        }
        finally
        {
            revoke(url);
        }
    });
    return new Promise((resolve, reject) =>
    {
        const detach = () =>
        {
            image.onload = null;
            image.onerror = null;
            signal?.removeEventListener(config.abortEvent, abort);
        };
        const fail = error =>
        {
            detach();
            release();
            reject(error);
        };
        const abort = () => fail(abortError());
        image.onload = () =>
        {
            detach();
            resolve({ image, release });
        };
        image.onerror = () => fail(new Error(config.messages.decode));
        signal?.addEventListener(config.abortEvent, abort, { once: true });
        try
        {
            checkAbort(signal);
            image.src = url;
        }
        catch (error)
        {
            fail(error);
        }
    });
}

async function verifiedBytes(request, signal, fetchImpl, hashBytes)
{
    const response = await waitForStep(() => fetchImpl(request.identity.url, { signal }),
        signal, late => late?.body?.cancel?.());
    if (response?.ok !== true || config.unreadableResponseTypes.includes(response.type)
        || typeof response.arrayBuffer !== config.functionType)
    {
        throw new Error(config.messages.response);
    }
    const buffer = await waitForStep(() => response.arrayBuffer(), signal);
    const bytes = new Uint8Array(buffer).slice();
    const hash = await waitForStep(() => hashBytes(bytes), signal);
    if (hash !== request.expected.sha256)
    {
        throw new Error(config.messages.hash);
    }
    return { bytes, hash };
}

async function decodedResource(request, bytes, hash, signal, decode)
{
    let owned;
    try
    {
        owned = await waitForStep(() => decode(bytes, signal), signal,
            late => late?.release?.());
        checkAbort(signal);
        const image = owned?.image;
        const native = [image?.naturalWidth ?? image?.width, image?.naturalHeight ?? image?.height];
        if (typeof owned?.release !== config.functionType || !validSize(native)
            || !native.every((value, index) => value === request.expected.nativeSize[index]))
        {
            throw new Error(config.messages.native);
        }
        const receipt = freezeMetadata({
            ...request,
            verified: {
                sha256: hash,
                nativeSize: native,
            },
        });
        return {
            resource: Object.freeze({ image, receipt }),
            release: releaseOnce(() => owned.release()),
        };
    }
    catch (error)
    {
        if (typeof owned?.release === config.functionType)
        {
            owned.release();
        }
        throw error;
    }
}

/**
 * Creates a strict candidate loader for the existing atomic source-session descriptor shape.
 * @param {object} options Effective calibration, URL/fetch/hash/decode dependencies and revision.
 * @returns {function} Abortable descriptor loader transferring an opaque image/receipt and release.
 */
export function CreatePlayerSourceRasterLoader({
    calibrationFor,
    resolveUrl = alternativeArtUrl,
    fetchImpl = globalThis.fetch,
    hashBytes = sha256Hex,
    decode = decodeImageBytes,
    contextRevision,
})
{
    const revision = freezeMetadata(structuredClone(contextRevision));
    return async (descriptor, signal) =>
    {
        checkAbort(signal);
        const request = captureRequest(descriptor, calibrationFor, resolveUrl, revision);
        const { bytes, hash } = await verifiedBytes(request, signal, fetchImpl, hashBytes);
        return decodedResource(request, bytes, hash, signal, decode);
    };
}
