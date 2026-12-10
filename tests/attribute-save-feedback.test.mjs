// The Studio's save feedback: every toast text exists, and every tone it uses is a toast tone.
import test from 'node:test';
import assert from 'node:assert/strict';
import studioKit from '../tools/score-studio/studio/kit/systemsStudio.json' with { type: 'json' };
import toastConfig from '../tools/score-studio/studio/toast.json' with { type: 'json' };
import { SystemsText } from '../tools/score-studio/studio/kit/systemsText.js';

const TOAST_TEXTS = [
    'attributes.toasts.saved',
    'attributes.toasts.saveFailed',
    'attributes.toasts.saveInvalid',
    'attributes.toasts.saveRebuildFailed',
];

test('every save toast has a text', () =>
{
    const missing = TOAST_TEXTS.filter(path => SystemsText(path) === path);
    assert.deepEqual(missing, []);
});

test('every tone the Studio names is one the toast stack draws', () =>
{
    const known = Object.keys(toastConfig.tones);
    const unknown = Object.values(studioKit.toastLevels).filter(tone => !known.includes(tone));
    assert.deepEqual(unknown, []);
    assert.ok(studioKit.toastLevels.warning);
    assert.ok(studioKit.toastLevels.success);
});
