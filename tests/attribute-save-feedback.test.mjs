// The Studio's save feedback: every toast text exists, and every tone it uses is a toast tone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-save-feedback.json' with { type: 'json' };
import studioKit from '../tools/score-studio/studio/kit/systemsStudio.json' with { type: 'json' };
import toastConfig from '../tools/score-studio/studio/toast.json' with { type: 'json' };
import { SystemsText } from '../tools/score-studio/studio/kit/systemsText.js';

test(fixture.names.texts, () =>
{
    const missing = fixture.toastTexts.filter(path => SystemsText(path) === path);
    assert.deepEqual(missing, []);
});

test(fixture.names.tones, () =>
{
    const known = Object.keys(toastConfig.tones);
    const unknown = Object.values(studioKit.toastLevels).filter(tone => !known.includes(tone));
    assert.deepEqual(unknown, []);
    fixture.tones.forEach(tone => assert.ok(studioKit.toastLevels[tone], tone));
});
