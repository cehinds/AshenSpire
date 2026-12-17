// Counter stacks are an Add feature effect and a quick chip, and the score counts the stacks.
// The card and expected numbers come from tests/fixtures/studio-counter-stacks-feature.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CardDefinitionToScoreFace } from '../src/model/cardUpgradeCp.js';

const HERE = import.meta.url;
const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-counter-stacks-feature.json', HERE));
const EDITS_URL = '../tools/score-studio/studio/cardInspectorEdits.json';
const EDITS_PATH = fileURLToPath(new URL(EDITS_URL, HERE));
const SCORING_URL = '../tools/score-studio/saved-scoring.json';
const SCORING_PATH = fileURLToPath(new URL(SCORING_URL, HERE));
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const editTable = JSON.parse(readFileSync(EDITS_PATH, 'utf8'));
const scoring = JSON.parse(readFileSync(SCORING_PATH, 'utf8'));

test('a quick chip adds Counter stacks, and a new one starts on self', () =>
{
  const values = editTable.quickAddChips.chips.map(chip => chip.value);
  assert.ok(values.includes(fixture.addFeatureValue));
  assert.equal(editTable.newFeature.effectExtras[fixture.op]?.target, 'self');
  assert.ok(editTable.directStackOps.tips[fixture.op]);
});

test('the score face counts the authored Counter stacks', () =>
{
  const face = CardDefinitionToScoreFace(fixture.card, { scoring });
  assert.equal(face.counter, fixture.expectedFaceCounter);
});
