import { ArmourClipsFor, ArmourClipRules, SampleArmourClip } from '../model/armourClips.js';
import { GetActorSpriteRig } from '../model/spriteRigOverrides.js';

const { baseHeight, idle, defeated, reaction } = ArmourClipRules;

/** Keep a common body scale and ground point across the cropped Score Studio frames. */
export function ArmourPlacement(sample, image, height, anchor, floor, rig)
{
    const { frame, group } = sample;
    const unit = height / baseHeight;
    const scale = unit * (group.poseScale ?? 1);
    const h = baseHeight * (frame.scale ?? 1) * scale;
    const width = h * image.naturalWidth / image.naturalHeight;
    const x = anchor + rig.anchorX + (frame.offsetX ?? 0) * scale;
    const y = floor + rig.anchorY + (frame.offsetY ?? 0) * scale;
    return {
        left: x - width * ArmourClipRules.centerRatio,
        top: y - h,
        width,
        height: h,
        body: {
            headY: floor - height + rig.anchorY,
            feetY: floor + rig.anchorY,
            source: group.label,
        },
    };
}

/** Reuse the stage clocks for cards and reactions. Idle loops and defeat holds its last frame. */
export function CreateArmourPlayback(classId, armourId, load)
{
    if (!armourId)
    {
        return null;
    }
    const clips = ArmourClipsFor(GetActorSpriteRig(classId), classId, armourId);
    if (!clips)
    {
        return null;
    }
    const images = new Map();
    let start = null;
    let falling = false;
    let moving = false;
    let quiet = false;

    async function preload()
    {
        const tasks = [];
        for (const { group } of clips.values())
        {
            for (const frame of group.frames)
            {
                const files = [frame.file, frame.quietFile].filter(Boolean);
                for (const file of files)
                {
                    tasks.push(load(file).then(image => images.set(file, image)));
                }
            }
        }
        return Promise.allSettled(tasks);
    }

    function sample(action, progress, sequence)
    {
        const result = SampleArmourClip(clips, action, progress, sequence);
        const file = quiet && result.frame.quietFile ? result.frame.quietFile : result.frame.file;
        const image = images.get(file);
        return image ? { ...result, image, file } : null;
    }

    function read(state)
    {
        const { now, freeze, rest, playing, elapsed, bodyReaction, hurt, stance } = state;
        moving = false;
        quiet = state.quiet || freeze;
        if (rest === defeated)
        {
            if (!falling)
            {
                start = now;
                falling = true;
            }
            const duration = clips.get(defeated)?.duration;
            const progress = freeze || !duration ? 1 : (now - start) / duration;
            moving = progress < 1;
            return sample(defeated, progress);
        }
        falling = false;
        start = null;
        if (bodyReaction)
        {
            return sample(
                bodyReaction.kind,
                bodyReaction.elapsed / bodyReaction.duration,
                bodyReaction.sequence,
            );
        }
        if (hurt !== null)
        {
            return sample(reaction, hurt);
        }
        if (playing)
        {
            const { action, sequence, duration } = playing;
            return sample(sequence.action || action, elapsed / duration, sequence);
        }
        if (stance || rest !== idle)
        {
            return sample(stance || rest, 0);
        }
        moving = !freeze;
        const duration = clips.get(idle).duration;
        return sample(idle, freeze ? 0 : (now % duration) / duration);
    }
    return {
        read,
        preload,
        readyPose: () => sample(idle, 0),
        moving: () => moving,
    };
}
