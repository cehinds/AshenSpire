// Under stances.ruleset triangle every intent read beyond the known one (charging, promoted,
// follow-ups) shows the triangle stance's word and mark from config; hidden reads stay hidden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  combatIntentPresentation,
  SameStanceNumbers,
} from '../src/ui/models/CombatIntentModel.js';
import {
  FollowUpStanceSymbol,
  PlannedFollowUpLooks,
  PromotedIntent,
  followUpPlan,
  remainingFollowUps,
} from '../src/ui/models/IntentFollowUpModel.js';
import {
  concealKnowledgeIntent,
  predictionCategory,
  broadIntentLabel,
  HIDDEN_INTENT_LABELS,
  PREDICTION_CHOICES,
} from '../src/model/enemyIntentKnowledge.js';
import { learnedEnemyMoveCards } from '../src/model/enemyKnowledgeView.js';
import { combatProfileFor } from '../src/model/combatCardProfile.js';
import {
  PredictionChoiceWords,
  PredictionWord,
} from '../src/ui/models/PredictionLookModel.js';
import { concealIntent } from '../src/model/combatIntentVisibility.js';
import { EnemyDefinitionOf } from '../src/model/enemyMoveSet.js';
import { enemyMoveCarrier } from '../src/engine/combatCardTactics.js';
import { configuredStance } from '../src/model/profileStance.js';
import {
  ClueReadFamily,
  StanceLook,
} from '../src/model/stanceLook.js';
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

const READ_KEYS = PROBE.readKeys;
const CLUE_VISIBILITY = 'clue';
const WORD_SEPARATOR = ' · ';

function rolesToStances(cast, table)
{
  return Object.fromEntries(
    Object.entries(table).map(([key, role]) => [
      key,
      CastStance(cast, role),
    ]),
  );
}

// The first triangle tag that has a word of its own.
function wordedTag(triangle)
{
  return Object.values(triangle.tags).find(tag => triangle.tagLabels?.[tag]);
}

function predictionStances(triangle, cast)
{
  const stances = rolesToStances(cast, READ_KEYS.predictionStances);
  return Object.fromEntries(
    Object.entries(stances).map(([category, stance]) => [
      category,
      category === READ_KEYS.taggedCategory
        ? {
          stance,
          tag: wordedTag(triangle),
        }
        : { stance },
    ]),
  );
}

// `registries` with triangle.reads and triangle.predictionStances patched in.
function withReadKeys(registries)
{
  const profile = registries.gameProfile;
  const stances = profile.modules.stances;
  const triangle = triangleOf(TRIANGLE);
  const cast = StanceCast(TRIANGLE);
  return {
    ...registries,
    gameProfile: {
      ...profile,
      modules: {
        ...profile.modules,
        stances: {
          ...stances,
          triangle: {
            ...stances.triangle,
            reads: rolesToStances(cast, READ_KEYS.reads),
            predictionStances: predictionStances(triangle, cast),
          },
        },
      },
    },
  };
}

function partialFor(role)
{
  return concealIntent(carrierFor(CastStance(StanceCast(TRIANGLE), role)));
}

function knowledgeDetails(registries)
{
  return learnedEnemyMoveCards(
    READ_KEYS.knowledgeEnemy,
    READ_KEYS.knowledgeStage,
    { registries },
  ).map(card => card.detail);
}

test('triangle.reads: a mapped read family shows the triangle word and mark', () =>
{
  const patched = withReadKeys(TRIANGLE);
  const triangle = triangleOf(TRIANGLE);
  for (const role of Object.values(READ_KEYS.mappedPartial))
  {
    const stance = CastStance(StanceCast(TRIANGLE), role);
    const shown = combatIntentPresentation(partialFor(role), patched);
    assert.equal(shown.title, t('combat.intent.partial', { stance: triangle.labels[stance] }));
    assert.equal(shown.parts[0].icon, triangle.icons[stance]);
    assert.equal(shown.triangleStance, stance);
  }
  const clueStances = rolesToStances(StanceCast(TRIANGLE), READ_KEYS.reads);
  let mappedClues = 0;
  for (const read of PROBE.hiddenReads.filter(row => row.visibility === CLUE_VISIBILITY))
  {
    const intent = concealKnowledgeIntent(read, PROBE.actionSerial);
    const shown = combatIntentPresentation(intent, patched);
    const before = combatIntentPresentation(intent, null);
    const stance = Object.values(clueStances).find(id => id === shown.triangleStance);
    if (!stance)
    {
      assert.deepEqual(shown, before, read.label);
      continue;
    }
    assert.equal(shown.title, t('combat.intent.partial', { stance: triangle.labels[stance] }));
    assert.equal(shown.damageClass, before.damageClass);
    mappedClues += 1;
  }
  assert.ok(mappedClues > 0, 'a mapped clue family shows its triangle word');
});

test('triangle.reads: an unmapped family keeps its old word exactly', () =>
{
  const patched = withReadKeys(TRIANGLE);
  for (const role of Object.values(READ_KEYS.unmappedFamilies))
  {
    const intent = partialFor(role);
    assert.deepEqual(
      combatIntentPresentation(intent, patched),
      combatIntentPresentation(intent, null),
      role,
    );
  }
});

test('triangle.predictionStances: a mapped category shows its stance word and tag', () =>
{
  const triangle = triangleOf(TRIANGLE);
  const cast = StanceCast(TRIANGLE);
  const words = PredictionChoiceWords(withReadKeys(TRIANGLE));
  const tagged = READ_KEYS.taggedCategory;
  const taggedStance = CastStance(cast, READ_KEYS.predictionStances[tagged]);
  const tagWord = triangle.tagLabels[wordedTag(triangle)];
  assert.equal(
    PredictionWord(words, tagged),
    [
      triangle.labels[taggedStance],
      tagWord,
    ].join(WORD_SEPARATOR),
  );
  for (const [category, role] of Object.entries(READ_KEYS.predictionStances))
  {
    assert.ok(PredictionWord(words, category).startsWith(triangle.labels[CastStance(cast, role)]));
  }
  const unmapped = READ_KEYS.unmappedCategory;
  assert.equal(PredictionWord(words, unmapped), unmapped);
});

test('triangle reads: the knowledge view word is the stance triangle.reads names', () =>
{
  const triangle = triangleOf(TRIANGLE);
  const clueStances = rolesToStances(StanceCast(TRIANGLE), READ_KEYS.reads);
  const enemy = READ_KEYS.knowledgeEnemy;
  const before = knowledgeDetails(TRIANGLE);
  const after = knowledgeDetails(withReadKeys(TRIANGLE));
  let mapped = 0;
  Object.entries(enemy.moves).forEach(([moveId, move], index) =>
  {
    const profile = combatProfileFor({ ...move, enemyId: enemy.id, moveId });
    const clue = broadIntentLabel(predictionCategory({ kind: move.intent }, profile));
    const stance = clueStances[ClueReadFamily(clue)];
    if (!stance)
    {
      assert.equal(after[index], before[index], clue);
      return;
    }
    assert.equal(after[index], triangle.labels[stance], clue);
    mapped += 1;
  });
  assert.ok(mapped > 0, 'a known move reads a mapped clue');
});

test('every clue label names a read family', () =>
{
  const clueLabels = new Set(PREDICTION_CHOICES.map(broadIntentLabel));
  for (const label of clueLabels)
  {
    assert.ok(HIDDEN_INTENT_LABELS.includes(label), label);
    assert.ok(ClueReadFamily(label), label);
  }
});

test('triangle: same-stance follow-up numbers compare the old marks, as before', () =>
{
  const probe = PROBE.sameStanceNumbers;
  const oldSymbol = {
    kind: ACTION_SYMBOL,
    icon: probe.followUpIcon,
  };
  const triangleSymbol = FollowUpStanceSymbol(oldSymbol, TRIANGLE, probe.followUpCarrier);
  assert.notEqual(triangleSymbol.icon, oldSymbol.icon, 'the triangle look changes the mark');
  const priceAt = () => probe.price;
  const [before] = SameStanceNumbers(probe.head, [oldSymbol], priceAt);
  const [after] = SameStanceNumbers(probe.head, [triangleSymbol], priceAt);
  assert.equal(after.value, before.value);
  assert.equal(after.icon, triangleSymbol.icon);
});

test('without the keys, and under maneuvers, reads and predictions are unchanged', () =>
{
  assert.equal(PredictionChoiceWords(TRIANGLE), null);
  assert.equal(PredictionChoiceWords(withReadKeys(MANEUVERS)), null);
  assert.deepEqual(knowledgeDetails(TRIANGLE), knowledgeDetails(null));
  assert.deepEqual(knowledgeDetails(withReadKeys(MANEUVERS)), knowledgeDetails(null));
  const patchedManeuvers = withReadKeys(MANEUVERS);
  for (const role of [
    ...Object.values(READ_KEYS.mappedPartial),
    ...Object.values(READ_KEYS.unmappedFamilies),
  ])
  {
    const intent = partialFor(role);
    assert.deepEqual(
      combatIntentPresentation(intent, patchedManeuvers),
      combatIntentPresentation(intent, null),
    );
  }
  for (const read of PROBE.hiddenReads)
  {
    const intent = concealKnowledgeIntent(read, PROBE.actionSerial);
    assert.deepEqual(
      combatIntentPresentation(intent, patchedManeuvers),
      combatIntentPresentation(intent, null),
    );
  }
});

test('triangle: a follow-up resolves its stance with the fight, as the live move does', () =>
{
  // byEffect reads the move's effects through the fight's registries, so the fight is the subject.
  const fight = SimpleCombatFight(TRIANGLE);
  const enemy = fight.enemies[0];
  for (const other of fight.registries.enemies.all())
  {
    for (const [moveId, move] of Object.entries(other.moves || {}))
    {
      const mover = {
        ...enemy,
        enemyId: other.id,
      };
      const carrier = enemyMoveCarrier(mover, move, moveId, fight);
      const symbol = FollowUpStanceSymbol({ kind: 'action', icon: 'attack' }, fight, carrier);
      assert.equal(symbol.triangleStance, configuredStance(carrier, fight), `${other.id}.${moveId}`);
    }
  }
});
