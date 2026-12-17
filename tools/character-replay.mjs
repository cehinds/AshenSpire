// tools/character-replay.mjs - seeded fight replays for every enemy (CM0).
//
// Each enemy fights a few seeded fights against one fixed player, driven by a scripted
// policy. A fight is recorded as its ordered command list plus digests of the event log,
// the saved combat state and the enemy intents, and the RNG counters. Replaying the
// commands on a fresh fight must give the same record, so a later change to how
// characters are built can prove fights are byte-identical.
//
// Usage: node tools/character-replay.mjs [--write | --check]
//   --write  play the fights and write the snapshot file (the default prints a summary only)
//   --check  play the fights and compare them with the snapshot file; exit 1 on a difference

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProfile } from './coresim.mjs';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { dispatch } from '../src/engine/combat.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { serializeCombatSnapshot } from '../src/engine/combatSnapshot.js';
import
{
  affordableCards,
  botControlAction,
  botCardTargetId,
  refusalsFor,
  IsEngineRefusal,
} from './simbot.mjs';

const THIS_FILE = fileURLToPath(import.meta.url);
const TOOLS_DIRECTORY = dirname(THIS_FILE);
const CONFIG_PATH = join(TOOLS_DIRECTORY, 'character-replay.config.json');
const ROOT_DIRECTORY = dirname(TOOLS_DIRECTORY);
const PLAY_PREFIX = 'p';
const TARGET_SEPARATOR = '.';
const END_TURN_TOKEN = 'e';
const JSON_PREFIX = 'j';
const TOKEN_SEPARATOR = ' ';
const SNAPSHOT_VERSION = 1;
const WRITE_COMMAND = 'node tools/character-replay.mjs --write';

// ---- config and context ----------------------------------------------------------------------

export function LoadReplayConfig()
{
  return JSON.parse(readFileSync(CONFIG_PATH, 'utf8'));
}

export function CreateReplayContext()
{
  const { registries } = loadProfile();
  return { registries, config: LoadReplayConfig() };
}

export function RosterEnemyIds(context)
{
  return context.registries.enemies.ids();
}

/** One entry per fight of each enemy: its seed and the policy that plays it. */
export function FightPlan(config)
{
  const plan = [];
  for (const policy of config.policies)
  {
    for (let count = 0; count < policy.seeds; count += 1)
    {
      plan.push({ seed: config.seedBase + plan.length, policyId: policy.id });
    }
  }
  return plan;
}

function policyOf(context, policyId)
{
  return context.config.policies.find(policy => policy.id === policyId);
}

// ---- digests ---------------------------------------------------------------------------------

function digestOf(value, length)
{
  const text = JSON.stringify(value);
  return createHash('sha256').update(text).digest('hex').slice(0, length);
}

function intentsOf(combat)
{
  return combat.enemies.map(enemy => [enemy.id, enemy.alive, enemy.intent ?? null]);
}

function nonZeroCounters(rng)
{
  return Object.fromEntries(Object.entries(rng.getCounters()).filter(([, count]) => count > 0));
}

function startFight(context, enemyId, seed, policyId)
{
  const { registries, config } = context;
  const run = createRunState({ registries, classId: config.classId, seed });
  Object.assign(run, policyOf(context, policyId).runPosition ?? {});
  const rng = createRng(seed);
  const combat = createRunCombat({
    registries,
    rng,
    run,
    enemyIds: [enemyId],
    hpMult: config.enemyHpMultiplier,
  });
  const intentTrail = [intentsOf(combat)];
  return { combat, rng, intentTrail };
}

function recordOf(context, enemyId, seed, policyId, fight, commands)
{
  const { combat, rng, intentTrail } = fight;
  const length = context.config.digestLength;
  return {
    enemyId,
    seed,
    policy: policyId,
    result: combat.result ?? 'open',
    turns: combat.turn,
    commands: commands.join(TOKEN_SEPARATOR),
    eventLog: digestOf(combat.eventLog, length),
    state: digestOf(serializeCombatSnapshot(combat), length),
    intents: digestOf(intentTrail, length),
    rng: nonZeroCounters(rng),
  };
}

// ---- commands: a compact, replayable form of the actions the policy takes -------------------

function livingTargetIndex(combat)
{
  return combat.enemies.findIndex(enemy => enemy.alive);
}

function playToken(handIndex, targetIndex)
{
  return targetIndex === undefined
    ? `${PLAY_PREFIX}${handIndex}`
    : `${PLAY_PREFIX}${handIndex}${TARGET_SEPARATOR}${targetIndex}`;
}

function actionOfToken(combat, token)
{
  if (token === END_TURN_TOKEN)
  {
    return { type: 'endTurn' };
  }
  if (token.startsWith(JSON_PREFIX))
  {
    return JSON.parse(token.slice(JSON_PREFIX.length));
  }
  const [handText, targetText] = token.slice(PLAY_PREFIX.length).split(TARGET_SEPARATOR);
  const action = {
    type: 'playCard',
    cardInstanceId: combat.piles.hand[Number(handText)].instanceId,
  };
  if (targetText !== undefined)
  {
    action.targetId = combat.enemies[Number(targetText)].id;
  }
  return action;
}

function applyToken(fight, token)
{
  dispatch(fight.combat, actionOfToken(fight.combat, token));
  fight.intentTrail.push(intentsOf(fight.combat));
}

// ---- the scripted player ---------------------------------------------------------------------

const CARD_PICKERS = {
  first: cards => cards[0],
  last: cards => cards.at(-1),
};

function pickedCard(context, fight, policy)
{
  const cards = affordableCards(context.registries, fight.combat, refusalsFor(fight.combat));
  return cards.length === 0 ? undefined : CARD_PICKERS[policy.pickFrom](cards);
}

function playedTokenOrNull(context, fight, card)
{
  const { registries } = context;
  const { combat } = fight;
  const targetIndex = livingTargetIndex(combat);
  const targetId = botCardTargetId(registries, combat, card, combat.enemies[targetIndex].id);
  const token = playToken(
    combat.piles.hand.indexOf(card),
    targetId === undefined ? undefined : targetIndex,
  );
  try
  {
    applyToken(fight, token);
    return token;
  }
  catch (error)
  {
    if (!IsEngineRefusal(error))
    {
      throw error;
    }
    refusalsFor(combat).add(card.instanceId);
    return null;
  }
}

function nextToken(context, fight, policy)
{
  const { combat } = fight;
  const control = botControlAction(combat);
  if (control)
  {
    const token = `${JSON_PREFIX}${JSON.stringify(control)}`;
    applyToken(fight, token);
    return token;
  }
  const card = pickedCard(context, fight, policy);
  if (!card)
  {
    applyToken(fight, END_TURN_TOKEN);
    return END_TURN_TOKEN;
  }
  return playedTokenOrNull(context, fight, card);
}

export function PlayFight(context, enemyId, { seed, policyId })
{
  const { maxTurns, maxActions } = context.config;
  const policy = policyOf(context, policyId);
  const fight = startFight(context, enemyId, seed, policyId);
  const commands = [];
  let attempts = 0;
  while (!fight.combat.result && fight.combat.turn <= maxTurns && attempts < maxActions)
  {
    attempts += 1;
    const token = nextToken(context, fight, policy);
    if (token !== null)
    {
      commands.push(token);
    }
  }
  return recordOf(context, enemyId, seed, policyId, fight, commands);
}

// ---- replay ----------------------------------------------------------------------------------

/** Replays a record's commands on a fresh fight; stopAfter limits how many (for a mid-fight save). */
export function ReplayFightToState(context, record, stopAfter = Infinity)
{
  const fight = startFight(context, record.enemyId, record.seed, record.policy);
  const tokens = record.commands === '' ? [] : record.commands.split(TOKEN_SEPARATOR);
  for (const token of tokens.slice(0, stopAfter))
  {
    applyToken(fight, token);
  }
  return { ...fight, tokens };
}

export function ReplayFight(context, record)
{
  const fight = ReplayFightToState(context, record);
  return recordOf(context, record.enemyId, record.seed, record.policy, fight, fight.tokens);
}

// ---- snapshot file ---------------------------------------------------------------------------

export function PlayAllFights(context)
{
  const fights = [];
  for (const enemyId of RosterEnemyIds(context))
  {
    for (const entry of FightPlan(context.config))
    {
      fights.push(PlayFight(context, enemyId, entry));
    }
  }
  return { version: SNAPSHOT_VERSION, fights };
}

export function SnapshotPath(context)
{
  return join(ROOT_DIRECTORY, context.config.snapshotPath);
}

export function ReadSnapshot(context)
{
  return JSON.parse(readFileSync(SnapshotPath(context), 'utf8'));
}

export function RegenerateAdvice(differingCount)
{
  return `${differingCount} fight(s) differ from the snapshot. If the behaviour change was `
    + `intended, regenerate it in the same change: ${WRITE_COMMAND}`;
}

function differences(expected, actual)
{
  const problems = [];
  if (expected.fights.length !== actual.fights.length)
  {
    problems.push(`fight count ${expected.fights.length} -> ${actual.fights.length}`);
  }
  actual.fights.forEach((fight, index) =>
  {
    if (JSON.stringify(fight) !== JSON.stringify(expected.fights[index]))
    {
      problems.push(`${fight.enemyId} seed ${fight.seed}`);
    }
  });
  return problems;
}

function main(argument)
{
  const context = CreateReplayContext();
  const started = Date.now();
  const snapshot = PlayAllFights(context);
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const open = snapshot.fights.filter(fight => fight.result === 'open').length;
  console.log(`${snapshot.fights.length} fights in ${seconds}s (${open} left open at the turn cap)`);
  if (argument === '--write')
  {
    writeFileSync(SnapshotPath(context), `${JSON.stringify(snapshot)}\n`);
    console.log(`wrote ${context.config.snapshotPath}`);
    return 0;
  }
  if (argument === '--check')
  {
    const problems = differences(ReadSnapshot(context), snapshot);
    problems.forEach(problem => console.log(`DIFFERS ${problem}`));
    console.log(problems.length === 0 ? 'snapshots match' : RegenerateAdvice(problems.length));
    return problems.length === 0 ? 0 : 1;
  }
  return 0;
}

if (process.argv[1] === THIS_FILE)
{
  process.exitCode = main(process.argv[2]);
}
