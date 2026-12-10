import { playerFrameCalibration as configuration } from './generated/playerFrameCalibration.js';

const calibrations = Object.freeze(Object.fromEntries(
    Object.entries(configuration.frames).map(([path, frame]) => [
        path,
        Object.freeze({
            ...configuration.defaults,
            ...configuration.families[frame.family],
            ...frame,
        }),
    ]),
));

/**
 * Returns the authored uniform calibration candidate for a player bitmap.
 * @param {string} path Runtime asset identity, independent of native resolution.
 * @returns {object|null} Local logical root, scale, source evidence and review status.
 */
export function playerFrameCalibration(path)
{
    return calibrations[path] || configuration.missing;
}
