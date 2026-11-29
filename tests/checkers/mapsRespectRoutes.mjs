// tests/checkers/mapsRespectRoutes.mjs — generated act maps keep the rest floors, shops and room
// odds routes.json sets. The real map generator draws each map; the rules come from the JSON.

import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import {
  applyGameProfileToContent,
  resolveGameProfile,
} from '../../src/model/gameProfile.js';
import { buildGameProfileActMap } from '../../src/engine/actmap.js';
import { createRng } from '../../src/model/rng.js';
import { SingleData } from './load.mjs';

const ROUTES_CONFIG = 'routes';
const SEATS_CONFIG = 'seats';
const REST_TYPE = 'rest';
const BOSS_TYPE = 'boss';
const ELITE_TYPE = 'elite';
const SHOP_TYPE = 'shop';
const FIRST_DEPTH = 1;
const FIRST_SEED = 1;
const LANE_SEPARATOR = '_';
const NODE_PREFIX = 'n';
const NAME_SEPARATOR = ' › ';
const DETAIL_JOINER = '; ';
const SHARE_DIGITS = 3;

function seedList(count)
{
  return Array.from({ length: count }, (_, index) => FIRST_SEED + index);
}

function sum(values)
{
  return values.reduce((total, value) => total + value, 0);
}

// The authored rest depths an act keeps: depth 1 leaves acts before startRestFromAct.
function authoredRests(routes, tier)
{
  const sorted = [...routes.restFloors].sort((first, second) => first - second);
  const from = routes.startRestFromAct;
  return Number.isInteger(from) && tier < from
    ? sorted.filter(floor => floor !== FIRST_DEPTH)
    : sorted;
}

function restDepths(nodes)
{
  const depths = nodes.filter(node => node.actualType === REST_TYPE).map(node => node.floor);
  return [...new Set(depths)].sort((first, second) => first - second);
}

function spreadProblems(routes, tier, depths)
{
  const authored = authoredRests(routes, tier);
  if (depths.length !== authored.length)
  {
    return [`rest depths ${depths.join(',')} do not match restFloors ${authored.join(',')}`];
  }
  const fixed = [FIRST_DEPTH, routes.prebossNodes];
  const spread = routes.restFloorSpread ?? 0;
  return authored.flatMap((floor, index) =>
  {
    const allowed = fixed.includes(floor)
      ? 0
      : spread;
    return Math.abs(depths[index] - floor) > allowed
      ? [`rest depth ${depths[index]} is more than ${allowed} from restFloors ${floor}`]
      : [];
  });
}

function gapProblems(routes, depths)
{
  const gap = routes.restGap;
  if (!gap)
  {
    return [];
  }
  const problems = [];
  let previous = depths[0] === FIRST_DEPTH
    ? FIRST_DEPTH
    : 0;
  const movable = depths.filter(depth => depth !== FIRST_DEPTH && depth !== routes.prebossNodes);
  for (const floor of movable)
  {
    const between = floor - previous - 1;
    if (between < gap.min || between > gap.max)
    {
      problems.push(`rest depth ${floor} leaves ${between} rooms since the last rest`);
    }
    previous = floor;
  }
  return problems;
}

function restProblems(routes, tier, nodes)
{
  const depths = restDepths(nodes);
  const problems = [...spreadProblems(routes, tier, depths), ...gapProblems(routes, depths)];
  for (const floor of depths)
  {
    if (nodes.some(node => node.floor === floor && node.actualType !== REST_TYPE))
    {
      problems.push(`depth ${floor} mixes a rest with other rooms`);
    }
  }
  if (routes.requirePrebossRest && !depths.includes(routes.prebossNodes))
  {
    problems.push(`no rest at the pre-boss depth ${routes.prebossNodes}`);
  }
  return problems;
}

function firstDepthProblems(routes, tier, nodes)
{
  const expected = authoredRests(routes, tier).includes(FIRST_DEPTH)
    ? REST_TYPE
    : routes.firstFloor;
  if (!expected)
  {
    return [];
  }
  return nodes
    .filter(node => node.floor === FIRST_DEPTH && node.actualType !== expected)
    .map(node => `depth 1 holds ${node.actualType}, routes expects ${expected}`);
}

function shopProblems(routes, graph, nodes)
{
  const needed = routes.shopsPerBranch ?? 0;
  return graph.bossIds.flatMap((_, branch) =>
  {
    const shops = nodes.filter(node => node.branch === branch && node.actualType === SHOP_TYPE);
    return shops.length < needed
      ? [`branch ${branch} has ${shops.length} shops, shopsPerBranch is ${needed}`]
      : [];
  });
}

function threatProblems(routes, nodes)
{
  return nodes
    .filter(node => node.actualType === ELITE_TYPE && node.floor < routes.minimumThreatFloor)
    .map(node => `elite at depth ${node.floor}, before minimumThreatFloor`);
}

function mapResult(routes, map)
{
  const nodes = Object.values(map.graph.nodes);
  const problems = [
    ...restProblems(routes, map.tier, nodes),
    ...firstDepthProblems(routes, map.tier, nodes),
    ...shopProblems(routes, map.graph, nodes),
    ...threatProblems(routes, nodes),
  ];
  return {
    name: [`tier ${map.tier}`, `seed ${map.seed}`].join(NAME_SEPARATOR),
    ok: problems.length === 0,
    detail: problems.join(DETAIL_JOINER),
  };
}

// Types the generator places by rule (an elite per lane, a shop per branch) are not weighed draws.
function placedTypes(routes)
{
  const placed = new Set([REST_TYPE, BOSS_TYPE, ELITE_TYPE]);
  if ((routes.shopsPerBranch ?? 0) > 0)
  {
    placed.add(SHOP_TYPE);
  }
  return placed;
}

// variedNeighbours steers a lane away from the room beside it, so only unsteered draws are weighed.
function steered(routes, graph, node)
{
  if (routes.variedNeighbours !== true)
  {
    return false;
  }
  const lane = Number(node.id.split(LANE_SEPARATOR)[1]);
  const beside = graph.nodes[`${NODE_PREFIX}${node.floor}${LANE_SEPARATOR}${lane - 1}`];
  return Boolean(beside) && beside.branch === node.branch && beside.actualType !== REST_TYPE;
}

function pinnedDepths(routes)
{
  const pinned = new Set(Object.keys(routes.floorTypes ?? {}).map(Number));
  if (routes.firstFloor)
  {
    pinned.add(FIRST_DEPTH);
  }
  return pinned;
}

function drawnCounts(routes, graph)
{
  const placed = placedTypes(routes);
  const pinned = pinnedDepths(routes);
  const counts = {};
  for (const node of Object.values(graph.nodes))
  {
    const free = !pinned.has(node.floor) && !steered(routes, graph, node);
    if (free && !placed.has(node.actualType))
    {
      counts[node.actualType] = (counts[node.actualType] ?? 0) + 1;
    }
  }
  return counts;
}

function shareResults(routes, criteria, tier, maps)
{
  const placed = placedTypes(routes);
  const weights = Object.entries(routes.typeWeights).filter(([type]) => !placed.has(type));
  const totalWeight = sum(weights.map(([, weight]) => weight));
  const counts = {};
  for (const map of maps)
  {
    for (const [type, count] of Object.entries(drawnCounts(routes, map.graph)))
    {
      counts[type] = (counts[type] ?? 0) + count;
    }
  }
  const drawn = sum(Object.values(counts));
  return weights.map(([type, weight]) =>
  {
    const expected = weight / totalWeight;
    const actual = (counts[type] ?? 0) / drawn;
    return {
      name: [`tier ${tier}`, `${type} share`].join(NAME_SEPARATOR),
      ok: Math.abs(actual - expected) <= criteria.tolerance,
      detail: `drawn ${actual.toFixed(SHARE_DIGITS)}, typeWeights give `
        + `${expected.toFixed(SHARE_DIGITS)}, tolerance ${criteria.tolerance}`,
    };
  });
}

function loadRegistries(profileId)
{
  const profile = resolveGameProfile(profileId);
  return {
    ...createRegistries(applyGameProfileToContent(contentBundle, profile)),
    gameProfile: profile,
  };
}

function seatOfTier(seats, tier)
{
  const seat = seats.seats.find(row => row.baseTier === tier);
  if (!seat)
  {
    throw new Error(`no seat in the seats config has baseTier ${tier}`);
  }
  return seat.id;
}

export function Check({ configs, criteria })
{
  const routes = SingleData(configs, ROUTES_CONFIG);
  const seats = SingleData(configs, SEATS_CONFIG);
  const registries = loadRegistries(criteria.profile);
  const results = [];
  for (const tier of criteria.tiers)
  {
    const seat = seatOfTier(seats, tier);
    const maps = seedList(criteria.seeds).map(seed => ({
      tier,
      seed,
      graph: buildGameProfileActMap(registries, createRng(seed), seat, tier),
    }));
    results.push(...maps.map(map => mapResult(routes, map)));
    results.push(...shareResults(routes, criteria, tier, maps));
  }
  return results;
}
