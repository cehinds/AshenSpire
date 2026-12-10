// Codex review on PR #2835: a finesse card's static face reads DEX but must use the physical-damage weight, not the Block weight.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const READING = JSON.parse(readFileSync(
    new URL('../games/ashenspire/content/balanceStanceReading.json', import.meta.url),
    'utf8',
));
const PHYSICAL_DAMAGE_CHANNEL = 'ar';
const CHANNEL_PICK = new RegExp([
    String.raw`magicHit\s*\?\s*FACE_OWN_STANCE\.magicChannel`,
    String.raw`\s*:\s*FACE_OWN_STANCE\.physicalChannel`,
].join(''));

test('static faces weight a finesse hit on the physical-damage channel', () => {
  const src = readFileSync(new URL('../src/model/playingCard.js', import.meta.url), 'utf8');
  const ownStance = Object.values(READING).find((value) => value?.physicalChannel);
  assert.equal(ownStance.physicalChannel, PHYSICAL_DAMAGE_CHANNEL);
  assert.match(src, CHANNEL_PICK);
  assert.match(src, /ChannelWeight\(faceEffects, damageChannel\)/);
  assert.doesNotMatch(src, /finesseHit \? 'dr' : 'ar'/);
});
