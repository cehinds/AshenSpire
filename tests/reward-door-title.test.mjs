import test from 'node:test';
import assert from 'node:assert/strict';
import { RewardDoorTitle } from '../src/ui/rewardDoorTitle.js';
import { t } from '../src/ui/strings.js';

const TREASURE_SOURCE = 'treasure';
const COMBAT_SOURCE = 'combat';
const TREASURE_TITLE_ID = 'reward.door.title.treasure';
const DEFAULT_TITLE_ID = 'reward.door.title.default';

test('a treasure chest door has its own title, not the victory one', () =>
{
  const treasureTitle = RewardDoorTitle(TREASURE_SOURCE);
  assert.equal(treasureTitle, t(TREASURE_TITLE_ID));
  assert.notEqual(treasureTitle, t(DEFAULT_TITLE_ID));
  assert.doesNotMatch(treasureTitle, /victory/i);
});

test('a combat door without a receipt keeps the default title', () =>
{
  assert.equal(RewardDoorTitle(COMBAT_SOURCE), t(DEFAULT_TITLE_ID));
});

test('a won fight receipt still heads the door', () =>
{
  const receipt = { title: 'Won' };
  assert.equal(RewardDoorTitle(TREASURE_SOURCE, receipt), receipt.title);
});
