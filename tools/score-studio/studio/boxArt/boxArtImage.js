// The checks and sums behind a dropped image file: is it an image, is it small enough, and how
// far it is shrunk before it is stored in the record. Pure, so a test can run them.
import boxArtConfig from './boxArt.json' with { type: 'json' };
import { IsAllowedDataUrl } from './boxArtModel.js';

const limits = boxArtConfig.image;
const BYTES_PER_MEGABYTE = 1024 * 1024;

export const FileRefusal = Object.freeze({
    notImage: 'notImage',
    tooBig: 'tooBig',
    onlyOne: 'onlyOne',
});

/** The megabytes a file may be at most, for the refusal's words. */
export function MaxFileMegabytes()
{
    return Math.floor(limits.maxFileBytes / BYTES_PER_MEGABYTE);
}

/** Why a file cannot be box art ({ type, size }), or null when it can. */
export function RefuseFile(file)
{
    if (!String(file?.type ?? '').startsWith(limits.typePrefix))
    {
        return FileRefusal.notImage;
    }
    return file.size > limits.maxFileBytes
        ? FileRefusal.tooBig
        : null;
}

/** Why a drop of these files cannot be used, or null; only one file is taken at a time. */
export function RefuseDrop(files)
{
    if (!files.length)
    {
        return FileRefusal.notImage;
    }
    if (files.length > 1)
    {
        return FileRefusal.onlyOne;
    }
    return RefuseFile(files[0]);
}

/** The size an image is shrunk to: its longest side at most maxEdge, never enlarged. */
export function FitSize(width, height, maxEdge = limits.encodeEdgesPx[0])
{
    const longest = Math.max(width, height);
    if (longest <= maxEdge)
    {
        return {
            width,
            height,
        };
    }
    const scale = maxEdge / longest;
    return {
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale)),
    };
}

/** True when a shrunk image, as a data url, is small enough to keep in the record. */
export function FitsStore(dataUrl)
{
    return IsAllowedDataUrl(dataUrl) && dataUrl.length <= limits.maxStoredChars;
}

/** Every { edge, quality } to try, from the best looking to the smallest. */
export function EncodeAttempts()
{
    return limits.encodeEdgesPx.flatMap((edge) => limits.encodeQualities.map((quality) => ({
        edge,
        quality,
    })));
}
