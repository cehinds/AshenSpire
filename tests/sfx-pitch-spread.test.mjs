// The pitch spread audio.js plays is the number authored in sfxVariance.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SFX_PITCH_SPREAD } from '../src/content/sfx.js';
import authored from '../games/ashenspire/content/sfxVariance.json' with { type: 'json' };
import words from './fixtures/sfx-pitch-spread.json' with { type: 'json' };

const { sfxVariance } = await import('../src/ui/audio.js');

test(words.title, () => {
  assert.equal(SFX_PITCH_SPREAD, authored.spread);
  assert.equal(sfxVariance.spread, authored.spread);
});
