// The Combat Sandbox controls from sandboxControls.json: the A/B weight slots, Apply, Refill,
// Reset, the class and enemy pickers and End turn. Wire() adds their listeners.
import controlTable from './sandboxControls.json' with { type: 'json' };
import { state } from './studioState.js';
import { Clone } from './studioCore.js';
import { Toast } from './toast.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { SyncAllViews } from './views.js';
import {
    RenderSandbox,
    StartSandboxCombat,
} from './sandbox.js';
import { RefreshRestoredNaming } from '../weightsStaging.js';
import { StudioText } from '../studioText.js';
import { dispatch } from '../../../src/engine/combat.js';

const FieldId = Object.freeze({
    activeLabel: 'ab-active-label',
    apply: 'btn-apply-sandbox',
    refill: 'btn-sandbox-refill',
    reset: 'btn-sandbox-reset',
    classPicker: 'sandbox-class',
    enemyPicker: 'sandbox-enemy',
    endTurn: 'btn-sandbox-endturn',
});
const SandboxText = Object.freeze({
    slotSaved: 'sandboxTab.controls.slotSaved',
    slotEmpty: 'sandboxTab.controls.slotEmpty',
    slotLabel: 'sandboxTab.controls.slotLabel',
    slotLoaded: 'sandboxTab.controls.slotLoaded',
    applied: 'sandboxTab.controls.applied',
    refilled: 'sandboxTab.controls.refilled',
    alreadyEnded: 'sandboxTab.controls.alreadyEnded',
    ended: 'sandboxTab.controls.ended',
    endedTurn: 'sandboxTab.controls.endedTurn',
    endTurnError: 'sandboxTab.controls.endTurnError',
});
const END_TURN_ACTION = 'endTurn';
const CHOOSE_REACTION_ACTION = 'chooseReaction';
const CLICK_EVENT = 'click';
const CHANGE_EVENT = 'change';

function element(id)
{
    return document.getElementById(id);
}

function logLine(textKey, tokens)
{
    state.sandbox.log.unshift(StudioText(textKey, tokens));
}

function saveSlot(slot)
{
    state.abSlots[slot] = Clone(state.scoring);
    const stored = {
        A: state.abSlots.A,
        B: state.abSlots.B,
    };
    localStorage.setItem(controlTable.storage, JSON.stringify(stored));
    Toast(StudioText(SandboxText.slotSaved, { slot }));
}

function loadSlot(slot)
{
    if (!state.abSlots[slot])
    {
        Toast(StudioText(SandboxText.slotEmpty, { slot }));
        return;
    }
    PushHistory();
    state.scoring = RefreshRestoredNaming(Clone(state.abSlots[slot]), state.repoScoring);
    const label = StudioText(SandboxText.slotLabel, { slot });
    state.abSlots.activeLabel = label;
    element(FieldId.activeLabel).textContent = label;
    SyncAllViews();
    SaveDraft();
    Toast(StudioText(SandboxText.slotLoaded, { slot }));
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
    logLine(SandboxText.refilled, {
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
            logLine(SandboxText.ended, { result: combat.result });
        }
        else
        {
            logLine(SandboxText.endedTurn, { turn: combat.turn });
        }
    }
    catch (error)
    {
        logLine(SandboxText.endTurnError, { message: error.message });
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
        logLine(SandboxText.alreadyEnded, { result: combat.result });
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

/** Every slot Save, then every Load, then Apply, Refill, Reset, the pickers and End turn. */
export function Wire()
{
    for (const { slot, saveId } of controlTable.slots)
    {
        element(saveId).addEventListener(CLICK_EVENT, () => saveSlot(slot));
    }
    for (const { slot, loadId } of controlTable.slots)
    {
        element(loadId).addEventListener(CLICK_EVENT, () => loadSlot(slot));
    }
    element(FieldId.apply).addEventListener(CLICK_EVENT, () =>
    {
        StartSandboxCombat();
        Toast(StudioText(SandboxText.applied));
    });
    element(FieldId.refill).addEventListener(CLICK_EVENT, refillPlayer);
    element(FieldId.reset).addEventListener(CLICK_EVENT, StartSandboxCombat);
    element(FieldId.classPicker).addEventListener(CHANGE_EVENT, StartSandboxCombat);
    element(FieldId.enemyPicker).addEventListener(CHANGE_EVENT, StartSandboxCombat);
    element(FieldId.endTurn).addEventListener(CLICK_EVENT, endTurn);
}
