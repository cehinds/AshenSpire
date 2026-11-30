// The stance UI under Core's stance triangle (docs/design/SIMPLE-COMBAT-PLAN.md, New stance rules):
// card faces and enemy intents name the triangle stance and keep the old maneuver as a tag mark.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
  resolveGameProfile,
  applyGameProfileToContent,
  bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { CardPresentationSigils } from '../src/model/playingCard.js';
import { combatProfileFor } from '../src/model/combatCardProfile.js';
import { combatIntentStance } from '../src/model/combatIntentVisibility.js';
import { combatIntentPresentation } from '../src/ui/models/CombatIntentModel.js';
import { cardSigilsHtml } from '../src/ui/components/combatSigilView.js';
import { SimpleCombatRegistries } from './helpers/simple-combat.mjs';
import { CORE_MANEUVERS_ON_AUTHOR } from './helpers/maneuvers-on.mjs';

const CASES = JSON.parse(
  readFileSync(new URL('./fixtures/triangle-stance-ui.json', import.meta.url), 'utf8'),
);
const NOTE_KEY = '$note';
const TAG_ICON_CLASS = 'card-tag-icon';
const TAG_ATTRIBUTE = 'data-stance-tag';

function rows(table)
{
  return Object.entries(table).filter(([id]) => id !== NOTE_KEY);
}

function maneuversRegistries()
{
  const profile = resolveGameProfile(CORE_MANEUVERS_ON_AUTHOR);
  const content = applyGameProfileToContent(contentBundle, profile);
  return bindGameProfileRegistries(createRegistries(content), profile);
}

function sigilsOf(registries, cardId)
{
  return CardPresentationSigils(registries.cards.get(cardId), { registries });
}

// The intent a fully read enemy move projects, as previewIntent builds it.
function spellIntent(registries)
{
  const { enemyId, moveId } = CASES.spellIntent;
  const move = registries.enemies.get(enemyId).moves[moveId];
  const profile = combatProfileFor(move);
  const intent = {
    kind: move.intent,
    moveId,
    damage: move.damage,
    combatProfile: profile,
    profile,
    revealed: true,
    hidden: false,
  };
  return {
    ...intent,
    stance: combatIntentStance(intent, profile),
  };
}

const TRIANGLE = SimpleCombatRegistries();
const MANEUVERS = maneuversRegistries();

for (const [cardId, expected] of rows(CASES.triangleSigils))
{
  test(`triangle: ${cardId} shows ${expected.label}`, () =>
  {
    const sigils = sigilsOf(TRIANGLE, cardId);
    assert.equal(sigils.action, expected.action);
    assert.equal(sigils.stanceLabel, expected.label);
    assert.equal(sigils.stanceTag ?? null, expected.tag);
    const html = cardSigilsHtml(sigils);
    assert.equal(html.includes(TAG_ICON_CLASS), expected.tag != null);
    assert.match(html, new RegExp(`>${expected.label}</span></div>$`));
  });
}

for (const [cardId, action] of rows(CASES.maneuverSigils))
{
  test(`maneuvers: ${cardId} keeps its ${action} banner`, () =>
  {
    const sigils = sigilsOf(MANEUVERS, cardId);
    assert.equal(sigils.action, action);
    assert.equal(sigils.stanceLabel, undefined);
    assert.ok(!cardSigilsHtml(sigils).includes(TAG_ATTRIBUTE));
  });
}

test('triangle: a spell attack intent reads as its triangle stance', () =>
{
  const shown = combatIntentPresentation(spellIntent(TRIANGLE), TRIANGLE);
  assert.equal(shown.title, CASES.spellIntent.triangleTitle);
  assert.equal(shown.parts[0].icon, CASES.spellIntent.triangleIcon);
});

test('maneuvers: a spell attack intent keeps its old word', () =>
{
  const shown = combatIntentPresentation(spellIntent(MANEUVERS), MANEUVERS);
  assert.equal(shown.title, CASES.spellIntent.maneuversTitle);
  assert.equal(shown.parts[0].icon, CASES.spellIntent.maneuversIcon);
});
