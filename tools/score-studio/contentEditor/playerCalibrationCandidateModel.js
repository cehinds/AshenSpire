import config from './playerCalibrationCandidateConfig.json' with { type: 'json' };
import { PlayerSourceFrame } from '../../../src/model/PlayerSourceSelection.js';
import { PlayerSourceExportRecords } from '../../lib/player-source-export-records.mjs';

const candidatePattern = new RegExp(config.candidatePattern);
const repositoryPattern = new RegExp(config.repositoryPathPattern);
const hashPattern = new RegExp(config.hashPattern);

function problem(path, code)
{
    return { path, code };
}

function childPath(path, key)
{
    return [path, key].filter(Boolean).join(config.pathSeparator);
}

function record(value)
{
    return Boolean(value) && typeof value === config.types.object && !Array.isArray(value);
}

function jsonContainer(value)
{
    if (!Array.isArray(value))
    {
        return Object.getPrototypeOf(value) === Object.prototype;
    }
    return Object.getPrototypeOf(value) === Array.prototype
        && value.length <= config.limits.entries
        && Object.keys(value).length === value.length
        && Array.from(Array.prototype.keys.call(value)).every(index => Object.hasOwn(value, index));
}

function inspectChildren(value, path, depth, state)
{
    const descriptors = Object.getOwnPropertyDescriptors(value);
    for (const key of Reflect.ownKeys(descriptors))
    {
        const descriptor = descriptors[key];
        const arrayLength = Array.isArray(value) && key === config.arrayLengthField;
        if (
            typeof key !== config.types.string || config.hazardKeys.includes(key)
            || descriptor.get || descriptor.set || (!descriptor.enumerable && !arrayLength)
        )
        {
            return problem(path, config.codes.unsafe);
        }
        const rejected = inspectJson(
            descriptor.value,
            childPath(path, key),
            depth + config.unit,
            state,
        );
        if (rejected)
        {
            return rejected;
        }
    }
    return null;
}

function inspectJson(value, path, depth, state)
{
    state.nodes += config.unit;
    if (depth > config.limits.depth || state.nodes > config.limits.nodes)
    {
        return problem(path, config.codes.unsafe);
    }
    if (value === null)
    {
        return null;
    }
    const type = typeof value;
    if (config.jsonLeafTypes.includes(type))
    {
        const invalidNumber = type === config.types.number && !Number.isFinite(value);
        const invalidText = type === config.types.string
            && value.length > config.limits.stringLength;
        return invalidNumber || invalidText
            ? problem(path, config.codes.unsafe)
            : null;
    }
    if (type !== config.types.object || state.active.has(value) || !jsonContainer(value))
    {
        return problem(path, config.codes.unsafe);
    }
    state.active.add(value);
    const rejected = inspectChildren(value, path, depth, state);
    state.active.delete(value);
    return rejected;
}

function valueAt(value, parts)
{
    return parts.reduce((current, key) => current?.[key], value);
}

function text(value)
{
    return typeof value === config.types.string && Boolean(value.trim());
}

function repositoryPath(value, prefix)
{
    return text(value) && value.startsWith(prefix) && repositoryPattern.test(value)
        && value.split(config.slash).every(part => part && !config.reservedSegments.includes(part));
}

function size(value)
{
    return Array.isArray(value) && value.length === config.dimensions
        && value.every(number => Number.isFinite(number) && number > config.zero);
}

function sameValues(first, second)
{
    return Array.isArray(first) && Array.isArray(second) && first.length === second.length
        && first.every((value, index) => value === second[index]);
}

function envelopeProblems(options)
{
    const annotation = options.annotation;
    if (
        !record(options.existingFrames) || !record(annotation)
        || annotation.schemaVersion !== config.version
        || Object.keys(annotation).length !== config.envelopeFields.length
        || config.envelopeFields.some(key => !Object.hasOwn(annotation, key))
        || annotation.candidatePath !== options.candidatePath || !record(annotation.calibration)
        || !repositoryPath(annotation.reviewEvidence, config.provenancePrefix)
    )
    {
        return [problem(config.paths.annotation, config.codes.envelope)];
    }
    return [];
}

function identityProblems(options)
{
    const path = options.candidatePath;
    const originalPath = options.annotation.calibration.replacesPath;
    const problems = [];
    if (!text(path) || !candidatePattern.test(path))
    {
        return [problem(config.paths.candidate, config.codes.path)];
    }
    if (Object.hasOwn(options.existingFrames, path))
    {
        problems.push(problem(config.paths.candidate, config.codes.duplicate));
    }
    if (
        !repositoryPath(originalPath, config.originalPrefix) || originalPath === path
        || originalPath.startsWith(config.candidatePrefix)
        || !Object.hasOwn(options.existingFrames, originalPath)
    )
    {
        problems.push(problem(config.paths.replacement, config.codes.original));
        return problems;
    }
    const original = options.existingFrames[originalPath];
    if (!record(original) || Object.hasOwn(original, config.replacementField))
    {
        problems.push(problem(config.paths.replacement, config.codes.original));
    }
    return problems;
}

function provenanceProblems(calibration)
{
    const validTexts = config.requiredTextPaths.every(parts => text(valueAt(calibration, parts)));
    const validPaths = config.provenancePaths.every(parts =>
        repositoryPath(valueAt(calibration, parts), config.provenancePrefix)
    );
    const validHashes = config.hashPaths.every(parts =>
    {
        const value = valueAt(calibration, parts);
        return typeof value === config.types.string && hashPattern.test(value);
    });
    const validSizes = config.recordSizePaths.every(parts => size(valueAt(calibration, parts)));
    const validUncertainty = config.nonnegativePaths.every(parts =>
    {
        const value = valueAt(calibration, parts);
        return Number.isFinite(value) && value >= config.zero;
    });
    return validTexts && validPaths && validHashes && validSizes && validUncertainty
        ? []
        : [problem(config.paths.frame, config.codes.provenance)];
}

function manifestShape(manifest, nested)
{
    return record(manifest) && Array.isArray(manifest.entries)
        && manifest.entries.length <= config.limits.entries
        && manifest.entries.every(entry =>
            record(entry)
            && (!nested || entry.exports === undefined
                || (Array.isArray(entry.exports) && entry.exports.every(record)))
        );
}

function sourceRecord(fullManifest, path)
{
    return fullManifest.entries.find(entry =>
        (entry.exports || [entry]).some(output => output.runtimeId === path)
    );
}

function declaredSourcePath(calibration, source)
{
    if (repositoryPath(source, config.provenancePrefix))
    {
        return source;
    }
    const parts = calibration.exportManifest.split(config.slash);
    parts.pop();
    parts.push(source);
    return parts.join(config.slash);
}

function sourceProblems(calibration, entry)
{
    if (!text(entry.source))
    {
        return [problem(config.paths.source, config.codes.source)];
    }
    const dimensions = config.sourceSizePaths.map(parts => valueAt(entry, parts))
        .find(value => value !== undefined);
    const sourcePath = declaredSourcePath(calibration, entry.source);
    return repositoryPath(sourcePath, config.provenancePrefix)
            && sourcePath === calibration.sourcePath
            && entry.sourceSha256 === calibration.sourceSha256
            && sameValues(dimensions, calibration.sourceNativeSize)
            && sameValues(calibration.logicalSize, calibration.authoredFrame.size)
        ? []
        : [problem(config.paths.source, config.codes.source)];
}

function exportProblems(options)
{
    const calibration = options.annotation.calibration;
    const path = options.candidatePath;
    const fullValid = manifestShape(options.fullManifest, true)
        && PlayerSourceExportRecords.Full({
            manifest: options.fullManifest,
            path,
            calibration,
        });
    const liteValid = manifestShape(options.liteManifest, false)
        && PlayerSourceExportRecords.Lite({
            manifest: options.liteManifest,
            path,
            calibration,
        });
    const problems = [];
    if (!fullValid)
    {
        problems.push(problem(config.paths.full, config.codes.full));
    }
    if (!liteValid)
    {
        problems.push(problem(config.paths.lite, config.codes.lite));
    }
    if (fullValid)
    {
        problems.push(...sourceProblems(calibration, sourceRecord(options.fullManifest, path)));
    }
    return problems;
}

function metadataProblems(options)
{
    const calibration = options.annotation.calibration;
    if (!PlayerSourceFrame(options.candidatePath, calibration))
    {
        return [problem(config.paths.frame, config.codes.frame)];
    }
    const problems = provenanceProblems(calibration);
    if (problems.length)
    {
        return problems;
    }
    return exportProblems(options);
}

function result(options, problems)
{
    const calibration = options?.annotation?.calibration;
    return {
        candidate: problems.length
            ? null
            : { path: options.candidatePath, record: structuredClone(calibration) },
        originalCalibrationReference: problems.length
            ? null
            : {
                path: calibration.replacesPath,
                record: structuredClone(options.existingFrames[calibration.replacesPath]),
            },
        problems,
        physicalVerification: config.status.physicalVerification,
    };
}

/** @interface Detached reviewed-candidate metadata construction without store or asset writes. */
export const PlayerCalibrationCandidate = {
    /**
     * Validates one reviewed import and returns a detached candidate with its raw reference.
     * @param {object} options Identity, annotation, manifests and current frame dictionary.
     * @returns {object} Detached metadata or named problems; physical verification remains pending.
     */
    Build(options)
    {
        const state = { nodes: config.zero, active: new WeakSet() };
        const rejected = inspectJson(options, config.paths.input, config.zero, state);
        if (rejected || !record(options))
        {
            return result(null, [rejected || problem(config.paths.input, config.codes.envelope)]);
        }
        const envelope = envelopeProblems(options);
        if (envelope.length)
        {
            return result(null, envelope);
        }
        const problems = identityProblems(options);
        if (!problems.length)
        {
            problems.push(...metadataProblems(options));
        }
        return result(options, problems);
    },
};
