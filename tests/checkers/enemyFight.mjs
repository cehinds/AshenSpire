// tests/checkers/enemyFight.mjs — what a fight's enemy holds, and what its JSON row says.
// Expected numbers come from gameProfileEnemyRatings run on the JSON row, never from the fight.

import { characterSettings, enemyFightLevel } from '../../engine/kernel/gameConfig.js';
import { createRng } from '../../src/engine/rng.js';
import { EnemyHpOverride } from '../../src/model/enemyHpOverride.js';
import { EnemyDefinitionOf } from '../../src/model/enemyMoveSet.js';
import { gameContent } from '../../src/model/gameProfile.js';
import {
  GameProfileEnemyLevelMoves,
  gameProfileEnemyRatings,
} from '../../src/model/gameProfileEnemy.js';

const ENEMIES_CONTENT = 'enemies';
const HP_STREAM = 'enemyHP';
const MINIMUM_HP = 1;
const UNSCALED = 1;

function deckCards(row)
{
  return [
    ...(row.defaultDeck ?? []),
    ...(row.unlockCards ?? []),
  ];
}

function levelCardIds(levelMoves)
{
  return Object.values(levelMoves ?? {}).map(move => move.levelCard);
}

function sortedCards(cards)
{
  return [...cards].sort();
}

function scaledHp(hp, scale)
{
  if (!Number.isFinite(scale) || scale === UNSCALED)
  {
    return hp;
  }
  return Math.max(MINIMUM_HP, Math.round(hp * scale));
}

// The HP rule createCombat applies: the level HP, or one roll on the enemyHP stream, then scales.
function expectedHp(combat, row, ratings)
{
  const { effectiveMaxHp, hpScale, hpStepScale } = ratings;
  if (Number.isSafeInteger(effectiveMaxHp) && effectiveMaxHp > 0)
  {
    return scaledHp(effectiveMaxHp, hpScale);
  }
  const override = EnemyHpOverride(row);
  const range = override === null
    ? combat.registries.enemies.get(row.id).hp
    : [
      override,
      override,
    ];
  const rolled = createRng(combat.rng.seed).int(HP_STREAM, range[0], range[1]);
  return scaledHp(scaledHp(rolled, hpStepScale), hpScale);
}

// The fight's own context with the JSON row in place of the game's row for this enemy.
function jsonContext(combat, row)
{
  const profile = combat.gameProfile;
  return {
    ...combat,
    gameProfile: {
      ...profile,
      content: {
        ...profile.content,
        enemies: [row],
      },
    },
  };
}

// A deck card is in the fight when its hint names a move the fight's enemy can make.
function fightDeck(combat, enemy)
{
  const authored = (gameContent(combat, ENEMIES_CONTENT) ?? [])
    .find(row => row.id === enemy.enemyId);
  if (!authored)
  {
    return [];
  }
  const moves = EnemyDefinitionOf(combat.registries, enemy)?.moves ?? {};
  return deckCards(authored).filter((cardId) =>
  {
    const moveId = authored.cardHints?.[cardId]?.legacyMove;
    return Object.hasOwn(moves, moveId);
  });
}

export function EnemyFightFields(combat, enemy)
{
  return {
    level: enemy.level,
    hp: enemy.maxHp,
    attributes: enemy.attributes,
    cards: sortedCards([
      ...fightDeck(combat, enemy),
      ...levelCardIds(enemy.extraMoves),
    ]),
  };
}

export function ExpectedEnemy(combat, enemy, row, point)
{
  const settings = characterSettings(combat.gameProfile.modules);
  const { level, step } = enemyFightLevel(row, settings, point);
  const context = jsonContext(combat, row);
  const holder = {
    id: enemy.id,
    enemyId: row.id,
    level,
    ratings: {},
  };
  const ratings = gameProfileEnemyRatings(context, holder, {
    actLevelled: true,
    levelStep: step,
  });
  const levelMoves = GameProfileEnemyLevelMoves(context, {
    ...holder,
    levelStep: ratings.levelStep,
  });
  return {
    level: ratings.level,
    hp: expectedHp(combat, row, ratings),
    attributes: ratings.attributes,
    cards: sortedCards([
      ...deckCards(row),
      ...levelCardIds(levelMoves),
    ]),
  };
}
