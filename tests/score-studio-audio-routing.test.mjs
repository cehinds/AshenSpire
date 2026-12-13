import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { installWebAudioStub, stubGraph } from '../tools/webaudio-stub.mjs';
import { Arrange } from '../music/score/_motifs.mjs';
import { AudioEvents, AudioMix, AudioScreens, RoutedSounds } from '../src/content/audioRouting.js';
import { BEDS } from '../src/content/music.js';
import { resolveRecipe } from '../src/content/sfx.js';
import { playBeatCues } from '../src/ui/fx.js';
import { sfx } from '../src/ui/sfx.js';
import {
    SettingsDocument,
} from '../tools/score-studio/studio/workspace/settingsLibrary/document.js';
import {
    AudioProblems,
} from '../tools/score-studio/studio/workspace/settingsLibrary/audioValidation.js';
import links from '../docs/score-studio/settings-sources/audio.json'
    with { type: 'json' };
import fixture from './fixtures/score-studio-audio-routing.json' with { type: 'json' };
import playback from './fixtures/music-playback.json' with { type: 'json' };

const [ scoreFiles, updateScore, badAudio, eventRouting, webAudio, soundIds ] = fixture.names;
const locate = file => import.meta.resolve(fixture.root + file);
const source = file => readFileSync(fileURLToPath(locate(file)), fixture.encoding);
const read = file => JSON.parse(source(file));

test(scoreFiles, async () =>
{
    for (const [key, [file]] of Object.entries(links))
    {
        const data = read(file);
        assert.deepEqual(AudioProblems(file, data), [], file);
        if (key === fixture.shared || !key.endsWith(fixture.suffix))
        {
            continue;
        }
        const { context, default: score } = await import(locate(key));
        assert.ok(Object.hasOwn(BEDS, context), context);
        assert.deepEqual(score.toJSON(), Arrange(data).toJSON(), key);
        assert.ok(score.events.length);
    }
});

test(updateScore, () =>
{
    const doc = new SettingsDocument(fixture.example, source(fixture.example));
    const before = Arrange(doc.data);
    doc.Set(fixture.tempo, doc.data.tempoMultiplier * fixture.multiplier);
    doc.Set(fixture.transpose, doc.data.transpose + fixture.semitones);
    doc.Set(fixture.lead, fixture.instrument);
    const after = Arrange(JSON.parse(doc.text));
    assert.equal(after.bpm, before.bpm * fixture.multiplier);
    assert.ok(after.events.some(event => event.inst === fixture.instrument));
    assert.equal(after.events[0].midi, before.events[0].midi + fixture.semitones);
    while (doc.undo.length)
    {
        doc.Step(doc.undo, doc.redo);
    }
    assert.deepEqual(Arrange(doc.data).toJSON(), before.toJSON());
});

test(badAudio, () =>
{
    const data = read(fixture.mixerFile);
    data.mixer.note.wave = fixture.invalidWave;
    data.mixer.pulse.stop = 0;
    data.screens.startup = '';
    assert.ok(AudioProblems(fixture.mixerFile, data).length > 1);
    const track = read(fixture.example);
    track.parts[0].instrument = fixture.invalidWave;
    assert.ok(AudioProblems(fixture.example, track).length);
    const shared = read(fixture.motifFile);
    shared.shapes.ember = [];
    assert.ok(AudioProblems(fixture.motifFile, shared).length);
    assert.deepEqual(AudioProblems(fixture.invalidFile, null), []);
});

test(eventRouting, t =>
{
    const previous = AudioEvents.beat.deckShuffle;
    const count = sfx.recent.length;
    t.after(() =>
    {
        AudioEvents.beat.deckShuffle = previous;
        sfx.recent.length = count;
    });
    AudioEvents.beat.deckShuffle = fixture.other;
    playBeatCues([fixture.turnEvent]);
    assert.equal(sfx.recent.at(-1), fixture.other);
    const channel = { play: (...args) => args };
    const routed = RoutedSounds(channel, fixture.routes);
    assert.deepEqual(routed.play(fixture.variant, fixture.options), [
        fixture.expected,
        fixture.options,
    ]);
});

test(webAudio, async t =>
{
    installWebAudioStub();
    const { initAudio } = await import('../src/ui/audio.js');
    const { master, note } = AudioMix;
    const { level } = note;
    t.after(() =>
    {
        AudioMix.master = master;
        note.level = level;
    });
    AudioMix.master = fixture.gain;
    note.level = fixture.level;
    const engine = initAudio(playback.enabled);
    t.after(() => engine.stopMusic(0));
    engine.music(AudioScreens.title);
    const graph = stubGraph();
    const firstGain = graph.nodes.find(node => node.kind === fixture.master);
    assert.equal(firstGain.gain.value, fixture.gain);
    assert.ok(graph.gainTargets.includes(fixture.level));
});

function values(data)
{
    return Object.values(data).flatMap(item => typeof item === typeof ''
        ? [item]
        : values(item));
}

test(soundIds, () =>
{
    for (const bed of values(AudioScreens))
    {
        assert.ok(bed === fixture.regional || Object.hasOwn(BEDS, bed), bed);
    }
    for (const cue of values(AudioEvents))
    {
        assert.equal(resolveRecipe(cue).fellBack, false, cue);
    }
});
