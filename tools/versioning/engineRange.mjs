// tools/versioning/engineRange.mjs - checks a game's engine range (game.json) against the engine.
import config from './versioningConfig.json' with { type: 'json' };
import { FillText, ReadRootJson } from './versionText.mjs';

const SEPARATOR = new RegExp(config.range.separatorPattern);
const COMPARATOR = new RegExp(config.range.comparatorPattern);

function versionParts(version)
{
    const parts = String(version).split(config.range.versionSeparator).map(Number);
    return Array.from({ length: config.range.versionParts }, (_unused, index) =>
    {
        return parts[index] ?? 0;
    });
}

function compareVersions(left, right)
{
    const leftParts = versionParts(left);
    const rightParts = versionParts(right);
    const index = leftParts.findIndex((part, position) =>
    {
        return part !== rightParts[position];
    });
    if (index === -1)
    {
        return 0;
    }
    return Math.sign(leftParts[index] - rightParts[index]);
}

/**
 * Parses a range such as ">=2 <3" into comparators.
 * @param {string} range The range text.
 * @returns {Array<{operator: string, version: string}>|null} The comparators, or null when invalid.
 */
export function ParseRange(range)
{
    const text = String(range ?? '').trim();
    const matches = text.split(SEPARATOR).map((part) =>
    {
        return part.match(COMPARATOR);
    });
    if (matches.some((match) => !match))
    {
        return null;
    }
    return matches.map((match) =>
    {
        return {
            operator: match.groups.operator ?? config.range.defaultOperator,
            version: match.groups.version,
        };
    });
}

/**
 * Whether a version lies inside a range.
 * @param {string} version The version, such as 2.0.0.
 * @param {string} range The range, such as >=2 <3.
 * @returns {boolean} True when every comparator accepts the version.
 */
export function Satisfies(version, range)
{
    const comparators = ParseRange(range) ?? [];
    return comparators.length > 0 && comparators.every((comparator) =>
    {
        const accepted = config.range.operators[comparator.operator];
        return accepted.includes(compareVersions(version, comparator.version));
    });
}

/**
 * The problems with a game's engine pin, empty when it includes the engine version.
 * @param {object} author The parsed game.json.
 * @param {object} engine The parsed engine/engine.json.
 * @returns {string[]} The problem messages.
 */
export function EnginePinProblems(author, engine)
{
    const range = author?.[config.engine.pinKey];
    const version = engine?.[config.engine.versionKey];
    const values = {
        [config.token.range]: range,
        [config.token.version]: version,
    };
    if (range === undefined)
    {
        return [config.message.pinMissing];
    }
    if (!ParseRange(range))
    {
        return [FillText(config.message.pinInvalid, values)];
    }
    return Satisfies(version, range)
        ? []
        : [FillText(config.message.pinMismatch, values)];
}

/**
 * Reads the engine's version file.
 * @param {string} root The repository root.
 * @returns {object} The parsed engine/engine.json.
 */
export function ReadEngine(root)
{
    return ReadRootJson(root, config.engine.file);
}
