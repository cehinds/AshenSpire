// The stance UI under Core's stance triangle (docs/design/SIMPLE-COMBAT-PLAN.md, New stance rules):
// card faces and enemy intents name the triangle stance and keep the old maneuver as a tag mark.
import { IntentReadable } from '../src/ui/models/TargetHudModel.js';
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
import { playingCardModel } from '../src/model/playingCard.js';
import { TriangleHudMatchup } from '../src/ui/models/TriangleMatchupModel.js';
import {
  PlayerActionLook,
  PlayerActionShownIcons,
  PlayerActionWords,
} from '../src/ui/models/PlayerActionLookModel.js';
import { StanceBenefitTip } from '../src/ui/models/StanceBenefitModel.js';
import { SimpleCombatRegistries, SimpleCombatFight } from './helpers/simple-combat.mjs';
import { CORE_MANEUVERS_ON_AUTHOR } from './helpers/maneuvers-on.mjs';
import { PickCardId } from './helpers/card-picks.mjs';
import { StanceCast, CastPick, CastStance } from './helpers/triangle-stances.mjs';

const CASES = JSON.parse(
  readFileSync(new URL('./fixtures/triangle-stance-ui.json', import.meta.url), 'utf8'),
);
const TAG_ICON_CLASS = 'card-tag-icon';
const TAG_ATTRIBUTE = 'data-stance-tag';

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
const CAST = StanceCast(TRIANGLE);

// The id of the Core card that fits a fixture row's pick; role picks read Core's triangle.
function pickedId(registries, row)
{
  return PickCardId(registries, CastPick(CAST, row.pick));
}

for (const expected of CASES.triangleSigils.rows)
{
  test(`triangle: ${expected.name} shows ${expected.label}`, () =>
  {
    const cardId = pickedId(TRIANGLE, expected);
    const sigils = sigilsOf(TRIANGLE, cardId);
    assert.equal(sigils.action, expected.action);
    assert.equal(sigils.stanceLabel, expected.label);
    assert.equal(sigils.stanceTag ?? null, expected.tag);
    const html = cardSigilsHtml(sigils);
    assert.equal(html.includes(TAG_ICON_CLASS), expected.tag != null);
    assert.match(html, new RegExp(`>${expected.label}</span></div>$`));
    assert.equal(playingCardModel(TRIANGLE, { cardId }).type.subtype, expected.subtype);
  });
}

for (const row of CASES.maneuverSigils.rows)
{
  test(`maneuvers: ${row.name} keeps its ${row.action} banner`, () =>
  {
    const sigils = sigilsOf(MANEUVERS, pickedId(MANEUVERS, row));
    assert.equal(sigils.action, row.action);
    assert.equal(sigils.stanceLabel, undefined);
    assert.ok(!cardSigilsHtml(sigils).includes(TAG_ATTRIBUTE));
  });
}

for (const row of CASES.maneuverSubtypes.rows)
{
  test(`maneuvers: ${row.name} keeps its ${row.subtype} type line`, () =>
  {
    const cardId = pickedId(MANEUVERS, row);
    assert.equal(playingCardModel(MANEUVERS, { cardId }).type.subtype, row.subtype);
  });
}

for (const expected of CASES.matchups.rows)
{
  test(`triangle: ${expected.name} aimed at the enemy reads ${expected.matchup}`, () =>
  {
    const fight = SimpleCombatFight(TRIANGLE);
    const card = TRIANGLE.cards.get(pickedId(TRIANGLE, expected));
    const shown = TriangleHudMatchup(fight, card, fight.enemies[0]);
    assert.equal(shown.matchup, expected.matchup);
    assert.equal(shown.effect.multiplier, expected.multiplier);
  });
}

test('maneuvers: the aura keeps the old matchup table', () =>
{
  const fight = SimpleCombatFight(MANEUVERS);
  const card = MANEUVERS.cards.get(pickedId(MANEUVERS, CASES.matchups.rows[0]));
  assert.equal(TriangleHudMatchup(fight, card, fight.enemies[0]), null);
});

test('triangle: the player glyph shows the held stance and tag', () =>
{
  const { icons, words, benefit } = CASES.playerGlyph;
  const { maneuverRole, ...tagged } = CASES.playerGlyph.row;
  const row = {
    ...tagged,
    maneuver: CastStance(CAST, maneuverRole),
  };
  const look = PlayerActionLook({ held: row, subject: TRIANGLE });
  assert.deepEqual(PlayerActionShownIcons(look), icons);
  assert.equal(PlayerActionWords(look), words);
  const tip = StanceBenefitTip(look.stance, { words, benefit });
  assert.equal(tip.title, words);
  assert.equal(tip.body, StanceBenefitTip(benefit).body);
  assert.equal(PlayerActionLook({ held: row, subject: MANEUVERS }), null);
});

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

test('triangle aura: an unread intent never shows a matchup', () =>
{
  const probe = CASES.intentReadable;
  for (const row of probe.cases)
  {
    assert.equal(IntentReadable(row.intent), row.readable, probe.$note);
  }
});
