import { spriteRigRules as rules } from '../content/generated/spriteRigRules.js';
import { GearArmourGroupOf } from './gearEffects.js';

export const ArmourClipRules = rules.armourClips;
const { aliases, separator, variants, defaultArmour, idle } = ArmourClipRules;

function compile(group)
{
    const ends = [];
    let duration = 0;
    let contact = null;
    for (const frame of group.frames)
    {
        if (frame.isContact && contact === null)
        {
            contact = duration;
        }
        duration += frame.durationMs * (frame.weight ?? 1);
        ends.push(duration);
    }
    return {
        group,
        ends,
        duration,
        contact,
    };
}

/** Only an incoming attack fully absorbed by Block earns the contact animation. */
export function ArmourReactionFor(event, fallback)
{
    const { guard } = ArmourClipRules;
    if (event?.type === guard.damage && event.targetId === guard.player && event.isAttack === true
        && event.sourceId && event.sourceId !== event.targetId && Number.isFinite(event.amount)
        && event.blocked > 0 && event.amount === event.blocked)
    {
        return guard.reaction;
    }
    return fallback === guard.reaction ? null : fallback;
}

/** Select the Score groups matching the equipped body slot. */
export function ArmourClipsFor(rig, classId, armourId = defaultArmour)
{
    if (!rig)
    {
        return null;
    }
    const type = GearArmourGroupOf({ id: armourId, classId });
    const prefix = (variants[type] ?? type) + separator;
    const clips = new Map();
    for (const group of Object.values(rig.groups))
    {
        if (!group.frames?.length)
        {
            continue;
        }
        for (const key of group.triggers ?? [])
        {
            if (key.startsWith(prefix))
            {
                clips.set(key.slice(prefix.length), compile(group));
            }
        }
    }
    return clips.has(idle) ? clips : null;
}

/** Preserve the game's contact time, splitting the visual clock at Score's contact mark. */
function animationTime(clip, progress, sequence)
{
    const time = progress * clip.duration;
    if (clip.contact === null || !sequence?.impact)
    {
        return time;
    }
    const sum = (a, b) => a + b;
    const impact = sequence.durations.slice(0, sequence.impact).reduce(sum, 0)
        / sequence.durations.reduce(sum, 0);
    if (!(impact > 0 && impact < 1))
    {
        return time;
    }
    return progress < impact
        ? clip.contact * progress / impact
        : clip.contact + (clip.duration - clip.contact) * (progress - impact) / (1 - impact);
}

/** Sample a held pose, the repeating idle, or one finite action. */
export function SampleArmourClip(clips, action, progress, sequence = null)
{
    const clip = clips.get(aliases[action] ?? action) ?? clips.get(idle);
    const time = animationTime(clip, progress, sequence);
    const index = clip.ends.findIndex(end => time < end);
    const group = clip.group;
    const frame = group.frames[index < 0 ? group.frames.length - 1 : index];
    return { frame, group };
}
