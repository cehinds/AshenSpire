// Runs the pane strip's actions by calling what the rest of the Studio already uses: the card
// command buttons, the Save button, the deck workspace's mutateDeck and the templates dialogs.
import commandTable from './cardCommands.json' with { type: 'json' };
import paneTable from './paneActions.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import { registries } from './studioCore.js';
import { SelectedCardDef, MutateSelectedCard } from './cardEdit.js';
import { CardCanSave } from './cardSaveButton.js';
import {
    CopyCardJson,
    ExportCardJson,
    OpenCardJson,
} from './cardJsonDialog.js';
import {
    DuplicateSelectedCard,
    RevertSelectedCard,
} from './cardCommands.js';
import cardSaveTable from './cardSaveButton.json' with { type: 'json' };
import { AskDeck, AskName } from './paneNameDialog.js';
import { PackBaselineCardOf } from './packCardSave.js';
import { Toast } from './toast.js';
import { BuildPaneFacts } from './paneActionFacts.js';
import { PaneStrip } from './paneActionStrip.js';
import { ConfirmDeckChange } from '../deckConfirm.js';
import {
    deckCatalogOptions,
    resolveStudioDeck,
} from '../deckCatalog.js';
import {
    addSelectedCardsToDeck,
    isAddedCard,
    removeSelectedCardsFromDeck,
} from '../cardSelection.js';
import { ApplyTemplateFields } from '../cardTemplates.js';
import { StudioText } from '../studioText.js';
import { WithCardSelected } from './workspace/inspector/cardFieldEdits.js';

const ButtonId = commandTable.buttonIds;
const Text = Object.freeze({
    added: 'editorDock.deckFields.added',
    removed: 'editorDock.deckFields.removed',
    deleteConfirm: 'editorDock.paneActions.confirmDelete',
    applyConfirm: 'editorDock.paneActions.confirmApply',
    applied: 'editorDock.paneActions.applied',
    revertConfirm: 'editorDock.cardSave.menu.revert',
    reverted: 'editorDock.cardSave.menu.reverted',
});
const SaveAsText = Object.freeze({
    heading: 'editorDock.cardSave.menu.saveAsHeading',
    note: 'editorDock.cardSave.menu.saveAsNote',
    label: 'editorDock.cardSave.menu.saveAsLabel',
    confirmText: 'editorDock.cardSave.menu.saveAsConfirm',
    cancelText: 'editorDock.cardSave.menu.saveAsCancel',
});
const SaveToDeckText = paneTable.deckDialogText.modal;
const ConfirmPart = Object.freeze({
    heading: 'heading',
    note: 'note',
    confirm: 'confirmText',
    cancel: 'cancelText',
});
const NO_CARD = Object.freeze({ id: '' });

function clickCommand(buttonId)
{
    document.getElementById(buttonId)?.click();
}

function deckRows()
{
    return deckCatalogOptions(state)
        .map(row => resolveStudioDeck(state, row.id))
        .filter(Boolean);
}

function templateList()
{
    return StudioUi.cardTemplatesUi?.workingCopy() || [];
}

/** The facts for the active card; an empty set while no card is active. */
export function LivePaneFacts()
{
    const card = SelectedCardDef();
    return BuildPaneFacts({
        card: card || NO_CARD,
        unsaved: CardCanSave(card?.id),
        saving: Boolean(StudioUi.cardSaveButtonUi?.isSaving()),
        canRevert: Boolean(card && CardCanSave(card.id) && PackBaselineCardOf(card.id)),
        canPublish: false,
        added: card
            ? isAddedCard(card)
            : false,
        inGame: card
            ? registries.cards.has(card.id)
            : false,
        decks: card
            ? deckRows()
            : [],
        templates: templateList(),
    });
}

function confirmTexts(textKey, tokens)
{
    const words = {};
    for (const [part, key] of Object.entries(ConfirmPart))
    {
        words[key] = StudioText(`${textKey}.${part}`, tokens);
    }
    return words;
}

function afterChange()
{
    StudioUi.cardEditorDockUi?.refreshActions?.();
}

async function deleteCard(card)
{
    const asked = confirmTexts(Text.deleteConfirm, { name: card.name });
    if (await ConfirmDeckChange(document, asked))
    {
        clickCommand(ButtonId.delete);
    }
}

async function applyTemplate(card, templateId)
{
    const template = templateList().find(entry => entry.id === templateId);
    if (!template)
    {
        return;
    }
    const tokens = {
        name: card.name,
        template: template.name,
    };
    const asked = confirmTexts(Text.applyConfirm, tokens);
    if (!await ConfirmDeckChange(document, asked))
    {
        return;
    }
    ApplyTemplateTo(card, template);
    Toast(StudioText(Text.applied, tokens));
}

/** Applies the template to the card named, even when another card was selected meanwhile. */
export function ApplyTemplateTo(card, template)
{
    WithCardSelected(card.id, () => MutateSelectedCard(
        def => ApplyTemplateFields(def, template),
        { autoName: false },
    ));
}

function dialogTexts(textKeys, card)
{
    const asked = {};
    for (const [part, key] of Object.entries(textKeys))
    {
        asked[part] = StudioText(key, { name: card.name });
    }
    return asked;
}

async function saveAs(card)
{
    const name = await AskName(
        document,
        dialogTexts(SaveAsText, card),
        card.name,
    );
    if (name && DuplicateSelectedCard(name))
    {
        await StudioUi.cardSaveButtonUi?.run();
    }
}

async function revert(card)
{
    const asked = confirmTexts(Text.revertConfirm, { name: card.name });
    if (await ConfirmDeckChange(document, asked))
    {
        Toast(StudioText(Text.reverted, { name: RevertSelectedCard() }));
    }
}

async function chooseDecks(card)
{
    const chosen = await AskDeck(
        document,
        dialogTexts(SaveToDeckText, card),
        LivePaneFacts().decksToAdd,
    );
    return {
        targetIds: chosen?.deckIds || [],
        openDeck: Boolean(chosen?.openDeck),
    };
}

async function saveToDeck(card, deckId)
{
    const { targetIds, openDeck } = deckId
        ? {
            targetIds: [deckId],
            openDeck: false,
        }
        : await chooseDecks(card);
    if (!targetIds.length)
    {
        return;
    }
    let lastSavedDeckId = '';
    for (const id of targetIds)
    {
        lastSavedDeckId = changeDeck(
            card,
            id,
            addSelectedCardsToDeck,
            Text.added,
        ) || id;
    }
    await StudioUi.cardSaveButtonUi?.run();
    if (openDeck && lastSavedDeckId)
    {
        StudioUi.deckListPanelUi?.open(lastSavedDeckId);
    }
}

function changeDeck(card, deckId, change, textKey)
{
    const deck = resolveStudioDeck(state, deckId);
    const target = StudioUi.deckWorkspaceUi.mutateDeck(
        deckId,
        (decks, targetId) => change(decks, targetId, [card.id]),
        { open: false },
    );
    const shown = resolveStudioDeck(state, target) || deck;
    Toast(StudioText(textKey, {
        card: card.name,
        deck: shown.name,
    }));
    return target;
}

const Actions = Object.freeze({
    save: () => StudioUi.cardSaveButtonUi?.run(),
    duplicate: () => clickCommand(ButtonId.duplicate),
    reset: () => clickCommand(ButtonId.reset),
    delete: card => deleteCard(card),
    viewJson: card => OpenCardJson(card.id),
    rebalance: card => StudioUi.studioToolsUi.openBalanceSelection([card.id]),
    saveTemplate: card => StudioUi.cardTemplatesUi?.openSaveAsTemplate(card.id),
    newFromTemplate: () => StudioUi.cardTemplatesUi?.openPicker(),
    applyTemplate: (card, args) => applyTemplate(card, args.id),
    addToDeck: (card, args) => changeDeck(card, args.id, addSelectedCardsToDeck, Text.added),
    removeFromDeck: (card, args) =>
        changeDeck(card, args.id, removeSelectedCardsFromDeck, Text.removed),
    saveAs: card => saveAs(card),
    revert: card => revert(card),
    saveToDeck: (card, args) => saveToDeck(card, args.id),
    exportJson: card => ExportCardJson(card),
    copyJson: card => CopyCardJson(card),
    publish: () => undefined,
});

/** Save as, from the Ctrl+Shift+S chord: asks a name, then saves the copy as a new card. */
export function SaveSelectedCardAs()
{
    RunPaneAction('saveAs', {});
}

/** Runs one strip action on the active card; the tile menu shares it. */
export function RunPaneAction(action, args)
{
    const card = SelectedCardDef();
    if (!card || !Actions[action])
    {
        return;
    }
    Promise.resolve(Actions[action](card, args)).finally(afterChange);
}

/** Draws the caret beside the card header's Save button; its menu is cardSaveButton.json's. */
export function MountSaveMenu(host)
{
    if (!host)
    {
        return;
    }
    const menuTable = {
        strip: paneTable.strip,
        ...cardSaveTable.menu,
    };
    new PaneStrip({
        doc: document,
        strip: host,
        table: menuTable,
        getFacts: LivePaneFacts,
        run: RunPaneAction,
    }).render();
}

/** Returns draw(strip): paints the strip for the active card and keeps one PaneStrip per node. */
export function CreatePaneActions()
{
    const strips = new WeakMap();
    return strip =>
    {
        if (!strips.has(strip))
        {
            strips.set(strip, new PaneStrip({
                doc: document,
                strip,
                table: paneTable,
                getFacts: LivePaneFacts,
                run: RunPaneAction,
            }));
        }
        strips.get(strip).render();
    };
}
