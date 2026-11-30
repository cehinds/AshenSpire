// Any tag goes on any card type: Studio scores the card, the engine builds its profile and a
// live fight plays it, with no error. Families and fight setup come from the JSON fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
  applyGameProfileToContent,
  bindGameProfileRegistries,
  resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch } from '../src/engine/combat.js';
import { combatProfileFor } from '../src/model/combatCardProfile.js';
import { CardDefinitionToScoreFace } from '../src/model/cardUpgradeCp.js';

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/tags-any-card-type.json', import.meta.url));
const fixture = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const profile = resolveGameProfile(fixture.profile);
const HAND_INSTANCE_ID = 'tagMatrixCard';
const PLAY_CARD = 'playCard';
const END_TURN = 'endTurn';

function isPlayable(card)
{
  return !(card.keywords || []).includes(fixture.unplayableKeyword);
}

function matrixTagIds(content)
{
  return content.tags
    .map(tag => tag.id)
    .filter(id => fixture.tagPrefixes.some(prefix => id.startsWith(prefix)));
}

// The first card of each type the core content ships, a playable one where the type has any.
function representativeCards(content)
{
  const byType = new Map();
  for (const card of content.cards)
  {
    const chosen = byType.get(card.type);
    if (!chosen || (!isPlayable(chosen) && isPlayable(card)))
    {
      byType.set(card.type, card);
    }
  }
  return [...byType.values()];
}

function cardTagRows(content, cardId)
{
  return content.tagging.filter(row =>
    row.family === fixture.cardFamily && row.objectId === cardId);
}

// One copy of the card per tag, carrying the card's own tags plus that one.
function taggedCopy(content, card, tagId)
{
  const copyId = `${card.id}${fixture.copySuffix}${tagId}`;
  const ownRows = cardTagRows(content, card.id).map(row => (
    {
      ...row,
      objectId: copyId,
    }));
  const addedRow = {
    family: fixture.cardFamily,
    objectId: copyId,
    tagId,
  };
  return {
    card: {
      ...card,
      id: copyId,
    },
    rows: [
      ...ownRows,
      addedRow,
    ],
    tagId,
  };
}

// Every representative card copied once per tag, all in one registries build.
function matrixRegistries()
{
  const content = applyGameProfileToContent(contentBundle, profile);
  const copies = [];
  for (const card of representativeCards(content))
  {
    for (const tagId of matrixTagIds(content))
    {
      copies.push(taggedCopy(content, card, tagId));
    }
  }
  content.cards = [
    ...content.cards,
    ...copies.map(copy => copy.card),
  ];
  content.tagging = [
    ...content.tagging,
    ...copies.flatMap(copy => copy.rows),
  ];
  const registries = bindGameProfileRegistries(createRegistries(content), profile);
  return {
    registries,
    copies,
  };
}

function startFight(registries)
{
  const run = createRunState({
    registries,
    classId: fixture.classId,
    seed: fixture.seed,
  });
  const combat = createRunCombat({
    registries,
    run,
    rng: createRng(fixture.seed),
    enemyIds: fixture.enemyIds,
  });
  Object.assign(combat.player, fixture.playerResources);
  combat.enemies.forEach(enemy => Object.assign(enemy, fixture.enemyResources));
  return combat;
}

function playFromHand(combat, cardId)
{
  const instanceId = `${HAND_INSTANCE_ID}${combat.piles.hand.length}${cardId}`;
  combat.piles.hand.push({
    instanceId,
    cardId,
  });
  Object.assign(combat.player, fixture.playerResources);
  const logStart = combat.eventLog.length;
  dispatch(combat, {
    type: PLAY_CARD,
    cardInstanceId: instanceId,
  });
  const events = combat.eventLog.slice(logStart);
  return events.some(event => event.type === fixture.playedEvent && event.cardId === cardId);
}

function assertCardTakesTag(registries, card, tagId)
{
  const label = `${card.id} (${card.type}) with ${tagId}`;
  assert.ok(card.tags.includes(tagId), `${label}: the tag stays on the card`);
  assert.doesNotThrow(() => combatProfileFor(card), `${label}: combat profile`);
  const scoreFace = () => CardDefinitionToScoreFace(card, { registries });
  assert.doesNotThrow(scoreFace, `${label}: Studio score`);
}

// One live fight per tag: each card type's copy is played, then the enemy answers.
function assertTagPlaysInFight(registries, tagCopies)
{
  const combat = startFight(registries);
  for (const copy of tagCopies)
  {
    const card = registries.cards.get(copy.card.id);
    assertCardTakesTag(registries, card, copy.tagId);
    if (isPlayable(card))
    {
      assert.ok(playFromHand(combat, card.id), `${card.id}: plays in a live fight`);
    }
  }
  const endTurn = () => dispatch(combat, { type: END_TURN });
  assert.doesNotThrow(endTurn, `${tagCopies[0].tagId}: end turn`);
}

function copiesByTag(copies)
{
  const byTag = new Map();
  for (const copy of copies)
  {
    byTag.set(copy.tagId, [
      ...(byTag.get(copy.tagId) || []),
      copy,
    ]);
  }
  return byTag;
}

test('every identity, stance and trait tag works on every card type', () =>
{
  const { registries, copies } = matrixRegistries();
  const cardTypes = new Set(copies.map(copy => copy.card.type));
  assert.ok(cardTypes.size > 1, 'content ships more than one card type');
  assert.ok(copies.length > fixture.tagPrefixes.length, 'the fixture families name real tags');
  for (const tagCopies of copiesByTag(copies).values())
  {
    assertTagPlaysInFight(registries, tagCopies);
  }
});

test('a genuinely unknown identity value still fails loudly', () =>
{
  assert.throws(() => combatProfileFor({
    id: 'fixture.unknown',
    tags: ['maneuver:notAManeuver'],
  }), /unknown maneuver: tag/);
});
