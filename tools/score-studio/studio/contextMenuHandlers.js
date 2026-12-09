// Wires the shared context menu to the Studio: finds the target under a press, gathers its facts,
// and runs the chosen action through the Studio's own command functions.
import registry from './contextMenuTargets.json' with { type: 'json' };
import { ContextMenu } from './kit/contextMenu.js';
import {
    MatchTarget,
    MenuItems,
} from './kit/contextMenuRegistry.js';
import menuData from './fieldMenuData.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import { registries } from './studioCore.js';
import { SelectStudioCard } from './cardGallery.js';
import {
    MutateSelectedCard,
    SelectedCardDef,
} from './cardEdit.js';
import { CardFieldFacts } from './cardFieldFacts.js';
import { ResolveRuleLink } from './ruleLinks.js';
import { FieldValue } from './workspace/inspector/cardViewModel.js';
import { ResetField } from './fieldReset.js';
import { FieldWeightPopover } from './fieldWeightPopover.js';
import { OpenFieldList } from './fieldListDialog.js';
import {
    OpenGameRules,
    OpenNamingWeights,
    OpenWeightRow,
} from './fieldMenuNavigation.js';
import {
    LivePaneFacts,
    RunPaneAction,
} from './paneActionHandlers.js';
import tileConfig from './kit/tileActions.json' with { type: 'json' };
import {
    Notify,
    TextGroup,
} from './kit/text.js';

const tileAttributes = tileConfig.attributes;
const PANE_ACTIONS = new Set(registry.paneActions);
const tileText = TextGroup(registry.tileTextGroup);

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
    cardField: CardFieldFacts,
});
const weightPopover = new FieldWeightPopover();

function cardName(cardId)
{
    return state.cards.find(card => card.id === cardId)?.name || cardId;
}

const Actions = Object.freeze({
    edit: (args, context) => StudioUi.cardEditorDockUi?.edit(context.cardId),
    testInFight: () => document.getElementById(registry.buttonIds.testInFight)?.click(),
    editWeight: (args, context) => weightPopover.Open(context.anchor, context.weightKey),
    editList: (args, context) => OpenFieldList(context.list),
    generateSettings: () => OpenNamingWeights(),
    resetField: (args, context) => resetField(context),
    openWeights: (args, context) => OpenWeightRow(context.weightKey),
    openGameRules: (args, context) => openGameRules(context),
    copyId: (args, context) =>
    {
        navigator.clipboard?.writeText(context.cardId);
        Notify(tileText.idCopied, { name: cardName(context.cardId) });
    },
});

function resetField(context)
{
    const cardId = SelectedCardDef()?.id;
    const spec = menuData.resets[context.reset];
    if (!spec || !registries.cards.has(cardId))
    {
        return;
    }
    const shipped = registries.cards.get(cardId);
    MutateSelectedCard(
        def => ResetField(
            def,
            shipped,
            spec,
        ),
        { autoName: false },
    );
}

function openGameRules(context)
{
    const listSpec = menuData.lists[context.list];
    const def = SelectedCardDef();
    const value = listSpec.valueField && def
        ? FieldValue(listSpec.valueField, def).value
        : null;
    OpenGameRules(listSpec.section, ResolveRuleLink(context.list, value)?.entry);
}

function resolvePress({ target })
{
    if (target.closest?.(tileAttributes.kindSelector))
    {
        return null;
    }
    const hit = MatchTarget(registry, target);
    if (!hit)
    {
        return null;
    }
    const provided = FactProviders[hit.target.facts](hit);
    if (!provided)
    {
        return null;
    }
    const { facts, context } = provided;
    return {
        items: MenuItems(
            registry,
            hit.target.menu,
            facts,
        ),
        context,
    };
}

function runAction(
    action,
    args,
    context,
)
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
