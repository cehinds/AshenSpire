import { playerPlacementRules as rules } from '../../content/generated/playerPlacementRules.js';

/**
 * Borrows the decoded raster from one captured source bank without loading another image.
 * @param {object} context Captured prepared source context.
 * @param {object} frame Canonical selected frame descriptor.
 * @param {string} tier Captured display tier.
 * @returns {object|null} Existing owned raster resource, or null before it is ready.
 */
export function PlayerSourceResource(context, frame, tier = context?.rasterTier)
{
    if (!frame)
    {
        return null;
    }
    const bank = context?.resources || {};
    return tier === rules.lightArtTier && frame.lite && bank[frame.lite]
        ? bank[frame.lite]
        : bank[frame.path];
}

/**
 * Reads an image from either an owned raster resource or a borrowed legacy bitmap.
 * @param {object} resource Existing decoded image or its ownership record.
 * @returns {object|null} Borrowed image, without acquiring or releasing its owner.
 */
export function PlayerSourceImage(resource)
{
    return resource?.image || resource;
}
