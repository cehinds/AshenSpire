// The stance UI under custom stance rules (docs/design/SIMPLE-COMBAT-PLAN.md, New stance rules):
// card faces and enemy intents name the resolved stance and keep legacy maneuvers as tag marks.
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
import { cardSigilsHtml, sigilExplanationHtml } from '../src/ui/components/combatSigilView.js';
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
  readFileSync(new URL('./fixtures/custom-stance-ui.json', import.meta.url), 'utf8'),
);
const TAG_ICON_CLASS = 'card-tag-icon';
const TAG_ATTRIBUTE = 'data-stance-tag';
const SIGIL_ATTRIBUTE_PATTERN = /data-sigil="(\w+)"/g;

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

const CUSTOM_STANCES = SimpleCombatRegistries();
const MANEUVERS = maneuversRegistries();
const CAST = StanceCast(CUSTOM_STANCES);

// The id of the Core card that fits a fixture row's pick; role picks read active custom stances.
function pickedId(registries, row)
{
  return PickCardId(registries, CastPick(CAST, row.pick));
}

for (const expected of CASES.customSigils.rows)
{
  test(`custom stances: ${expected.name} shows ${expected.label}`, () =>
  {
    const cardId = pickedId(CUSTOM_STANCES, expected);
    const sigils = sigilsOf(CUSTOM_STANCES, cardId);
    assert.equal(sigils.action, expected.action);
    assert.equal(sigils.stanceLabel, expected.label);
    assert.equal(sigils.stanceTag ?? null, expected.tag);
    const html = cardSigilsHtml(sigils);
    assert.equal(html.includes(TAG_ICON_CLASS), expected.tag != null);
    assert.match(html, new RegExp(`>${expected.label}</span></div>$`));
    assert.equal(playingCardModel(CUSTOM_STANCES, { cardId }).type.subtype, expected.subtype);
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
  test(`custom stances: ${expected.name} aimed at the enemy reads ${expected.matchup}`, () =>
  {
    const fight = SimpleCombatFight(CUSTOM_STANCES);
    const card = CUSTOM_STANCES.cards.get(pickedId(CUSTOM_STANCES, expected));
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

test('custom stances: the player glyph shows the held stance and tag', () =>
{
  const { icons, words, benefit } = CASES.playerGlyph;
  const { maneuverRole, ...tagged } = CASES.playerGlyph.row;
  const row = {
    ...tagged,
    maneuver: CastStance(CAST, maneuverRole),
  };
  const look = PlayerActionLook({ held: row, subject: CUSTOM_STANCES });
  assert.deepEqual(PlayerActionShownIcons(look), icons);
  assert.equal(PlayerActionWords(look), words);
  const tip = StanceBenefitTip(look.stance, { words, benefit });
  assert.equal(tip.title, words);
  assert.equal(tip.body, StanceBenefitTip(benefit).body);
  assert.equal(PlayerActionLook({ held: row, subject: MANEUVERS }), null);
});

test('custom stances: a spell attack intent reads as its configured stance', () =>
{
  const shown = combatIntentPresentation(spellIntent(CUSTOM_STANCES), CUSTOM_STANCES);
  assert.equal(shown.title, CASES.spellIntent.triangleTitle);
  assert.equal(shown.parts[0].icon, CASES.spellIntent.triangleIcon);
});

test('maneuvers: a spell attack intent keeps its old word', () =>
{
  const shown = combatIntentPresentation(spellIntent(MANEUVERS), MANEUVERS);
  assert.equal(shown.title, CASES.spellIntent.maneuversTitle);
  assert.equal(shown.parts[0].icon, CASES.spellIntent.maneuversIcon);
});

test('custom stance aura: an unread intent never shows a matchup', () =>
{
  const probe = CASES.intentReadable;
  for (const row of probe.cases)
  {
    assert.equal(IntentReadable(row.intent), row.readable, probe.$note);
  }
});

function footerMarks(html)
{
  return [...html.matchAll(SIGIL_ATTRIBUTE_PATTERN)].map(match => match[1]);
}

function withStanceSettings(registries, patch)
{
  if (!patch)
  {
    return registries;
  }
  const baseStances = registries.gameProfile.modules.stances;
  const baseRules = baseStances.triangle;
  return {
    ...registries,
    gameProfile: {
      ...registries.gameProfile,
      modules: {
        ...registries.gameProfile.modules,
        stances: {
          ...baseStances,
          triangle: {
            ...baseRules,
            ...patch,
            labels: patch.labels
              ? { ...baseRules.labels, ...patch.labels }
              : baseRules.labels,
            icons: patch.icons
              ? { ...baseRules.icons, ...patch.icons }
              : baseRules.icons,
          },
        },
      },
    },
  };
}

function assertSigilExpectation(sigils, expected, label)
{
  assert.equal(sigils.action, expected.action, label);
  if ('stanceLabel' in expected)
  {
    assert.equal(sigils.stanceLabel ?? null, expected.stanceLabel, label);
  }
  if (expected.category !== undefined)
  {
    assert.equal(sigils.category, expected.category, label);
  }
  const html = cardSigilsHtml(sigils);
  if (expected.marks)
  {
    assert.deepEqual(footerMarks(html), expected.marks, label);
  }
  if (expected.footerWord)
  {
    assert.match(html, new RegExp(`>${expected.footerWord}</span></div>$`), label);
  }
  if (expected.helpIncludes)
  {
    const help = sigilExplanationHtml(sigils);
    for (const fragment of expected.helpIncludes)
    {
      assert.ok(help.includes(fragment), `${label}: ${fragment}`);
    }
  }
}

test('custom stances: spells default to their resolved stance on the card footer', () =>
{
  for (const row of CASES.spellStanceFooters.rows)
  {
    const sigils = CardPresentationSigils(row.card, { registries: CUSTOM_STANCES });
    assertSigilExpectation(sigils, row.custom, row.name);
    if (row.custom.subtype !== undefined)
    {
      const model = playingCardModel(
        CUSTOM_STANCES,
        { cardId: row.card.id },
        { definition: row.card },
      );
      assert.equal(model.type.subtype, row.custom.subtype, row.name);
    }
    if (row.legacy)
    {
      const legacySigils = CardPresentationSigils(row.card, { registries: MANEUVERS });
      assertSigilExpectation(
        legacySigils,
        { stanceLabel: null, ...row.legacy },
        `${row.name} (legacy)`,
      );
    }
  }
});

test('custom stances: spell overrides, extra stances beyond three, and non-stance cards', () =>
{
  for (const row of CASES.spellStanceEdgeCases.rows)
  {
    const registries = withStanceSettings(CUSTOM_STANCES, row.patch);
    const sigils = CardPresentationSigils(row.card, { registries });
    assertSigilExpectation(sigils, row.expected, row.name);
  }
});
