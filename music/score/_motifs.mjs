// music/score/_motifs.mjs — the lore, as three short melodies every track can quote.
//
// docs/LORE.md in one breath: the Sovereign Ember is a coal fed on NAMES; at
// death your name was written into the fire, and the writing was the fuel. The
// Burning was the fire calling in every promised name at once. The corrupted
// are names it has not finished reading. The Forsaken are the names nobody
// ever wrote, and so the only ones who can climb.
//
// So the score has three motifs, and each track is built from them:
//
//   EMBER    — the starving fire. A semitone that climbs and cannot hold, then
//              a fall of a tritone: heat reaching up, then collapsing inward
//              (LORE §2: "the cities burned toward their towers").
//              Organ, low strings or bells. Never sung.
//
//   NAMES    — the written dead. A slow descending line in the choir, the only
//              voices in the score, because the choir IS the names. It is left
//              unfinished (the last note is dropped) everywhere except where a
//              flame is relit, because the Blight is "a name the fire has not
//              quite finished reading". Victory is the one place it completes.
//
//   GOLDBOUGH — the kingdom at its height, remembered. Owner, 2026-09-26: "a
//              quiet cello that's an echo of great prosperity suddenly snuffed
//              out like flame". A warm, noble phrase that rises in the MAJOR
//              (the Goldbough before the Burning) and is cut off dead on its
//              way up, before the peak it is reaching for: the release is a
//              pinch, not a fade. What remains is the room's reverb dying and,
//              under it, a faint low ember. Solo cello, quiet. Written with
//              snuffed() below, which places the phrase and the cut.
//
//   FORSAKEN — the climber, whose name was never written. Solo cello, never a
//              voice: an open fifth (a blank medallion, "cold iron, blank on
//              both faces") that rises a minor third and settles. Heard alone,
//              or against EMBER when a boss makes its offer.
//
// Intervals are semitones from a root; `motif(root, which)` returns [midi, beats]
// pairs for Score.line(). Keep quotations literal enough to recognise; vary
// rhythm and register, not the intervals.

import { n, Score } from '../../tools/score/compose.mjs';
import { BEDS, SCALES } from '../../src/content/music.js';
import { AudioMix, AudioStep } from '../../src/content/audioRouting.js';
import scoreData from './_motifs.json' with { type: 'json' };

const { shapes, cut, floor, limits, tuning, words } = scoreData;
const { note, harmony, drone, pulse } = AudioMix;
const hzMidi = hz => tuning.concertMidi
    + tuning.semitones * Math.log2(hz / tuning.concertPitch);
export const MOTIFS = Object.keys(shapes);

export function motif(root, which, { stretch = 1, unfinished = false } = {})
{
    const shape = shapes[which];
    if (!Array.isArray(shape) || !shape.length || (unfinished && shape.length === 1))
    {
        throw new Error([words.badMotif, which].join());
    }
    const notes = shape.map(([offset, beats]) => [n(root) + offset, beats * stretch]);
    return unfinished
        ? notes.slice(0, -1)
        : notes;
}

// Cut the final note short and optionally leave a low ember under the silence.
export function snuffed(score, beat, root, options = {})
{
    const settings = { ...cut, ...options };
    const { instrument, stretch, vel, pan, rev, tail } = settings;
    const notes = motif(root, settings.motif, { stretch });
    let at = beat;
    notes.forEach(([pitch, length], i) =>
    {
        const last = i === notes.length - 1;
        const gate = last
            ? settings.cutAt
            : settings.gate;
        score.note(instrument, at, length * gate, pitch, {
            vel: last
                ? vel * settings.accent
                : vel,
            pan,
            rev,
            a: settings.attack,
            r: last
                ? settings.lastRelease
                : settings.release,
        });
        at += last
            ? length * settings.cutAt
            : length;
    });
    if (settings.ember)
    {
        score.note(tail.instrument, at, settings.emberBeats, n(root) + tail.offset, tail.note);
    }
    return at;
}

function selectedBed(context, variant)
{
    const bed = BEDS[context] ?? BEDS.map;
    const v = bed.variants?.[variant % bed.variants.length];
    if (!v || !Number.isFinite(v.cadence) || v.cadence <= 0 || !SCALES[v.scale]?.length)
    {
        throw new Error([words.badBed, context, variant].join());
    }
    return { bed, v };
}

export function ingame(context, variant = 0)
{
    const { bed, v } = selectedBed(context, variant);
    return {
        bpm: tuning.millisecondsPerMinute / v.cadence,
        root: Math.round(hzMidi(v.root)),
        scale: SCALES[v.scale],
        lift: v.lift || note.defaultLift,
        pulse: !!bed.pulse,
    };
}

function walk(score, variant, step, beat, gain)
{
    const { hz, wave, fifth } = AudioStep(variant, SCALES[variant.scale], step);
    score.note(floor.instrument, beat, 1, hzMidi(hz), {
        wave,
        vel: note.level * gain,
        pan: note.pan,
        rev: note.reverb,
    });
    if (fifth)
    {
        score.note(floor.harmony, beat, 1, hzMidi(hz * harmony.ratio), {
            wave: harmony.wave,
            vel: harmony.level * gain,
            pan: harmony.pan,
            rev: harmony.reverb,
        });
    }
}

function bassNote(score, variant, beat, vel)
{
    const { instrument, beats, offset, pan, rev, a, r } = floor.bass;
    const pitch = Math.round(hzMidi(variant.root)) + offset;
    score.note(instrument, beat, beats, pitch, {
        vel,
        pan,
        rev,
        a,
        r,
    });
}

function heartbeat(score, v, from, to, gain)
{
    const every = Math.max(pulse.minimumMs, v.cadence / pulse.beatsPerStep) / v.cadence;
    if (!Number.isFinite(every) || every < limits.minimumPulseBeats || every <= 0)
    {
        throw new Error(words.badPulse);
    }
    const pitch = hzMidi(v.root / pulse.rootDivisor);
    for (let beat = from; beat < to - limits.epsilon; beat += every)
    {
        score.note(floor.pulse, beat, every, pitch, {
            vel: pulse.level * gain,
            pan: pulse.pan,
            rev: pulse.reverb,
        });
    }
}

// The recording and the game use the same scale, octave pattern and harmony.
export function inGameBeat(score, context, options = {})
{
    const { variant = 0, from = 0, to = score.beats, level = floor.level } = options;
    const { bed, v } = selectedBed(context, variant);
    const gain = floor.scale * level;
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to > limits.beats)
    {
        throw new Error(words.badScore);
    }
    for (let step = 0, beat = from; beat < to; step++, beat++)
    {
        walk(score, v, step, beat, gain);
        if (options.bass !== false && step % floor.bass.every === 0)
        {
            bassNote(score, v, beat, options.bassVel ?? floor.bass.vel);
        }
    }
    if (options.drone !== false && bed.drone !== false)
    {
        score.note(floor.drone, from, to - from, hzMidi(v.root / drone.rootDivisor), {
            vel: drone.level * gain,
            pan: floor.dronePan,
            rev: floor.droneRev,
        });
    }
    if (options.thump !== false && bed.pulse)
    {
        heartbeat(score, v, from, to, gain);
    }
}

function phrase(score, root, part)
{
    const { instrument, beat, last } = part;
    const line = motif(root, part.motif, part).slice(0, part.limit);
    if (part.holdLast !== undefined)
    {
        line.at(-1)[1] = part.holdLast;
    }
    for (const [offset, length] of part.append ?? [])
    {
        line.push([root + offset, length]);
    }
    if (last)
    {
        const [pitch, length] = line.pop();
        const end = score.line(instrument, beat, line, part);
        score.note(instrument, end, length * last.shorten, pitch, {
            ...part.note,
            r: last.release,
        });
        return;
    }
    score.line(instrument, beat, line, part);
}

function playPart(score, key, part)
{
    const root = key + part.root;
    if (part.cut)
    {
        snuffed(score, part.beat, root, part);
    }
    else if (part.motif)
    {
        phrase(score, root, part);
    }
    else
    {
        score.note(part.instrument, part.beat, part.beats, root, part.note);
    }
}

export function Arrange(track)
{
    if (!Object.hasOwn(BEDS, track.bed) || !Object.hasOwn(BEDS, track.context)
        || !/^[\w-]+$/.test(track.context))
    {
        throw new Error([words.badBed, track.bed].join());
    }
    const song = ingame(track.bed, track.variant);
    const bpm = song.bpm * track.tempoMultiplier;
    const score = new Score({ ...track, bpm });
    const seconds = score.beats * tuning.millisecondsPerMinute / bpm / 1000;
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > limits.seconds
        || !Number.isFinite(track.transpose) || !Number.isFinite(bpm) || bpm <= 0)
    {
        throw new Error([words.badScore, track.context].join());
    }
    inGameBeat(score, track.bed, { ...track.floor, variant: track.variant });
    for (const part of track.parts)
    {
        playPart(score, song.root, part);
    }
    for (const event of score.events)
    {
        if (!event.inst || !Number.isFinite(event.beat) || !Number.isFinite(event.beats)
            || !Number.isFinite(event.midi) || event.beats <= 0)
        {
            throw new Error([words.badScore, track.context, event.beat].join());
        }
        event.midi += track.transpose;
    }
    return score;
}
