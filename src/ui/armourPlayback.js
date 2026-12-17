import { ArmourClipsFor, ArmourClipRules, SampleArmourClip } from '../model/armourClips.js';
import { GetActorSpriteRig } from '../model/spriteRigOverrides.js';

const { baseHeight, idle, defeated, reaction, aliases, holdPrefix, guard } = ArmourClipRules;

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
    let held = null;
    let heldSince = 0;

    const pending = new Map();
    const primed = new Map();
    let deferred = false;
    let frozen = false;
    let nextFrame = 0;
    let waiting;

    function fetchFrame(file)
    {
        if (images.has(file))
        {
            return images.get(file);
        }
        if (!pending.has(file))
        {
            const task = load(file).then(image => { images.set(file, image); return image; })
                .finally(() => pending.delete(file));
            pending.set(file, task);
        }
        return pending.get(file);
    }

    // Previews can request the whole set. Live stages need only idle, the
    // first pose of each action, guard entry and the precise impact frames.
    function preload({ progressive = false } = {})
    {
        deferred = progressive;
        primed.clear();
        const tasks = [];
        for (const [name, { group }] of clips)
        {
            group.frames.forEach((frame, index) =>
            {
                if (!deferred || name === idle || !index || frame.isContact
                    || (name === guard.action && index < guard.entryFrames)
                    || (name === defeated && index === group.frames.length - 1))
                {
                    tasks.push(fetchFrame(frame.file));
                    if (frame.quietFile)
                    {
                        tasks.push(fetchFrame(frame.quietFile));
                    }
                }
            });
        }
        return Promise.allSettled(tasks);
    }

    function source(frame)
    {
        return quiet && frame.quietFile ? frame.quietFile : frame.file;
    }

    function sample(action, progress, sequence)
    {
        const result = SampleArmourClip(clips, action, progress, sequence);
        const { group } = result;
        const { frames } = group;
        if (deferred && !frozen && primed.get(group) !== quiet)
        {
            primed.set(group, quiet);
            void Promise.allSettled(frames.map(frame => fetchFrame(source(frame))));
        }
        let frame = result.frame;
        let file = source(frame);
        waiting = pending.get(file);
        if (!images.has(file) && deferred)
        {
            // Stay in this action while cold frames arrive. Never show a
            // later impact early or use offsets from a different crop.
            let index = frames.indexOf(frame);
            while (index > 0 && !images.has(file))
            {
                frame = frames[--index];
                file = source(frame);
            }
        }
        const image = images.get(file);
        return image ? { frame, group, image, file } : null;
    }

    function hold(action, now, freeze)
    {
        const name = aliases[action] ?? action;
        const loop = clips.has(holdPrefix + name) ? holdPrefix + name : idle;
        if (held !== loop)
        {
            held = loop;
            heldSince = now;
        }
        moving = !freeze;
        let age = Math.max(0, now - heldSince);
        if (!freeze && name === guard.action && clips.has(name))
        {
            const entry = guardEntryMs();
            if (age < entry)
            {
                return enterGuard(age / entry);
            }
            age -= entry;
        }
        const duration = clips.get(loop).duration;
        const phase = age % duration;
        const end = clips.get(loop).ends.find(time => time > phase);
        nextFrame = now + (end - phase);
        return sample(loop, freeze ? 0 : phase / duration);
    }

    function guardEntryMs()
    {
        const clip = clips.get(guard.action);
        return clip.ends[guard.entryFrames - 1] ?? clip.contact ?? clip.duration;
    }

    function enterGuard(progress)
    {
        const clip = clips.get(guard.action);
        const time = Math.min(progress * guardEntryMs(), guardEntryMs() - 1);
        return sample(guard.action, time / clip.duration);
    }

    function read(state)
    {
        const { now, freeze, rest, playing, elapsed, bodyReaction, hurt, stance } = state;
        moving = false;
        nextFrame = 0;
        frozen = freeze;
        quiet = !!(state.quiet || freeze);
        if (rest === defeated)
        {
            held = null;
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
            const kind = bodyReaction.kind;
            if (kind !== guard.reaction && aliases[kind] === guard.action)
            {
                return hold(stance || rest, now, freeze);
            }
            return sample(
                kind,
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
            const key = sequence.action || action;
            if ((aliases[key] ?? key) === guard.action && clips.has(guard.action))
            {
                // A confirmed stance may arrive before the card's visual beat.
                // Share its clock so the raise only plays once.
                if ((aliases[stance || rest] ?? stance ?? rest) === guard.action)
                {
                    return hold(guard.action, now, freeze);
                }
                return enterGuard(elapsed / duration);
            }
            return sample(key, elapsed / duration, sequence);
        }
        return hold(stance || rest, now, freeze);
    }
    return {
        read,
        preload,
        readyPose: () => sample(idle, 0),
        pendingFrame: () => waiting,
        moving: () => moving,
        nextFrame: () => nextFrame,
    };
}
