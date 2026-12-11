import config from './spriteSourcePreviewConfig.json' with { type: 'json' };

/**
 * Omits virtual presentation files from the game query while preserving intentional explicit files.
 * @param {object} selection Store provenance and captured source bank.
 * @param {object} frame Timeline presentation metadata with a canonical serialization identity.
 * @param {number} frameIndex Requested native sequence frame.
 * @returns {object} Default alias query or explicit-file query for the shared game placement owner.
 */
export function SpriteFrameQuery(selection, frame, frameIndex)
{
    const virtual = selection.groupOrigin === config.groupOrigins.virtual && !selection.file;
    const { file, ...presentation } = frame || {};
    return {
        ...selection,
        frameIndex,
        frame: virtual ? presentation : frame,
        file: selection.file || (virtual ? undefined : file),
    };
}
