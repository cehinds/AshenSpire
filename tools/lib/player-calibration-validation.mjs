import config from './player-calibration-validation.json' with { type: 'json' };
import { FillTemplate } from '../../src/model/textTemplate.js';

function finitePoint(values)
{
    return Array.isArray(values) && values.length === config.coordinateCount
        && values.every(Number.isFinite);
}

function entryProblems(entry, value)
{
    const problems = [];
    if (value?.scale !== undefined && (!Number.isFinite(value.scale) || !(value.scale > 0)))
    {
        problems.push(FillTemplate(config.messages.scale, { entry }));
    }
    if (value?.root !== undefined && !finitePoint(value.root))
    {
        problems.push(FillTemplate(config.messages.root, { entry }));
    }
    if (value?.head?.point !== undefined && !finitePoint(value.head.point))
    {
        problems.push(FillTemplate(config.messages.headPoint, { entry }));
    }
    if (value?.head?.nativeSize !== undefined && (!finitePoint(value.head.nativeSize)
        || !value.head.nativeSize.every(dimension => dimension > 0)))
    {
        problems.push(FillTemplate(config.messages.headNativeSize, { entry }));
    }
    if (value?.headYLogical !== undefined && !Number.isFinite(value.headYLogical))
    {
        problems.push(FillTemplate(config.messages.headLogicalY, { entry }));
    }
    return problems;
}

/**
 * Checks provided calibration values while preserving missing frame-scale inheritance.
 * @param {object} calibration Authored defaults, families and exact-path frame records.
 * @returns {string[]} Named problems; no normalization or fallback of invalid values.
 */
export function PlayerCalibrationProblems(calibration)
{
    return config.groups.flatMap(group =>
    {
        const entries = group.collection
            ? Object.entries(calibration[group.key] || {})
            : [[group.key, calibration[group.key]]];
        return entries.flatMap(([key, value]) => entryProblems(
            group.collection ? [group.key, key].join(config.separator) : key,
            value,
        ));
    });
}

/** Checks the calibration table during compilation, leaving all other tables unchanged. */
export function CheckPlayerCalibrationTable(name, value)
{
    if (name !== config.tableName)
    {
        return;
    }
    const [problem] = PlayerCalibrationProblems(value);
    if (problem)
    {
        throw new Error(problem);
    }
}

/** Returns a calibration-only save error, before any file write or generated rebuild. */
export function PlayerCalibrationSaveProblem(path, text)
{
    if (!IsPlayerCalibrationPath(path))
    {
        return null;
    }
    const [problem] = PlayerCalibrationProblems(JSON.parse(text));
    return problem;
}

/** Matches only the configured calibration source file's canonical repository identity. */
export function IsPlayerCalibrationPath(path)
{
    return path === config.file;
}
