import config from './playerSourceSelectionConfig.json' with { type: 'json' };
import { FillTemplate } from './textTemplate.js';

const sha256Pattern = new RegExp(config.sha256Pattern);

function validPath(path)
{
    return typeof path === config.stringType && path.length && path.trim() === path;
}

function validHash(hash)
{
    return typeof hash === config.stringType && sha256Pattern.test(hash);
}

function record(value)
{
    return Boolean(value) && typeof value === config.objectType && !Array.isArray(value);
}

function pathList(values)
{
    return Array.isArray(values) && values.every(validPath);
}

function validDefinition(definition)
{
    return record(definition) && validPath(definition.id) && validPath(definition.classId)
        && pathList(definition.members) && definition.members.length
        && new Set(definition.members).size === definition.members.length;
}

function intentProblems(intent)
{
    if (intent === undefined)
    {
        return [];
    }
    if (!record(intent) || (intent.enabled !== undefined
        && typeof intent.enabled !== config.booleanType))
    {
        return [config.messages.intent];
    }
    if (intent.classes === undefined)
    {
        return [];
    }
    const validClasses = record(intent.classes) && Object.entries(intent.classes)
        .every(([key, values]) => validPath(key) && pathList(values));
    return validClasses ? [] : [config.messages.classes];
}

function finitePoint(values)
{
    return Array.isArray(values) && values.length === config.pointDimensions
        && values.every(Number.isFinite);
}

function positiveSize(values)
{
    return finitePoint(values) && values.every(value => value > 0);
}

function sameAspect(first, second)
{
    const [firstWidth, firstHeight] = first;
    const [secondWidth, secondHeight] = second;
    const across = firstWidth * secondHeight;
    const down = firstHeight * secondWidth;
    return Math.abs(across - down) <= config.aspectTolerance * Math.max(across, down);
}

function orderedBounds(bounds)
{
    if (!Array.isArray(bounds) || bounds.length !== config.boundsDimensions
        || !bounds.every(Number.isFinite))
    {
        return false;
    }
    const [left, top, right, bottom] = bounds;
    return right > left && bottom > top;
}

function memberReplacement(path, available, calibrationFor)
{
    const calibration = calibrationFor(path);
    const raster = available?.members?.[path];
    const lite = calibration?.rasterVariants?.lite;
    const frame = PlayerSourceFrame(path, calibration);
    if (!frame || !lite
        || !raster || raster.full?.path !== path
        || raster.full.sha256 !== calibration.exportSha256
        || raster.lite?.path !== lite.path || raster.lite.sha256 !== lite.sha256)
    {
        return null;
    }
    return {
        path,
        originalPath: calibration.replacesPath,
        frame,
        calibration,
        raster,
    };
}

function proposedSets(classId, definitions, intent, availability, calibrationFor)
{
    return [...new Set(intent.classes[classId])].map(id =>
    {
        const [definition, ...duplicates] = definitions.filter(entry => entry.id === id);
        const valid = definition?.classId === classId && !duplicates.length;
        const selected = valid && selectedSet(definition, availability, calibrationFor);
        return { id, selected };
    });
}

function hasConflictingPath(selected, proposals)
{
    return selected.replacements.some(replacement => proposals.some(proposal =>
        proposal.selected && proposal.selected !== selected
        && proposal.selected.replacements.some(other =>
            other.originalPath === replacement.originalPath)
    ));
}

function selectedSet(definition, availability, calibrationFor)
{
    const available = availability?.sets?.[definition.id];
    const members = Array.isArray(definition.members) ? definition.members : [];
    if (!members.length || available?.verified !== true || available.classId !== definition.classId)
    {
        return null;
    }
    const replacements = members.map(path => memberReplacement(path, available, calibrationFor));
    const originals = replacements.map(replacement => replacement?.originalPath);
    if (replacements.some(replacement => !replacement)
        || new Set(originals).size !== originals.length
        || Object.keys(available.members).length !== members.length)
    {
        return null;
    }
    return { id: definition.id, replacements };
}

function applicablePlan(assembly, defeatedFrame, plan, sourceContext)
{
    const contextPaths = pathList(sourceContext?.originalPaths) ? sourceContext.originalPaths : [];
    const contexts = [
        assembly?.frames,
        assembly?.family?.frames,
        assembly?.heldFrames,
        assembly?.pilotFrames,
        assembly?.classSmash?.frames,
    ];
    const originals = new Set([
        ...contexts.flatMap(frames => Object.values(frames || {}).map(frame => frame.path)),
        defeatedFrame?.path,
        ...contextPaths,
    ]);
    const sets = plan.sets.filter(set =>
        set.replacements.every(replacement => originals.has(replacement.originalPath)));
    return {
        sets,
        byOriginalPath: Object.fromEntries(sets.flatMap(set =>
            set.replacements.map(replacement => [replacement.originalPath, replacement]))),
        blockedSets: [
            ...plan.blockedSets,
            ...plan.sets.filter(set => !sets.includes(set)).map(set => set.id),
        ],
    };
}

function replaceFrames(frames, plan)
{
    return Object.fromEntries(Object.entries(frames || {}).map(([pose, frame]) => [
        pose,
        plan.byOriginalPath[frame.path]?.frame || frame,
    ]));
}

/**
 * Resolves complete candidate geometry without inheriting the replaced bitmap's crop or scale.
 * @param {string} path Canonical candidate identity.
 * @param {object} calibration Authored candidate calibration and source measurements.
 * @returns {object|null} Candidate frame descriptor, or null when required metadata is absent.
 */
export function PlayerSourceFrame(path, calibration)
{
    const frame = calibration?.authoredFrame;
    const lite = calibration?.rasterVariants?.lite;
    const points = [
        calibration?.root,
        calibration?.head?.point,
        frame?.drawOffset,
    ];
    const sizes = [
        calibration?.nativeReferenceSize,
        calibration?.head?.nativeSize,
        frame?.size,
        lite?.nativeSize,
        lite?.logicalSize,
    ];
    if (!validPath(path) || !validPath(calibration?.replacesPath)
        || !validPath(lite?.path) || frame?.lite !== lite.path
        || !validHash(calibration.exportSha256) || !validHash(lite.sha256)
        || !Number.isFinite(calibration.scale)
        || !(calibration.scale > 0) || !Number.isFinite(calibration.headYLogical)
        || points.some(values => !finitePoint(values)) || !orderedBounds(frame.bounds)
        || sizes.some(values => !positiveSize(values))
        || !sameAspect(frame.size, calibration.nativeReferenceSize)
        || !sameAspect(lite.logicalSize, lite.nativeSize)
        || !frame.size.every((value, index) => value === lite.logicalSize[index]))
    {
        return null;
    }
    return { ...frame, path };
}

/**
 * Checks selection containers before Save/compile; missing selection fields remain inactive.
 * @param {object} rules Authored rules with optional atomic sets and selection intent.
 * @returns {string[]} Named configuration problems without mutating the input.
 */
export function PlayerSourceRulesProblems(rules)
{
    if (!record(rules))
    {
        return [config.messages.rules];
    }
    if (rules.sourceSets !== undefined && !Array.isArray(rules.sourceSets))
    {
        return [config.messages.sets];
    }
    const definitions = rules.sourceSets || [];
    const problems = definitions.flatMap((definition, index) => validDefinition(definition)
        ? []
        : [FillTemplate(config.messages.definition, { index })]);
    const ids = definitions.filter(record).map(definition => definition.id);
    if (new Set(ids).size !== ids.length)
    {
        problems.push(config.messages.duplicates);
    }
    return [...problems, ...intentProblems(rules.sourceSelections)];
}

/**
 * Resolves only complete, explicitly enabled and manifest-verified default source sets.
 * Metadata and availability are injected; explicit Studio files never enter this mapper.
 * @param {object} options Class, authored intent, set definitions and verified availability.
 * @returns {object} Atomic sets, original-path replacements and blocked set identities.
 */
export function ResolvePlayerSourcePlan({
    classId,
    definitions = [],
    intent,
    availability,
    calibrationFor,
})
{
    const plan = {
        sets: [],
        byOriginalPath: {},
        blockedSets: [],
    };
    if (intent?.enabled !== true || !Array.isArray(intent.classes?.[classId]))
    {
        return plan;
    }
    if (PlayerSourceRulesProblems({ sourceSets: definitions, sourceSelections: intent }).length)
    {
        plan.blockedSets = [...new Set(intent.classes[classId].filter(validPath))];
        return plan;
    }
    const proposals = proposedSets(classId, definitions, intent, availability, calibrationFor);
    for (const { id, selected } of proposals)
    {
        if (!selected || hasConflictingPath(selected, proposals))
        {
            plan.blockedSets.push(id);
            continue;
        }
        plan.sets.push(selected);
        for (const replacement of selected.replacements)
        {
            plan.byOriginalPath = {
                ...plan.byOriginalPath,
                [replacement.originalPath]: replacement,
            };
        }
    }
    return plan;
}

/**
 * Projects a verified plan over a cloned default family, preserving every original alias.
 * Candidate authored geometry replaces old crop/scale metadata as one complete descriptor.
 * A cross-family set requires the complete default class context in sourceContext.originalPaths.
 * Phase 2 must prepare every set member before sharing that context across per-family projections.
 * @param {object} options Original assembly, defeated descriptor, plan and complete source context.
 * @returns {object} Selected descriptors and effective plan; partial contexts keep each set old.
 */
export function ApplyPlayerSourcePlan({ assembly, defeatedFrame, plan, sourceContext })
{
    const effectivePlan = applicablePlan(assembly, defeatedFrame, plan, sourceContext);
    const result = assembly && {
        ...assembly,
        family: {
            ...assembly.family,
            frames: replaceFrames(assembly.family.frames, effectivePlan),
        },
        ...(assembly.selected ? {
            selected: {
                ...assembly.selected,
                frames: replaceFrames(assembly.selected.frames, effectivePlan),
            },
        } : {}),
        heldFrames: replaceFrames(assembly.heldFrames, effectivePlan),
        frames: replaceFrames(assembly.frames, effectivePlan),
        pilotFrames: assembly.pilotFrames && replaceFrames(assembly.pilotFrames, effectivePlan),
        classSmash: assembly.classSmash && {
            ...assembly.classSmash,
            frames: replaceFrames(assembly.classSmash.frames, effectivePlan),
        },
    };
    return {
        assembly: result,
        defeatedFrame: effectivePlan.byOriginalPath[defeatedFrame?.path]?.frame || defeatedFrame,
        plan: effectivePlan,
    };
}
