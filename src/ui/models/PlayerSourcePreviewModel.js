import config from './playerSourcePreviewConfig.json' with { type: 'json' };
import { playerPlacementRules as rules } from '../../content/generated/playerPlacementRules.js';
import { spriteRigRules as rigRules } from '../../content/generated/spriteRigRules.js';
import { alternativeSelectedStances } from '../../content/alternativeSelectedStances.js';
import { combatWeaponProfilesFor } from '../../model/combatWeaponPresentation.js';
import { cardSequenceTiming } from '../../model/cardAnimationFamily.js';
import { SequenceFrameDurations } from '../../model/alternativeCardAnimation.js';
import { actionPacing } from '../animationPace.js';
import { ResolvePlayerBookendPose } from './PlayerBookendPose.js';

const { preview } = rules;

/**
 * Lists explicit starter, raw and configured profile pairs without guessing current equipment.
 * @param {string} classId The selected class.
 * @returns {object[]} UI identities and matching game-owned profile pairs.
 */
export function PlayerPreviewProfileChoices(classId)
{
    if (!alternativeSelectedStances.classes[classId])
    {
        return [];
    }
    const starter = combatWeaponProfilesFor({ classId, paintedEquipment: false });
    return [
        { id: config.profileKinds.starter, kind: config.profileKinds.starter, ...starter },
        {
            id: config.profileKinds.raw,
            kind: config.profileKinds.raw,
            weaponProfile: null,
            smashProfile: null,
        },
        ...Object.entries(alternativeSelectedStances.weaponProfiles)
            .filter(([, profile]) => profile.classId === classId)
            .map(([weaponProfile]) => ({
                id: [config.profileKinds.configured, weaponProfile].join(config.separator),
                kind: config.profileKinds.configured,
                weaponProfile,
                smashProfile: null,
            })),
    ];
}

function aliasForPose(context, pose, originStance)
{
    const { pose: alias } = ResolvePlayerBookendPose(pose, { stance: originStance });
    return context.assembly.frames[alias] ? alias : preview.readyPose;
}

function virtualFrame(context, alias, weight, isContact)
{
    const frame = alias === config.defeatedPose
        ? context.defeatedFrame
        : context.assembly.frames[alias];
    return frame && {
        file: frame.path,
        weight,
        scale: rigRules.defaults.frameScale,
        offsetX: rigRules.defaults.offsetX,
        offsetY: rigRules.defaults.offsetY,
        isContact,
    };
}

function virtualGroup(context, groupId, aliases, durations, impact)
{
    const frames = aliases.map((alias, index) =>
        virtualFrame(context, alias, durations[index], index === impact)
    );
    if (frames.some(frame => !frame))
    {
        return null;
    }
    return {
        label: groupId,
        classId: context.classId,
        poseType: rigRules.defaults.poseType,
        poseScale: rigRules.defaults.poseScale,
        lockIdlePixelScale: rigRules.defaults.lockIdlePixelScale,
        triggers: [groupId],
        frames: frames.map((frame, index) => ({ ...frame, durationMs: durations[index] })),
    };
}

/**
 * Builds virtual groups from one game assembly; aliases stay outside serializable group objects.
 * @param {object} context Captured original or prepared source context.
 * @param {object} speed Native game timing supplied by the shared pacing owner.
 * @returns {object} UI groups and their parallel default-alias selection metadata.
 */
export function PlayerPreviewDefaultGroups(context, {
    speed = actionPacing().spriteSpeed,
    originStance = null,
} = {})
{
    const groups = {};
    const aliases = {};
    if (!context?.assembly)
    {
        return { groups, aliases };
    }
    for (const [groupId, sequence] of Object.entries(context.assembly.family.sequences))
    {
        const names = sequence.poses.map(pose => aliasForPose(context, pose, originStance));
        const timing = cardSequenceTiming(sequence, speed);
        const durations = SequenceFrameDurations(sequence, timing.totalMs);
        const group = virtualGroup(context, groupId, names, durations, sequence.impact);
        if (group)
        {
            groups[groupId] = group;
            aliases[groupId] = names;
        }
    }
    for (const name of Object.keys(context.assembly.heldFrames))
    {
        const groupId = config.heldPrefix + name;
        const duration = speed.lungeMs || rules.defaultActionMs;
        groups[groupId] = virtualGroup(context, groupId, [groupId], [duration]);
        aliases[groupId] = [groupId];
    }
    if (context.defeatedFrame)
    {
        const groupId = config.defeatedPose;
        groups[groupId] = virtualGroup(context, groupId, [groupId], [speed.reactionMs]);
        aliases[groupId] = [groupId];
    }
    return { groups, aliases };
}

/**
 * Reads only an explicitly selected virtual default, preserving every explicit-file selection.
 * @param {object} context Captured prepared source context.
 * @param {object} selection Parallel provenance and alias metadata from the Studio store.
 * @returns {object|null} The complete default frame, or null for an explicit group.
 */
export function PlayerPreviewDefaultFrame(context, selection)
{
    if (selection?.reference)
    {
        return context?.rawReady?.frame || null;
    }
    if (selection?.groupOrigin !== config.groupOrigins.virtual)
    {
        return null;
    }
    const alias = selection.defaultAliases?.[selection.frameIndex ?? preview.defaultFrameIndex];
    return alias === config.defeatedPose
        ? context?.defeatedFrame
        : context?.assembly?.frames[alias] || null;
}
