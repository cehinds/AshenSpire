// The Combat Sandbox controls from sandboxControls.json: the A/B weight slots, Apply, Refill,
// Reset, the class and enemy pickers and End turn. Wire() adds their listeners.
import controlTable from './sandboxControls.json' with { type: 'json' };
import { state } from './studioState.js';
import { Clone } from './studioCore.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAllViews } from './views.js';
import { RenderSandbox } from './sandbox.js';
import { PlayDebugState } from './playDebug/playDebugChannel.js';
import { RunDebugAction } from './playDebug/playActionsFlow.js';
import { PrepareSandboxLaunch } from './playDebug/playSandboxScenarioModel.js';
import { StartPlayFight } from './playView.js';
import { RefreshRestoredNaming } from '../weightsStaging.js';
import {
    Notify,
    TextGroup,
} from './kit/text.js';
import { dispatch } from '../../../src/engine/combat.js';
import { ById } from './kit/dom.js';
import { BindControls } from './kit/controlBinder.js';

const FieldId = Object.freeze(controlTable.fieldIds);
const sandboxText = TextGroup(controlTable.textGroup);
const END_TURN_ACTION = controlTable.actions.endTurn;
const CHOOSE_REACTION_ACTION = controlTable.actions.chooseReaction;
function launchPlaytestSandbox()
{
    PrepareSandboxLaunch();
    document.querySelector(controlTable.sandboxTabSelector)?.click();
    StartPlayFight();
}

const SandboxActions = Object.freeze({
    saveSlot: (event, slot) => saveSlot(slot),
    loadSlot: (event, slot) => loadSlot(slot),
    apply: () =>
    {
        launchPlaytestSandbox();
        Notify(sandboxText.applied);
    },
    refill: () =>
    {
        if (PlayDebugState().ready)
        {
            RunDebugAction(controlTable.actions.debugRefill, {});
            return;
        }
        refillPlayer();
    },
    restart: launchPlaytestSandbox,
    endTurn: () =>
    {
        if (PlayDebugState().ready)
        {
            RunDebugAction(controlTable.actions.debugSkipTurn, {});
            return;
        }
        endTurn();
    },
});

function logLine(textEntry, tokens)
{
    state.sandbox.log.unshift(textEntry(tokens));
}

function saveSlot(slot)
{
    state.abSlots[slot] = Clone(state.scoring);
    const stored = {
        A: state.abSlots.A,
        B: state.abSlots.B,
    };
    localStorage.setItem(controlTable.storage, JSON.stringify(stored));
    Notify(sandboxText.slotSaved, { slot });
}

function loadSlot(slot)
{
    if (!state.abSlots[slot])
    {
        Notify(sandboxText.slotEmpty, { slot });
        return;
    }
    PushHistory();
    state.scoring = RefreshRestoredNaming(Clone(state.abSlots[slot]), state.repoScoring);
    const label = sandboxText.slotLabel({ slot });
    state.abSlots.activeLabel = label;
    ById(FieldId.activeLabel).textContent = label;
    SyncAllViews();
    SaveDraft();
    Notify(sandboxText.slotLoaded, { slot });
}

function refilled(maximum)
{
    return Math.max(maximum || controlTable.refill.fallbackMaximum, controlTable.refill.minimum);
}

function refillPlayer()
{
    if (!state.sandbox.combat)
    {
        return;
    }
    const player = state.sandbox.combat.player;
    const stamina = refilled(player.maxStamina);
    const mana = refilled(player.maxMana);
    player.stamina = stamina;
    player.mana = mana;
    logLine(sandboxText.refilled, {
        stamina,
        mana,
    });
    RenderSandbox();
}

// Reactions are off in the sandbox; decline any the enemy turn still offers so the turn can finish.
function declineReactions(combat)
{
    for (let guard = 0; guard < controlTable.endTurnReactionLimit; guard++)
    {
        if (!combat.pendingReaction || combat.result)
        {
            return;
        }
        dispatch(combat, {
            type: CHOOSE_REACTION_ACTION,
            offerId: combat.pendingReaction.id,
            optionId: null,
        });
    }
}

function runEndTurn(combat)
{
    try
    {
        dispatch(combat, { type: END_TURN_ACTION });
        declineReactions(combat);
        if (combat.result)
        {
            logLine(sandboxText.ended, { result: combat.result });
        }
        else
        {
            logLine(sandboxText.endedTurn, { turn: combat.turn });
        }
    }
    catch (error)
    {
        logLine(sandboxText.endTurnError, { message: error.message });
    }
}

function endTurn()
{
    const combat = state.sandbox.combat;
    if (!combat)
    {
        return;
    }
    if (combat.result)
    {
        logLine(sandboxText.alreadyEnded, { result: combat.result });
        RenderSandbox();
        return;
    }
    runEndTurn(combat);
    RenderSandbox();
}

/** Reads the stored A/B slots at boot; a missing or unreadable store leaves them empty. */
export function LoadAbSlots()
{
    try
    {
        const stored = JSON.parse(localStorage.getItem(controlTable.storage) || 'null');
        if (stored)
        {
            state.abSlots.A = stored.A || null;
            state.abSlots.B = stored.B || null;
        }
    }
    catch
    {
        // An unreadable store keeps the empty slots.
    }
}

/** Binds sandboxControls.json's bindings in order. */
export function Wire()
{
    BindControls(controlTable.bindings, SandboxActions);
}
