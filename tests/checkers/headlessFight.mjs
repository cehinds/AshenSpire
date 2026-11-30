// tests/checkers/headlessFight.mjs — plays one seeded headless fight with the simulators' bot.
// The bot is tools/simbot.mjs's leftmost affordable card, as tools/runsim.mjs plays it.

import { cardChoicePlan, dispatch } from '../../src/engine/combat.js';
import { createRng } from '../../src/engine/rng.js';
import { createRunCombat } from '../../src/engine/runCombat.js';
import { gameContent } from '../../src/model/gameProfile.js';
import { createIdGen, createRunState } from '../../src/model/state.js';
import {
    affordableCards,
    botCardTargetId,
    botControlAction,
    IsEngineRefusal,
    outOfPlaysAction,
    refusalsFor,
} from '../../tools/simbot.mjs';

const COMBAT_EXPANSION_VERSION = 2;
const RUN_ID_PREFIX = 'sim';
const PLAY_CARD_ACTION = 'playCard';
const END_TURN_ACTION = Object.freeze({ type: 'endTurn' });
const CLASS_UNLOCKS_CONTENT = 'classUnlocks';
const UNLOCK_RUN_PREFIX = 'fightsFinish-unlock-';

// Profile meta with one completed run per unlock step, so every configured class can start.
function allClassesUnlockedMeta(registries)
{
    const profile = registries.gameProfile;
    const sequence = gameContent(profile, CLASS_UNLOCKS_CONTENT)?.sequence ?? [];
    const completedRunIds = Array.from(sequence.keys(), step => `${UNLOCK_RUN_PREFIX}${step}`);
    return {
        gameProfileUnlocks: {
            [profile.id]: {
                completedRunIds,
            },
        },
    };
}

function playCardAction(
    registries,
    combat,
    card,
)
{
    const target = combat.enemies.find(enemy => enemy.alive);
    const choicePlan = cardChoicePlan(combat, card.instanceId);
    return {
        type: PLAY_CARD_ACTION,
        cardInstanceId: card.instanceId,
        targetId: botCardTargetId(
            registries,
            combat,
            card,
            target?.id,
        ),
        choice: choicePlan?.options[0]?.id,
    };
}

// True when the action resolved; false when the engine refused it at its door.
function dispatchOrRefused(combat, action)
{
    try
    {
        dispatch(combat, action);
        return true;
    }
    catch (error)
    {
        if (!IsEngineRefusal(error))
        {
            throw error;
        }
        return false;
    }
}

function playOrRefuse(
    registries,
    combat,
    card,
    refused,
)
{
    const action = playCardAction(
        registries,
        combat,
        card,
    );
    if (!dispatchOrRefused(combat, action))
    {
        refused.add(card.instanceId);
    }
}

function botStep(registries, combat)
{
    const control = botControlAction(combat);
    if (control)
    {
        dispatch(combat, control);
        return;
    }
    const refused = refusalsFor(combat);
    const [card] = affordableCards(
        registries,
        combat,
        refused,
    );
    if (card)
    {
        playOrRefuse(
            registries,
            combat,
            card,
            refused,
        );
        return;
    }
    const drink = outOfPlaysAction(
        registries,
        combat,
        refused,
    );
    if (drink && dispatchOrRefused(combat, drink))
    {
        return;
    }
    dispatch(combat, END_TURN_ACTION);
}

function openFight({
    registries,
    classId,
    enemyId,
    seed,
    statuses,
})
{
    const run = createRunState({
        seed,
        classId,
        registries,
        combatExpansionVersion: COMBAT_EXPANSION_VERSION,
        profileMeta: allClassesUnlockedMeta(registries),
    });
    run._id = createIdGen(RUN_ID_PREFIX);
    return createRunCombat({
        registries,
        rng: createRng(seed),
        run,
        enemyIds: [enemyId],
        enemyStatuses: statuses.enemy,
        playerStatuses: statuses.player,
    });
}

// { result, turn, actions }: result is null when the fight was still open at a limit.
// `registries` are the profile-bound ones the game builds, so the run carries its gameProfile.
export function PlayFight({
    registries,
    classId,
    enemyId,
    seed,
    limits,
    statuses,
})
{
    const combat = openFight({
        registries,
        classId,
        enemyId,
        seed,
        statuses,
    });
    let actions = 0;
    while (!combat.result && combat.turn <= limits.turnLimit && actions < limits.actionLimit)
    {
        botStep(registries, combat);
        actions += 1;
    }
    return {
        result: combat.result ?? null,
        turn: combat.turn,
        actions,
    };
}
