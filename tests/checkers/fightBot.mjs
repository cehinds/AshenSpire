// tests/checkers/fightBot.mjs — plays one headless fight with the simulator bot's choices.
// Card, control and Mana-charge choices come from tools/simbot.mjs, as tools/runsim.mjs makes them.

import { cardChoicePlan, dispatch } from '../../src/engine/combat.js';
import { createRunCombat } from '../../src/engine/runCombat.js';
import { createRng } from '../../src/engine/rng.js';
import { createRunState } from '../../src/model/state.js';
import {
  affordableCards,
  botCardTargetId,
  botControlAction,
  outOfPlaysAction,
  refusalsFor,
} from '../../tools/simbot.mjs';

const END_TURN_ACTION = Object.freeze({ type: 'endTurn' });
const PLAY_CARD_ACTION = 'playCard';

// A door refusal (a playIf gate, a range route, a cost) is set aside; any other throw escapes.
function isRefusal(error, refusals)
{
  const message = String(error?.message);
  return Boolean(error?.playRefusal) || refusals.some(pattern => pattern.test(message));
}

function tryDispatch(combat, action, refusals)
{
  try
  {
    dispatch(combat, action);
    return true;
  }
  catch (error)
  {
    if (!isRefusal(error, refusals))
    {
      throw error;
    }
    return false;
  }
}

function playCardAction(registries, combat, card)
{
  const target = combat.enemies.find(enemy => enemy.alive);
  const choicePlan = cardChoicePlan(combat, card.instanceId);
  return {
    type: PLAY_CARD_ACTION,
    cardInstanceId: card.instanceId,
    targetId: botCardTargetId(registries, combat, card, target?.id),
    choice: choicePlan?.options[0]?.id,
  };
}

function outOfPlays(registries, combat, refused, refusals)
{
  const drink = outOfPlaysAction(registries, combat, refused);
  if (drink && tryDispatch(combat, drink, refusals))
  {
    return;
  }
  dispatch(combat, END_TURN_ACTION);
}

function botStep(registries, combat, refusals)
{
  const control = botControlAction(combat);
  if (control)
  {
    dispatch(combat, control);
    return;
  }
  const refused = refusalsFor(combat);
  const [card] = affordableCards(registries, combat, refused);
  if (!card)
  {
    outOfPlays(registries, combat, refused, refusals);
    return;
  }
  if (!tryDispatch(combat, playCardAction(registries, combat, card), refusals))
  {
    refused.add(card.instanceId);
  }
}

// The fight a fresh run of the class opens against the enemies, played until it ends or a limit.
export function PlayFight({ registries, classId, seed, enemyIds, limits, refusals })
{
  const run = createRunState({
    registries,
    seed,
    classId,
  });
  const combat = createRunCombat({
    registries,
    rng: createRng(seed),
    run,
    enemyIds,
  });
  let actions = 0;
  while (!combat.result && combat.turn <= limits.turnLimit && actions < limits.actionLimit)
  {
    botStep(registries, combat, refusals);
    actions += 1;
  }
  return {
    result: combat.result,
    turn: combat.turn,
    actions,
  };
}
