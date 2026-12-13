import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { ScoreSpritePath } from '../tools/score-sprite-files.mjs';
import { ArmourClipsFor, SampleArmourClip } from '../src/model/armourClips.js';
import { GetActorSpriteRig } from '../src/model/spriteRigOverrides.js';
import { alternativeCardAnimationFamily } from '../src/model/cardAnimationFamily.js';
import { CreateArmourPlayback } from '../src/ui/armourPlayback.js';

import sample from './fixtures/hero-frames.json' with { type: 'json' };

const { actor, variants, keys, names, play, slash, separator } = sample;
const rig = GetActorSpriteRig(actor);

test(names.weights, () =>
{
    assert.equal(ArmourClipsFor(GetActorSpriteRig(sample.other), sample.other), null);
    for (const [armour, variant] of variants)
    {
        const clips = ArmourClipsFor(rig, actor, armour);
        assert.equal(clips.size, keys.length);
        let frames = 0;
        for (const { group } of clips.values())
        {
            for (const frame of group.frames)
            {
                frames++;
                assert.ok(frame.file.includes(slash + variant + separator));
                assert.ok(existsSync(ScoreSpritePath(process.cwd(), frame.file)));
                if (frame.quietFile)
                {
                    assert.ok(existsSync(ScoreSpritePath(process.cwd(), frame.quietFile)));
                }
            }
        }
        assert.equal(frames, sample.frames);
    }
});

test(names.classes, () =>
{
    for (const id of sample.classes)
    {
        const files = new Set();
        for (const [armour] of variants)
        {
            const clips = ArmourClipsFor(GetActorSpriteRig(id), id, armour);
            assert.equal(clips.size, keys.length);
            for (const key of keys)
            {
                const clip = clips.get(key);
                assert.ok(clip?.duration > 0);
                for (const frame of clip.group.frames)
                {
                    for (const path of [frame.file, frame.quietFile].filter(Boolean))
                    {
                        assert.ok(path.startsWith(sample.folder + id + slash + id + separator + key + separator));
                        assert.ok(existsSync(ScoreSpritePath(process.cwd(), path)));
                        files.add(path);
                    }
                }
            }
        }
        assert.equal(files.size, sample.files);
    }
});

test(names.timing, () =>
{
    const { sequences } = alternativeCardAnimationFamily(actor).family;
    for (const [armour] of variants)
    {
        const clips = ArmourClipsFor(rig, actor, armour);
        for (const name of Object.keys(sequences))
        {
            const sequence = sequences[name];
            const { durations, impact } = sequence;
            const add = (a, b) => a + b;
            const progress = durations.slice(0, impact).reduce(add, 0) / durations.reduce(add, 0);
            if (impact)
            {
                assert.ok(SampleArmourClip(clips, name, progress, sequence).frame.isContact, name);
            }
        }
    }
});

test(names.motion, async () =>
{
    const player = CreateArmourPlayback(actor, play.armor, async file => file);
    await player.preload();
    const base = { now: 0, rest: play.rest, hurt: null };
    const read = state => player.read({ ...base, ...state }).file;
    assert.notEqual(read({}), read({ now: play.tick }));
    assert.equal(read({}), read({ now: play.tick, freeze: true }));
    assert.match(read({ hurt: play.half }), /medium-react/);
    assert.match(read({
        playing: { action: play.action, duration: play.duration, sequence: {} },
        elapsed: play.duration * play.half,
        quiet: true,
    }), /-quiet.webp$/);
    assert.match(read({ rest: play.fallen }), /defeated-01/);
    assert.match(read({ rest: play.fallen, now: play.end }), /defeated-24/);
    assert.equal(player.moving(), false);
});
