// tests/checkers/rewardsRespectPools.mjs — rewards and shops offer only cards their pools allow.
// The game rolls real offers; the allowed pools come from the rewards and shops JSON it reads.

import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import { createRunState } from '../../src/model/state.js';
import {
  applyGameProfileToContent,
  resolveGameProfile,
} from '../../src/model/gameProfile.js';
import {
  gameProfileRewardOffers,
  gameProfileShopStock,
} from '../../src/model/gameProfileRewards.js';
import { createRng } from '../../src/model/rng.js';
import { SingleData } from './load.mjs';

const REWARDS_CONFIG = 'rewards';
const SHOPS_CONFIG = 'shops';
const UNLOCKS_CONFIG = 'classUnlocks';
const RUN_ID_PREFIX = 'checker-run-';
const CARD_KIND = 'combatCards';
const COMBAT_SOURCE = 'combat';
const SHOP_SOURCE = 'shop';
const CLASS_LIST_MODE = 'classDeckList';
const COLORLESS_CLASS = 'colorless';
const OFFER_PREFIX = 'checker';
const FIRST_SEED = 1;
const NAME_SEPARATOR = ' › ';
const DETAIL_JOINER = '; ';

function seedList(count)
{
  return Array.from({ length: count }, (_, index) => FIRST_SEED + index);
}

function shopFilterOn(shops)
{
  const filter = shops?.classFilter;
  return !filter || (filter.enabled !== false && filter.combatCards !== false);
}

// The class list a source draws from, or null when the JSON leaves class pools open.
function classList(rules, classId, source)
{
  const pools = rules.rewards.classPools;
  if (pools?.enabled !== true || pools.mode !== CLASS_LIST_MODE)
  {
    return null;
  }
  if (source === SHOP_SOURCE && !shopFilterOn(rules.shops))
  {
    return null;
  }
  const list = pools.cardLists?.[classId];
  return Array.isArray(list) && list.length
    ? list
    : null;
}

function poolProblem(rules, classId, source, card)
{
  const list = classList(rules, classId, source);
  const colorlessAllowed = rules.rewards.classPools?.includeColorlessFallback === true
    && card.class === COLORLESS_CLASS;
  if (list)
  {
    return list.includes(card.id) || colorlessAllowed
      ? ''
      : `${card.id} is not in classPools.cardLists.${classId}`;
  }
  return [classId, COLORLESS_CLASS].includes(card.class)
    ? ''
    : `${card.id} belongs to class ${card.class}`;
}

function cardProblems(rules, context, card)
{
  const eligibility = rules.rewards.eligibility ?? {};
  const problems = [poolProblem(rules, context.classId, context.source, card)];
  if ((eligibility.excludeCardIds ?? []).includes(card.id))
  {
    problems.push(`${card.id} is in eligibility.excludeCardIds`);
  }
  if (eligibility.combatCards?.skipOwned !== false && context.owned.has(card.id))
  {
    problems.push(`${card.id} is already owned and eligibility.combatCards.skipOwned is on`);
  }
  return problems.filter(Boolean);
}

// A shop shelf size is a count, a [min, max] range, or one of those per category.
function shelfMinimum(shelf)
{
  if (Array.isArray(shelf))
  {
    return Math.min(...shelf);
  }
  return typeof shelf === 'object' && shelf !== null
    ? shelfMinimum(shelf[CARD_KIND] ?? 0)
    : shelf;
}

// The fewest card options a source may show: rewards.takeCount for a combat reward, the
// smallest shops.itemsPerCategory card shelf for a shop.
function minimumCards(rules, source)
{
  return source === SHOP_SOURCE
    ? shelfMinimum(rules.shops.itemsPerCategory)
    : rules.rewards.takeCount;
}

function countProblem(rules, source, cards)
{
  const minimum = minimumCards(rules, source);
  return cards.length < minimum
    ? `offer holds ${cards.length} card options, fewer than the ${minimum} its JSON sets`
    : '';
}

function offerResult(rules, context, offer)
{
  const cards = offer.options
    .filter(option => option.kind === CARD_KIND)
    .map(option => context.registries.cards.get(option.id) ?? { id: option.id });
  const problems = [
    countProblem(rules, context.source, cards),
    ...cards.flatMap(card => cardProblems(rules, context, card)),
  ].filter(Boolean);
  return {
    name: [context.classId, context.label, `seed ${context.seed}`].join(NAME_SEPARATOR),
    ok: problems.length === 0,
    detail: problems.join(DETAIL_JOINER),
  };
}

// Meta with enough finished runs to unlock every class in classUnlocks.sequence.
function unlockedMeta(profileId, unlocks)
{
  const completedRunIds = unlocks.sequence.map((_, index) => `${RUN_ID_PREFIX}${index}`);
  return {
    gameProfileUnlocks: {
      [profileId]: { completedRunIds },
    },
  };
}

function freshRun(game, classId, seed)
{
  return createRunState({
    seed,
    classId,
    registries: game.registries,
    gameProfile: game.profile,
    profileMeta: game.meta,
  });
}

// The run's own cards, plus any criteria.plantedOwnedCardIds a planted case claims are owned.
function ownedIds(run, criteria)
{
  const runIds = [...(run.deck ?? []), ...(run.sideboard ?? [])]
    .map(card => card?.cardId ?? card?.id ?? card);
  return new Set([...runIds, ...(criteria.plantedOwnedCardIds ?? [])]);
}

function combatResults(game, rules, criteria, classId, seed)
{
  return criteria.pools.map((pool) =>
  {
    const run = freshRun(game, classId, seed);
    const offer = gameProfileRewardOffers(game.registries, run, createRng(seed), {
      offerId: [OFFER_PREFIX, COMBAT_SOURCE, pool].join(NAME_SEPARATOR),
      source: COMBAT_SOURCE,
      pool,
    });
    const context = {
      registries: game.registries,
      classId,
      seed,
      source: COMBAT_SOURCE,
      label: `${COMBAT_SOURCE}:${pool}`,
      owned: ownedIds(run, criteria),
    };
    return offerResult(rules, context, offer);
  });
}

function shopResult(game, rules, criteria, classId, seed)
{
  const run = freshRun(game, classId, seed);
  const stock = gameProfileShopStock(game.registries, run, createRng(seed), {
    shopId: criteria.shopId,
  });
  const context = {
    registries: game.registries,
    classId,
    seed,
    source: SHOP_SOURCE,
    label: `${SHOP_SOURCE}:${criteria.shopId}`,
    owned: ownedIds(run, criteria),
  };
  return offerResult(rules, context, stock);
}

function loadGame(profileId, unlocks)
{
  const profile = resolveGameProfile(profileId);
  return {
    profile,
    registries: createRegistries(applyGameProfileToContent(contentBundle, profile)),
    meta: unlockedMeta(profileId, unlocks),
  };
}

export function Check({ configs, criteria })
{
  const rules = {
    rewards: SingleData(configs, REWARDS_CONFIG),
    shops: SingleData(configs, SHOPS_CONFIG),
  };
  const game = loadGame(criteria.profile, SingleData(configs, UNLOCKS_CONFIG));
  const results = [];
  for (const classId of criteria.classes)
  {
    for (const seed of seedList(criteria.seeds))
    {
      results.push(...combatResults(game, rules, criteria, classId, seed));
      results.push(shopResult(game, rules, criteria, classId, seed));
    }
  }
  return results;
}
