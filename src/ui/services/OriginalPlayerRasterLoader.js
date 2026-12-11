import { LoadOwnedPlayerImage } from './OwnedPlayerImage.js';

/**
 * Creates an owned fallback image while borrowing captured original source URLs.
 * @param {object} descriptor Original path and captured URL, with an optional ordinary fallback URL.
 * @param {AbortSignal} signal Refresh-generation cancellation.
 * @returns {Promise<object>} Original image/receipt and release; no shared URL is revoked.
 */
export async function LoadOriginalPlayerRaster(descriptor, signal)
{
    const captured = structuredClone(descriptor);
    let handle;
    let url = captured.url;
    try
    {
        handle = await LoadOwnedPlayerImage({ url, signal });
    }
    catch (error)
    {
        if (signal?.aborted || !captured.fallbackUrl || captured.fallbackUrl === url)
        {
            throw error;
        }
        url = captured.fallbackUrl;
        handle = await LoadOwnedPlayerImage({ url, signal });
    }
    return {
        resource: Object.freeze({
            image: handle.image,
            receipt: Object.freeze({
                path: captured.path,
                url,
                fallback: url !== captured.url,
                verified: false,
                native: [handle.image.naturalWidth, handle.image.naturalHeight],
            }),
        }),
        release: handle.release,
    };
}
