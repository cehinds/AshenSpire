import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { ScoreSpritePath } from '../tools/score-sprite-files.mjs';
import { ArmourClipsFor, ArmourReactionFor, ArmourClipRules, SampleArmourClip } from '../src/model/armourClips.js';
import { GetActorSpriteRig } from '../src/model/spriteRigOverrides.js';
import { alternativeCardAnimationFamily } from '../src/model/cardAnimationFamily.js';
import { CreateArmourPlayback } from '../src/ui/armourPlayback.js';

import sample from './fixtures/hero-frames.json' with { type: 'json' };

const { actor, variants, keys, names, play, slash, separator } = sample;
const rig = GetActorSpriteRig(actor);

test(names.streaming, async () =>
{
    for (const id of [actor, ...sample.classes])
    {
        const files = new Set();
        const player = CreateArmourPlayback(id, play.armor, async file =>
        {
            assert.ok(!files.has(file));
            files.add(file);
            return file;
        });
        const results = await player.preload({ progressive: true });
        assert.ok(results.every(item => item.value));
        assert.ok(files.size < sample.files * play.half);
        const clips = ArmourClipsFor(GetActorSpriteRig(id), id, play.armor);
        const group = clips.get(play.action).group;
        const playing = { action: play.action, duration: play.duration, sequence: {} };
        const state = { now: 0, rest: play.rest, hurt: null };
        assert.ok(player.read(state).image);
        assert.ok(player.nextFrame() > state.now);
        assert.ok(!files.has(group.frames[1].file));
        const action = { ...state, playing, elapsed: play.tick };
        const cold = player.read(action);
        assert.equal(cold.frame, group.frames[0]);
        assert.equal(cold.file, cold.image);
        assert.equal(player.nextFrame(), 0);
        assert.ok(group.frames.every(frame => files.has(frame.file)));
        await Promise.resolve();
        const target = SampleArmourClip(clips, play.action, play.tick / play.duration);
        assert.equal(player.read(action).frame, target.frame);
        assert.equal(player.read({ ...state, freeze: true, rest: play.fallen }).frame,
            clips.get(play.fallen).group.frames.at(-1));
    }
});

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

test(sample.guardTest.name, async () =>
{
    const g = sample.guardTest;
    const { targetId, sourceId, type, amount } = g;
    const event = { targetId, sourceId, type, amount, blocked: amount, isAttack: true };
    assert.equal(ArmourReactionFor(event, null), g.contact);
    assert.equal(ArmourReactionFor({ ...event, blocked: amount - 1 }, null), null);
    assert.equal(ArmourReactionFor({ ...event, amount: 0, blocked: 0 }, g.contact), null);
    assert.equal(ArmourReactionFor({ ...event, isAttack: false }, null), null);
    assert.equal(ArmourReactionFor({ ...event, targetId: sourceId }, null), null);
    for (const id of [actor, ...sample.classes])
    {
        const player = CreateArmourPlayback(id, play.armor, async file => file);
        await player.preload();
        const clips = ArmourClipsFor(GetActorSpriteRig(id), id, play.armor);
        const base = { stance: g.guardStance, rest: play.rest, hurt: null };
        const read = (now, extra) => player.read({ ...base, now, ...extra });
        const block = clips.get(g.block);
        const idle = clips.get(g.idle);
        const playing = { action: g.action, duration: g.defenseTime, sequence: {} };
        assert.equal(read(0).frame, block.group.frames[0]);
        assert.equal(read(g.entryEnd).frame, block.group.frames[ArmourClipRules.guard.entryFrames - 1]);
        assert.equal(read(g.defenseTime, { playing, elapsed: 0 }).group, idle.group);
        const bodyReaction = { kind: g.contact, elapsed: block.contact, duration: block.duration };
        assert.ok(read(g.cycle, { bodyReaction }).frame.isContact);
        assert.equal(read(g.cycle + g.tick).group, idle.group);
        for (const stance of g.stances)
        {
            const start = g.cycle + g.defenseTime;
            const frames = new Set();
            for (let i = 0; i < g.frameCount; i++)
            {
                const pose = read(start + i * g.tick, { stance });
                assert.ok(pose.file.includes(ArmourClipRules.holdPrefix));
                assert.equal(pose.frame.isContact, false);
                frames.add(pose.file);
            }
            assert.equal(frames.size, g.frameCount);
            assert.equal(read(start + g.cycle, { stance, freeze: true }).file,
                read(start + g.cycle + g.tick, { stance, freeze: true }).file);
            assert.equal(player.moving(), false);
        }
    }
});
