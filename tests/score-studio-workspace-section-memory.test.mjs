// Each card section's own history: Undo steps the section back, Apply keeps it, and the other
// sections' keys are never touched (docs/design/studio-mockup-port.md, section label tools).
import test from 'node:test';
import assert from 'node:assert/strict';

const memory = await import(
  '../tools/score-studio/studio/workspace/inspector/sectionMemory.js'
);
const BASICS = 'E2';
const EFFECTS = 'E3';

function card(changes = {})
{
  return {
    id: 'fixture-card',
    rarity: 'common',
    class: 'colorless',
    effects: [{ op: 'damage', amount: 6 }],
    ...changes,
  };
}

test('a section reads only its own keys', () =>
{
  memory.ForgetSectionMemory();
  const slice = JSON.parse(memory.SliceOf(BASICS, card()));
  assert.deepEqual(slice, { class: 'colorless', rarity: 'common' });
  assert.deepEqual(JSON.parse(memory.SliceOf(EFFECTS, card())).effects.length, 1);
});

test('a change is tracked, Undo steps back one at a time to the saved state', () =>
{
  memory.ForgetSectionMemory();
  const def = card();
  const first = memory.TrackSection(BASICS, def);
  assert.equal(memory.SectionChanged(first), false);
  assert.equal(memory.StepBack(first), null);
  def.rarity = 'rare';
  memory.TrackSection(BASICS, def);
  def.rarity = 'epic';
  const tracked = memory.TrackSection(BASICS, def);
  assert.equal(memory.SectionChanged(tracked), true);
  assert.deepEqual(memory.ChangedKeys(tracked), ['rarity']);
  assert.equal(JSON.parse(memory.StepBack(tracked)).rarity, 'rare');
  assert.equal(JSON.parse(memory.StepBack(tracked)).rarity, 'common');
  assert.equal(memory.SectionChanged(tracked), false);
  assert.equal(memory.StepBack(tracked), null);
});

test('another section changing does not show as a change here', () =>
{
  memory.ForgetSectionMemory();
  const def = card();
  memory.TrackSection(BASICS, def);
  memory.TrackSection(EFFECTS, def);
  def.effects = [];
  assert.equal(memory.SectionChanged(memory.TrackSection(BASICS, def)), false);
  assert.equal(memory.SectionChanged(memory.TrackSection(EFFECTS, def)), true);
});

test('Apply keeps the state as saved and clears the history', () =>
{
  memory.ForgetSectionMemory();
  const def = card();
  memory.TrackSection(BASICS, def);
  def.rarity = 'rare';
  const tracked = memory.TrackSection(BASICS, def);
  memory.KeepSection(tracked);
  assert.equal(memory.SectionChanged(tracked), false);
  assert.equal(memory.StepBack(tracked), null);
  def.rarity = 'epic';
  memory.TrackSection(BASICS, def);
  assert.equal(JSON.parse(memory.StepBack(tracked)).rarity, 'rare');
});

test('Back to applied drops every change since the last Apply', () =>
{
  memory.ForgetSectionMemory();
  const def = card();
  memory.TrackSection(BASICS, def);
  def.rarity = 'rare';
  memory.TrackSection(BASICS, def);
  def.rarity = 'epic';
  const tracked = memory.TrackSection(BASICS, def);
  assert.equal(JSON.parse(memory.BackToSaved(tracked)).rarity, 'common');
  assert.equal(memory.SectionChanged(tracked), false);
});

test('each card has its own memory', () =>
{
  memory.ForgetSectionMemory();
  const first = card();
  const second = card({ id: 'bash' });
  memory.TrackSection(BASICS, first);
  memory.TrackSection(BASICS, second);
  first.rarity = 'rare';
  assert.equal(memory.SectionChanged(memory.TrackSection(BASICS, first)), true);
  assert.equal(memory.SectionChanged(memory.TrackSection(BASICS, second)), false);
});

test('a change with no recorded edit is the starting state, not an edit', () =>
{
  memory.ForgetSectionMemory();
  const def = card();
  memory.TrackSection(BASICS, def, 1);
  def.rarity = 'rare';
  assert.equal(memory.SectionChanged(memory.TrackSection(BASICS, def, 1)), false);
  def.rarity = 'epic';
  const tracked = memory.TrackSection(BASICS, def, 2);
  assert.equal(memory.SectionChanged(tracked), true);
  assert.equal(JSON.parse(memory.StepBack(tracked)).rarity, 'rare');
});

test('Card basics memory keeps school fields and the derived target and HP cost', async () =>
{
  const { SliceOf, SetSectionDerivedReader } = await import(
    '../tools/score-studio/studio/workspace/inspector/sectionMemory.js'
  );
  const BASICS = 'E2';
  const TARGET = 'enemy';
  const HP_COST = 2;
  SetSectionDerivedReader('target', () => TARGET);
  SetSectionDerivedReader('hpCost', () => HP_COST);
  const card = {
    id: 'target-card',
    damageSchool: 'fire',
    magicShare: 0.5,
    effects: [
      {
        op: 'damage',
        target: TARGET,
      },
    ],
  };
  const slice = JSON.parse(SliceOf(BASICS, card));
  SetSectionDerivedReader('target', null);
  SetSectionDerivedReader('hpCost', null);
  assert.equal(slice.damageSchool, 'fire');
  assert.equal(slice.magicShare, 0.5);
  assert.equal(slice['@target'], TARGET);
  assert.equal(slice['@hpCost'], HP_COST);
});
