// Wires the shared context menu to the Studio: finds the target under a press, gathers its facts,
// and runs the chosen action through the Studio's own command functions.
import registry from './contextMenuTargets.json' with { type: 'json' };
import { ContextMenu } from './kit/contextMenu.js';
import {
    MatchTarget,
    MenuItems,
} from './kit/contextMenuRegistry.js';
import { state, StudioUi } from './studioState.js';
import { SelectStudioCard } from './cardGallery.js';
import {
    LivePaneFacts,
    RunPaneAction,
} from './paneActionHandlers.js';
import { Toast } from './toast.js';
import { StudioText } from '../studioText.js';

const PANE_ACTIONS = new Set(registry.paneActions);
const Text = Object.freeze({
    idCopied: 'contextMenu.tile.idCopied',
});

function cardTileFacts(hit)
{
    const cardId = hit.element.getAttribute(hit.target.idAttribute);
    SelectStudioCard(cardId);
    return {
        facts: LivePaneFacts(),
        context: { cardId },
    };
}

const FactProviders = Object.freeze({
    cardTile: cardTileFacts,
});

function cardName(cardId)
{
    return state.cards.find(card => card.id === cardId)?.name || cardId;
}

const Actions = Object.freeze({
    edit: (args, context) => StudioUi.cardEditorDockUi?.edit(context.cardId),
    testInFight: () => document.getElementById(registry.buttonIds.testInFight)?.click(),
    copyId: (args, context) =>
    {
        navigator.clipboard?.writeText(context.cardId);
        Toast(StudioText(Text.idCopied, { name: cardName(context.cardId) }));
    },
});

function resolvePress({ target })
{
    const hit = MatchTarget(registry, target);
    if (!hit)
    {
        return null;
    }
    const { facts, context } = FactProviders[hit.target.facts](hit);
    return {
        items: MenuItems(registry, hit.target.menu, facts),
        context,
    };
}

function runAction(action, args, context)
{
    if (PANE_ACTIONS.has(action))
    {
        RunPaneAction(action, args);
        return;
    }
    Actions[action]?.(args, context);
}

export function Wire()
{
    const menu = new ContextMenu({
        doc: document,
        resolve: resolvePress,
        run: runAction,
    });
    menu.Attach(document);
}
