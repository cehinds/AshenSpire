import { uiConfig } from '../config/generated/ui.js';
import { thaw } from '../config/authored.js';

// Cues, anchors and the starter project live in
// content/config/ui/presentation/presentationSequence.json.
const SEQUENCE = uiConfig.presentation.presentationSequence;
const LIMITS = {
    ...SEQUENCE.behavior.limits,
    ...SEQUENCE.positioning,
};
const MESSAGES = SEQUENCE.components.messages;
const FRAMES = SEQUENCE.motion.frames;
const SAFE_IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const EMBEDDED_IMAGE = /^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/;
const EFFECT_PREFIX = /^fx:/;
const LEFT_DIRECTION = 'left';
const ANY_KIND = 'any';
const POSE_ASSET_PREFIX = 'pose:';
const CLIP_LAYERS = [
    'front',
    'behind',
    'aura',
];
const TAG_LISTS = [
    'all',
    'any',
    'none',
];
const BINDING_TEXT_FIELDS = [
    'provider',
    'kind',
    'objectId',
    'event',
    'name',
];
const PAYMENT_RESOURCES = [
    'any',
    'mana',
    'stamina',
    'resource',
    'mundane',
    'highAction',
];

function fillTemplate(template, values)
{
    return Object.entries(values).reduce(
        (text, [key, value]) => text.split(`{${key}}`).join(String(value)),
        template,
    );
}

function clipProgress(
    clip,
    project,
    clampedTime,
)
{
    return (clampedTime - StartTime(clip, project)) / clip.duration;
}

function clipIsPlaying(
    clip,
    project,
    clampedTime,
)
{
    const start = StartTime(clip, project);
    return !clip.muted && clampedTime >= start && clampedTime < start + clip.duration;
}

function sampledEffect(
    clip,
    project,
    clampedTime,
    { reducedMotion, direction },
)
{
    const progress = clipProgress(
        clip,
        project,
        clampedTime,
    );
    const anchor = project.anchors[clip.anchor] || ANCHORS.torso;
    let horizontal = anchor[0] + clip.x / LIMITS.referenceWidth;
    let vertical = anchor[1] + clip.y / LIMITS.referenceHeight;
    if (clip.travel)
    {
        const target = project.anchors.target;
        horizontal += (target[0] - horizontal) * progress;
        vertical += (target[1] - vertical) * progress;
    }
    if (direction === LEFT_DIRECTION)
    {
        horizontal = 1 - horizontal;
    }
    const frame = reducedMotion
        ? FRAMES.reducedMotionIndex
        : Math.min(FRAMES.lastIndex, Math.floor(progress * FRAMES.count));
    return {
        ...clip,
        x: horizontal,
        y: vertical,
        frame,
        progress,
    };
}

function paymentConditionMet(resource, context)
{
    const mana = Number(context.manaSpent) || 0;
    const stamina = Number(context.staminaSpent) || 0;
    const actions = Number(context.energySpent) || 0;
    const unmet = {
        mana: mana <= 0,
        stamina: stamina <= 0,
        resource: mana + stamina <= 0,
        mundane: mana > 0,
        highAction: mana > 0 || actions < SEQUENCE.behavior.highActionMinimum,
    };
    return !unmet[resource];
}

function bindingReasons(
    binding,
    context,
    tags,
)
{
    const reasons = MESSAGES.bindingReasons;
    const checks = [
        [!binding.enabled, reasons.disabled],
        [binding.provider !== context.provider, reasons.provider],
        [binding.kind !== ANY_KIND && binding.kind !== context.kind, reasons.kind],
        [binding.objectId && binding.objectId !== context.objectId, reasons.objectId],
        [binding.event !== context.event, reasons.event],
        [!binding.all.every(tag => tags.has(tag)), reasons.requiredTags],
        [binding.any.length && !binding.any.some(tag => tags.has(tag)), reasons.optionalTags],
        [binding.none.some(tag => tags.has(tag)), reasons.excludedTag],
        [!paymentConditionMet(binding.resource, context), reasons.payment],
    ];
    return checks.filter(([failed]) => failed).map(([, reason]) => reason);
}

function bindingRow(
    binding,
    context,
    tags,
)
{
    const reasons = bindingReasons(
        binding,
        context,
        tags,
    );
    const objectBonus = binding.objectId
        ? SEQUENCE.behavior.bindingScore.objectMatch
        : 0;
    return {
        id: binding.id,
        name: binding.name,
        match: !reasons.length,
        reasons,
        score: binding.priority + objectBonus,
    };
}

function finite(
    value,
    min,
    max,
)
{
    return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function withinRange(value, range)
{
    return finite(
        value,
        range.min,
        range.max,
    );
}

function boundedString(value, max = SEQUENCE.behavior.limits.defaultStringLength)
{
    return typeof value === 'string' && value.length <= max;
}

function identifier(value)
{
    return boundedString(value) && SAFE_IDENTIFIER.test(value);
}

function anchorsValid(anchors)
{
    if (!anchors)
    {
        return false;
    }
    return Object.keys(ANCHORS).every(key =>
        Array.isArray(anchors[key])
        && anchors[key].length === LIMITS.anchorPair
        && anchors[key].every(position =>
            finite(
                position,
                0,
                1,
            )
        )
    );
}

function posesValid(poses)
{
    return Array.isArray(poses)
        && poses.length >= LIMITS.poses.min
        && poses.length <= LIMITS.poses.max
        && poses.every(pose => boundedString(pose));
}

function projectHeaderErrors(project, catalog)
{
    const errors = [];
    if (!identifier(project.id) || !boundedString(project.name) || !project.name)
    {
        errors.push(MESSAGES.projectIdentity);
    }
    if (!withinRange(project.duration, LIMITS.durationMs))
    {
        errors.push(fillTemplate(MESSAGES.duration, LIMITS.durationMs));
    }
    if (!posesValid(project.poses))
    {
        errors.push(fillTemplate(MESSAGES.poses, LIMITS.poses));
    }
    if (!boundedString(project.actor) || catalog && !catalog.actors.includes(project.actor))
    {
        errors.push(MESSAGES.unknownActor);
    }
    if (!anchorsValid(project.anchors))
    {
        errors.push(MESSAGES.anchors);
    }
    return errors;
}

function clipDimensionsValid(clip)
{
    const clipLimits = LIMITS.clip;
    return withinRange(clip.offset, clipLimits.offsetMs)
        && withinRange(clip.duration, clipLimits.durationMs)
        && withinRange(clip.x, clipLimits.x)
        && withinRange(clip.y, clipLimits.y)
        && withinRange(clip.size, clipLimits.size)
        && finite(
            clip.opacity,
            0,
            1,
        )
        && withinRange(clip.rotation, clipLimits.rotationDeg);
}

function clipErrors(clip, catalog)
{
    const errors = [];
    if (!boundedString(clip.effect) || catalog && !catalog.effects.includes(clip.effect))
    {
        errors.push(fillTemplate(MESSAGES.missingEffect, { effect: clip.effect }));
    }
    if (!Object.hasOwn(CUES, clip.cue) || !Object.hasOwn(ANCHORS, clip.anchor))
    {
        errors.push(fillTemplate(MESSAGES.unknownCue, { id: clip.id }));
    }
    if (!clipDimensionsValid(clip))
    {
        errors.push(fillTemplate(MESSAGES.clipDimensions, { id: clip.id }));
    }
    const optionsValid = CLIP_LAYERS.includes(clip.layer)
        && typeof clip.muted === 'boolean'
        && typeof clip.travel === 'boolean';
    if (!optionsValid)
    {
        errors.push(fillTemplate(MESSAGES.clipOptions, { id: clip.id }));
    }
    return errors;
}

function bindingTagsValid(binding)
{
    const bindingLimits = LIMITS.binding;
    return TAG_LISTS.every(list =>
        Array.isArray(binding[list])
        && binding[list].length <= bindingLimits.maxTags
        && binding[list].every(tag => boundedString(tag, bindingLimits.maxTagLength))
    );
}

function bindingFieldsValid(binding)
{
    return BINDING_TEXT_FIELDS.every(field => boundedString(binding[field]))
        && binding.provider
        && binding.kind
        && binding.event
        && typeof binding.enabled === 'boolean'
        && withinRange(binding.priority, LIMITS.binding.priority);
}

function bindingErrors(binding)
{
    const errors = [];
    if (!bindingTagsValid(binding))
    {
        errors.push(fillTemplate(MESSAGES.bindingTags, { id: binding.id }));
    }
    if (!bindingFieldsValid(binding))
    {
        errors.push(fillTemplate(MESSAGES.binding, { id: binding.id }));
    }
    if (!PAYMENT_RESOURCES.includes(binding.resource))
    {
        errors.push(fillTemplate(MESSAGES.bindingPayment, { id: binding.id }));
    }
    return errors;
}

// Each entry needs a safe unique id before its own fields are checked.
function uniqueEntryErrors(
    entries,
    duplicateMessage,
    entryErrors,
)
{
    const errors = [];
    const seen = new Set();
    for (const entry of entries)
    {
        if (!entry || !identifier(entry.id) || seen.has(entry.id))
        {
            errors.push(duplicateMessage);
            continue;
        }
        seen.add(entry.id);
        errors.push(...entryErrors(entry));
    }
    return errors;
}

function assetErrors(assets)
{
    if (!assets || typeof assets !== 'object' || Array.isArray(assets))
    {
        return [MESSAGES.assets];
    }
    const assetLimits = LIMITS.asset;
    return Object.entries(assets)
        .filter(([key, source]) =>
            !boundedString(key, assetLimits.maxKeyLength)
            || typeof source !== 'string'
            || !EMBEDDED_IMAGE.test(source)
            || source.length > assetLimits.maxDataUrlLength
        )
        .map(([key]) => fillTemplate(MESSAGES.embeddedImage, { key }));
}

function packageErrors(project, catalog)
{
    const errors = assetErrors(project.assets);
    const dependenciesValid = Array.isArray(project.dependencies)
        && project.dependencies.every(dependency => boundedString(dependency));
    if (!dependenciesValid)
    {
        errors.push(MESSAGES.dependencies);
    }
    if (!catalog || !Array.isArray(project.poses))
    {
        return errors;
    }
    const assets = project.assets || {};
    const poseMissing = project.poses.some(pose =>
        !catalog.poses(project.actor).includes(pose)
        && !Object.hasOwn(assets, POSE_ASSET_PREFIX + pose)
    );
    if (poseMissing)
    {
        errors.push(MESSAGES.missingPose);
    }
    return errors;
}

export const VERSION = SEQUENCE.behavior.schemaVersion;
export const CUES = thaw(SEQUENCE.motion.cues);
export const ANCHORS = thaw(SEQUENCE.positioning.anchors);

export function Clone(value)
{
    return JSON.parse(JSON.stringify(value));
}
export const clone = Clone;

export function Title(id)
{
    return id
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/[-_]/g, ' ')
        .replace(/^./, first => first.toUpperCase());
}
export const title = Title;

export function Starter()
{
    return thaw(SEQUENCE.components.starter);
}
export const starter = Starter;

export function StartTime(clip, project)
{
    return (CUES[clip.cue] ?? 0) * project.duration + clip.offset;
}
export const startTime = StartTime;

function sampledEffects(
    project,
    clampedTime,
    options,
)
{
    return project.clips
        .filter(clip =>
            clipIsPlaying(
                clip,
                project,
                clampedTime,
            )
        )
        .map(clip =>
            sampledEffect(
                clip,
                project,
                clampedTime,
                options,
            )
        );
}

export function Sample(
    project,
    time,
    {
        reducedMotion = false,
        reduceFlashes = false,
        direction = 'right',
    } = {},
)
{
    const clampedTime = Math.max(0, Math.min(project.duration, time));
    const poseCount = project.poses.length;
    const poseIndex = Math.min(
        poseCount - 1,
        Math.floor(clampedTime / project.duration * poseCount),
    );
    const effects = reduceFlashes
        ? []
        : sampledEffects(
            project,
            clampedTime,
            { reducedMotion, direction },
        );
    return {
        pose: project.poses[poseIndex],
        poseIndex,
        effects,
    };
}
export const sample = Sample;

export function ResolveBindings(project, context)
{
    const tags = new Set((context.tags || []).map(tag => String(tag).replace(EFFECT_PREFIX, '')));
    const rows = project.bindings.map(binding =>
        bindingRow(
            binding,
            context,
            tags,
        )
    );
    const matches = rows
        .filter(row => row.match)
        .sort((first, second) => second.score - first.score);
    const conflict = matches.length > 1 && matches[0].score === matches[1].score;
    return {
        rows,
        conflict,
        winner: conflict
            ? null
            : matches[0] || null,
    };
}
export const resolveBindings = ResolveBindings;

export function Validate(project, catalog = null)
{
    if (!project || project.schemaVersion !== VERSION)
    {
        return [MESSAGES.unsupportedVersion];
    }
    const errors = projectHeaderErrors(project, catalog);
    if (!Array.isArray(project.clips) || project.clips.length > LIMITS.maxClips)
    {
        return [
            ...errors,
            fillTemplate(MESSAGES.tooManyClips, { max: LIMITS.maxClips }),
        ];
    }
    errors.push(...uniqueEntryErrors(
        project.clips,
        MESSAGES.clipIds,
        clip => clipErrors(clip, catalog),
    ));
    if (!Array.isArray(project.bindings) || project.bindings.length > LIMITS.maxBindings)
    {
        return [
            ...errors,
            MESSAGES.bindings,
        ];
    }
    errors.push(...uniqueEntryErrors(
        project.bindings,
        MESSAGES.bindingIds,
        bindingErrors,
    ));
    errors.push(...packageErrors(project, catalog));
    return errors;
}
export const validate = Validate;

// Moves the newest entry of one stack onto the other, making it current.
function historyStep(
    state,
    fromStack,
    toStack,
)
{
    if (state[fromStack].length)
    {
        state[toStack].push(state.current);
        state.current = state[fromStack].pop();
    }
}

function historyCommands(state)
{
    return {
        set(next)
        {
            state.past.push(Clone(state.current));
            state.past = state.past.slice(-SEQUENCE.behavior.historyDepth);
            state.current = Clone(next);
            state.future = [];
        },
        undo()
        {
            historyStep(
                state,
                'past',
                'future',
            );
        },
        redo()
        {
            historyStep(
                state,
                'future',
                'past',
            );
        },
    };
}

export function History(initial)
{
    const state = {
        current: Clone(initial),
        past: [],
        future: [],
    };
    return {
        get value()
        {
            return Clone(state.current);
        },
        get canUndo()
        {
            return !!state.past.length;
        },
        get canRedo()
        {
            return !!state.future.length;
        },
        ...historyCommands(state),
    };
}
export const history = History;
