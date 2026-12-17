import { playerFrameCalibration as configuration } from '../../content/generated/playerFrameCalibration.js';
import { ResolvePlayerFrameCalibration } from '../../model/PlayerFrameCalibration.js';

const calibrations = Object.freeze(Object.fromEntries(
    Object.keys(configuration.frames).map(path => [
        path,
        Object.freeze(ResolvePlayerFrameCalibration(configuration, path)),
    ]),
));

/**
 * Returns the authored uniform calibration candidate for a player bitmap.
 * @param {string} path Runtime asset identity, independent of native resolution.
 * @returns {object|null} Local logical root, scale, source evidence and review status.
 */
export function PlayerFrameCalibration(path)
{
    return calibrations[path] || configuration.missing;
}
