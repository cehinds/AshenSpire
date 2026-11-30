// Under stances.ruleset triangle every intent read beyond the known one (charging, promoted,
// follow-ups) shows the triangle stance's word and mark from config; hidden reads stay hidden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { combatIntentPresentation } from '../src/ui/models/CombatIntentModel.js';
import {
  FollowUpStanceSymbol,
  PlannedFollowUpLooks,
  PromotedIntent,
  followUpPlan,
  remainingFollowUps,
} from '../src/ui/models/IntentFollowUpModel.js';
import { concealKnowledgeIntent } from '../src/model/enemyIntentKnowledge.js';
import { concealIntent } from '../src/model/combatIntentVisibility.js';
import { EnemyDefinitionOf } from '../src/model/enemyMoveSet.js';
import { enemyMoveCarrier } from '../src/engine/combatCardTactics.js';
import { StanceLook } from '../src/model/stanceLook.js';
import { t } from '../src/ui/strings.js';
import { SimpleCombatRegistries, SimpleCombatFight } from './helpers/simple-combat.mjs';
import { StanceCast, CastStance } from './helpers/triangle-stances.mjs';

const PROBE = JSON.parse(
  readFileSync(new URL('./fixtures/triangle-hidden-intents.json', import.meta.url), 'utf8'),
);
const ACTION_SYMBOL = 'action';
const UNKNOWN_SYMBOL = 'unknown';

const TRIANGLE = SimpleCombatRegistries();
const MANEUVERS = SimpleCombatRegistries(PROBE.override);

function triangleOf(registries)
{
  return registries.gameProfile.modules.stances.triangle;
}

// Every stance a role names, then every old maneuver whose triangle tag has a mark.
function maneuverCases(registries)
{
  const triangle = triangleOf(registries);
  const cast = StanceCast(registries);
  const roles = PROBE.roles.map(role => CastStance(cast, role));
  const tagged = Object.keys(triangle.tags).filter(id => triangle.tagIcons?.[triangle.tags[id]]);
  return [
    ...roles,
    ...tagged,
  ];
}

function carrierFor(maneuver)
{
  return {
    combatProfile: { maneuver },
    profile: { maneuver },
  };
}

function chargingIntent(maneuver)
{
  return {
    ...PROBE.charging,
    ...carrierFor(maneuver),
  };
}

function lookFor(maneuver)
{
  return StanceLook(TRIANGLE, carrierFor(maneuver));
}

function partIcons(presentation)
{
  return presentation.parts.map(part => part.icon);
}

function assertTagKept(presentation, look)
{
  assert.equal(presentation.stanceTag, look.tag);
  if (look.tagIcon)
  {
    assert.ok(partIcons(presentation).includes(look.tagIcon), 'the tag keeps its mark');
  }
}

test('triangle: a charging intent wears its triangle stance mark and keeps its tag', () =>
{
  for (const maneuver of maneuverCases(TRIANGLE))
  {
    const look = lookFor(maneuver);
    const shown = combatIntentPresentation(chargingIntent(maneuver), TRIANGLE);
    assert.equal(shown.title, t('combat.intent.charging'), maneuver);
    assert.equal(shown.triangleStance, look.stance, maneuver);
    assert.ok(partIcons(shown).includes(look.icon), maneuver);
    assertTagKept(shown, look);
  }
});

test('triangle: a promoted follow-up shows its triangle word and mark and keeps its tag', () =>
{
  for (const maneuver of maneuverCases(TRIANGLE))
  {
    const look = lookFor(maneuver);
    const symbol = FollowUpStanceSymbol(
      {
        kind: ACTION_SYMBOL,
        icon: PROBE.followUpIcon,
      },
      TRIANGLE,
      carrierFor(maneuver),
    );
    assert.equal(symbol.icon, look.icon, maneuver);
    assert.equal(symbol.tagIcon, look.tagIcon, maneuver);
    const shown = combatIntentPresentation(PromotedIntent(symbol), TRIANGLE);
    assert.equal(shown.title, look.label, maneuver);
    assert.equal(shown.parts[0].icon, look.icon, maneuver);
    assertTagKept(shown, look);
  }
});

test('triangle: a read follow-up of a real enemy move carries its triangle look', () =>
{
  const fight = SimpleCombatFight(TRIANGLE);
  const enemy = fight.enemies[0];
  const def = EnemyDefinitionOf(fight.registries, enemy);
  const moveIds = Object.keys(def.moves);
  const plan = followUpPlan({
    queue: moveIds.map(moveId => ({ moveId })),
    def,
    enemyId: enemy.id,
    combat: fight,
  });
  const symbols = remainingFollowUps(plan, moveIds.map(() => ({ read: true })));
  moveIds.forEach((moveId, index) =>
  {
    const carrier = enemyMoveCarrier(enemy, def.moves[moveId], moveId, fight);
    const look = StanceLook(fight.registries, carrier);
    assert.equal(symbols[index].triangleStance, look.stance, moveId);
    assert.equal(symbols[index].icon, look.icon ?? symbols[index].maneuverIcon, moveId);
  });
  const planned = PlannedFollowUpLooks(
    [
      { kind: UNKNOWN_SYMBOL },
      {
        kind: ACTION_SYMBOL,
        icon: PROBE.followUpIcon,
      },
    ],
    {
      combat: fight,
      enemy,
      actions: [
        null,
        ...moveIds.slice(0, 2).map(id => ({ id })),
      ],
    },
  );
  assert.deepEqual(planned[0], { kind: UNKNOWN_SYMBOL });
  assert.equal(planned[1].triangleStance, symbols[1].triangleStance);
});

test('maneuvers: charging, promoted and follow-up reads are unchanged', () =>
{
  for (const maneuver of maneuverCases(TRIANGLE))
  {
    const intent = chargingIntent(maneuver);
    assert.deepEqual(
      combatIntentPresentation(intent, MANEUVERS),
      combatIntentPresentation(intent, null),
    );
    const symbol = {
      kind: ACTION_SYMBOL,
      icon: PROBE.followUpIcon,
    };
    assert.equal(FollowUpStanceSymbol(symbol, MANEUVERS, carrierFor(maneuver)), symbol);
    assert.deepEqual(
      combatIntentPresentation(PromotedIntent(symbol), MANEUVERS),
      combatIntentPresentation(PromotedIntent(symbol), null),
    );
  }
  const fight = SimpleCombatFight(MANEUVERS);
  const enemy = fight.enemies[0];
  const def = EnemyDefinitionOf(fight.registries, enemy);
  const moveIds = Object.keys(def.moves);
  const plan = followUpPlan({
    queue: moveIds.map(moveId => ({ moveId })),
    def,
    enemyId: enemy.id,
    combat: fight,
  });
  for (const symbol of remainingFollowUps(plan, moveIds.map(() => ({ read: true }))))
  {
    assert.deepEqual(Object.keys(symbol), ['kind', 'icon']);
  }
});

test('triangle: a hidden or partial read that hid the stance still hides it', () =>
{
  for (const read of PROBE.hiddenReads)
  {
    const intent = concealKnowledgeIntent(read, PROBE.actionSerial);
    const shown = combatIntentPresentation(intent, TRIANGLE);
    assert.deepEqual(shown, combatIntentPresentation(intent, null), read.label);
    assert.equal(shown.triangleStance, undefined);
  }
  for (const maneuver of maneuverCases(TRIANGLE))
  {
    const intent = concealIntent(carrierFor(maneuver));
    const shown = combatIntentPresentation(intent, TRIANGLE);
    assert.deepEqual(shown, combatIntentPresentation(intent, null), maneuver);
    assert.equal(shown.triangleStance, undefined);
  }
});
