// tools/versioning/gameBuildVersion.mjs - a game's MAJOR.MINOR.PATCH.BUILD from the build ordinal.
import config from './versioningConfig.json' with { type: 'json' };
import { ReadRootJson } from './versionText.mjs';

const BUILD_PATTERN = new RegExp(config.build.pattern);

/**
 * The four-part build version build-stamp gives the current tree.
 * @param {string} root The repository root.
 * @returns {string} The version, such as 0.7.5.806.
 */
export function GameBuildVersion(root)
{
    const stamp = ReadRootJson(root, config.build.ordinalFile);
    return [
        stamp[config.build.releaseKey],
        stamp[config.build.ordinalKey],
    ].join(config.build.separator);
}

/**
 * Whether a build version has the four numeric parts.
 * @param {string} version The version.
 * @returns {boolean} True for MAJOR.MINOR.PATCH.BUILD.
 */
export function IsBuildVersion(version)
{
    return BUILD_PATTERN.test(String(version));
}
