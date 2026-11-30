// Runs the pane strip's actions by calling what the rest of the Studio already uses: the card
// command buttons, the Save button, the deck workspace's mutateDeck and the templates dialogs.
import commandTable from './cardCommands.json' with { type: 'json' };
import paneTable from './paneActions.json' with { type: 'json' };
import { state, StudioUi } from './studioState.js';
import { registries } from './studioCore.js';
import { SelectedCardDef, MutateSelectedCard } from './cardEdit.js';
import { CardCanSave } from './cardSaveButton.js';
import { OpenCardJson } from './cardJsonDialog.js';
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

const ButtonId = commandTable.buttonIds;
const Text = Object.freeze({
    added: 'editorDock.contextFields.added',
    removed: 'editorDock.contextFields.removed',
    deleteConfirm: 'editorDock.paneActions.confirmDelete',
    applyConfirm: 'editorDock.paneActions.confirmApply',
    applied: 'editorDock.paneActions.applied',
});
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
    MutateSelectedCard(
        def => ApplyTemplateFields(def, template),
        { autoName: false },
    );
    Toast(StudioText(Text.applied, tokens));
}

function changeDeck(card, deckId, change, textKey)
{
    const deck = resolveStudioDeck(state, deckId);
    const target = StudioUi.deckWorkspaceUi.mutateDeck(
        deckId,
        (decks, targetId) => change(decks, targetId, [card.id]),
    );
    const shown = resolveStudioDeck(state, target) || deck;
    Toast(StudioText(textKey, {
        card: card.name,
        deck: shown.name,
    }));
}

const Actions = Object.freeze({
    save: () => StudioUi.cardSaveButtonUi?.run(),
    duplicate: () => clickCommand(ButtonId.duplicate),
    reset: () => clickCommand(ButtonId.reset),
    delete: card => deleteCard(card),
    viewJson: card => OpenCardJson(card.id),
    saveTemplate: card => StudioUi.cardTemplatesUi?.openSaveAsTemplate(card.id),
    newFromTemplate: () => StudioUi.cardTemplatesUi?.openPicker(),
    applyTemplate: (card, args) => applyTemplate(card, args.id),
    addToDeck: (card, args) => changeDeck(card, args.id, addSelectedCardsToDeck, Text.added),
    removeFromDeck: (card, args) =>
        changeDeck(card, args.id, removeSelectedCardsFromDeck, Text.removed),
});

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
