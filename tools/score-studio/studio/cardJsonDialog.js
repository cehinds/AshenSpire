// The card options menu beside the card, and the dialog that views or edits one card as JSON.
// Applying JSON goes through MutateSelectedCard, so it is one Undo step; a failed apply rolls back.
import { downloadJsonFile } from '../studioToolsModal.js';
import { isAddedCard } from '../cardSelection.js';
import { state, StudioUi } from './studioState.js';
import {
    Clone,
    EscapeHtml,
    registries,
} from './studioCore.js';
import { Toast } from './toast.js';
import {
    RestoreSnapshot,
    SnapshotState,
    UpdateUndoButtons,
} from './history.js';
import { NormalizeStudioCard, ScoreCardEntry } from './cardModel.js';
import { SelectStudioCard } from './cardGallery.js';
import {
    AUTO_TEXT_KEY,
    MutateSelectedCard,
    SelectedCardDef,
} from './cardEdit.js';
import { SetCustomizationView } from './views.js';
import { WriteStoredJson } from './studioEnv.js';
import { ResetSectionOrder } from './sectionOrder.js';
import { StudioText } from '../studioText.js';

const STUDIO_FLAG_PREFIX = '_';
const DECKS_VIEW = 'decks';
const DESIGN_VIEW = 'design';
const DECK_SELECT_SELECTOR = '#deck-edit-name';
const DUPLICATE_BUTTON_ID = 'btn-duplicate-card';
const DELETE_BUTTON_ID = 'btn-delete-card';
const RESET_BUTTON_ID = 'btn-reset-card';
const AUTO_TEXT_TOGGLE_ID = 'toggle-auto-text';
const JSON_INDENT = 2;
const JSON_FILE_EXTENSION = '.json';
const DialogSelector = Object.freeze({
    title: '#card-json-title',
    text: '#card-json-text',
    error: '#card-json-error',
    copy: '[data-json-copy]',
    close: '[data-json-close]',
    apply: '[data-json-apply]',
});
const DIALOG_ID = 'card-json-dialog';
const DIALOG_CLASS = 'card-json-dialog';
const DIALOG_TITLE_ID = 'card-json-title';
const DIALOG_LINE_BREAK = '\n      ';
const DialogPartId = Object.freeze({
    text: 'card-json-text',
    error: 'card-json-error',
});
const DialogPartClass = Object.freeze({
    note: 'studio-muted',
    error: 'card-json-error',
    actions: 'card-json-actions',
});
const DIALOG_TAG = 'dialog';
const LABELLED_BY_ATTRIBUTE = 'aria-labelledby';
const CLICK_EVENT = 'click';
const DialogAttribute = Object.freeze({
    copy: 'data-json-copy',
    close: 'data-json-close',
    apply: 'data-json-apply',
});
const BUTTON_CLASS = 's-btn';
const PRIMARY_BUTTON_CLASS = 's-btn s-btn-primary';
const MenuText = Object.freeze({
    duplicate: 'editorDock.cardMenu.duplicate',
    saveTemplate: 'editorDock.cardMenu.saveTemplate',
    saveTemplateHint: 'editorDock.cardMenu.saveTemplateHint',
    delete: 'editorDock.cardMenu.delete',
    deleteHint: 'editorDock.cardMenu.deleteHint',
    reset: 'editorDock.cardMenu.reset',
    resetNotInGame: 'editorDock.cardMenu.resetNotInGame',
    resetNoEdits: 'editorDock.cardMenu.resetNoEdits',
    addToDeck: 'editorDock.deckFields.addPrompt',
    removeFromDeck: 'editorDock.cardMenu.removeFromDeck',
    rebalance: 'editorDock.cardMenu.rebalance',
    editArt: 'editorDock.cardMenu.editArt',
    viewJson: 'editorDock.cardMenu.viewJson',
    resetSectionOrder: 'editorDock.cardMenu.resetSectionOrder',
    exportJson: 'editorDock.cardMenu.exportJson',
    exportJsonHint: 'editorDock.cardMenu.exportJsonHint',
    undock: 'editorDock.pane.undock',
});
const JsonText = Object.freeze({
    title: 'editorDock.cardJson.title',
    note: 'editorDock.cardJson.note',
    textLabel: 'editorDock.cardJson.textLabel',
    copy: 'editorDock.cardJson.copy',
    close: 'editorDock.modal.close',
    apply: 'editorDock.cardJson.apply',
    copied: 'editorDock.cardJson.copied',
    applied: 'editorDock.cardJson.applied',
    notJson: 'editorDock.cardJson.notJson',
    notApplied: 'editorDock.cardJson.notApplied',
    notCard: 'editorDock.cardJson.notCard',
    notObject: 'editorDock.cardJson.notObject',
    keepId: 'editorDock.cardJson.keepId',
    effectsList: 'editorDock.cardJson.effectsList',
    effectShape: 'editorDock.cardJson.effectShape',
    tagsList: 'editorDock.cardJson.tagsList',
    nameText: 'editorDock.cardJson.nameText',
    textTemplateText: 'editorDock.cardJson.textTemplateText',
});

function actionButtonHtml(
    className,
    attribute,
    textKey,
)
{
    const label = EscapeHtml(StudioText(textKey));
    return `<button type="button" class="${className}" ${attribute}>${label}</button>`;
}

function dialogHtml()
{
    const actions = [
        actionButtonHtml(
            BUTTON_CLASS,
            DialogAttribute.copy,
            JsonText.copy,
        ),
        actionButtonHtml(
            BUTTON_CLASS,
            DialogAttribute.close,
            JsonText.close,
        ),
        actionButtonHtml(
            PRIMARY_BUTTON_CLASS,
            DialogAttribute.apply,
            JsonText.apply,
        ),
    ].join('');
    const note = EscapeHtml(StudioText(JsonText.note));
    const textLabel = EscapeHtml(StudioText(JsonText.textLabel));
    const textArea = `<textarea id="${DialogPartId.text}" spellcheck="false" `
        + `aria-label="${textLabel}"></textarea>`;
    return [
        `<h2 id="${DIALOG_TITLE_ID}"></h2>`,
        `<p class="${DialogPartClass.note}">${note}</p>`,
        textArea,
        `<p id="${DialogPartId.error}" class="${DialogPartClass.error}" role="alert"></p>`,
        `<div class="${DialogPartClass.actions}">${actions}</div>`,
    ].join(DIALOG_LINE_BREAK);
}

function isShownField([key])
{
    return !key.startsWith(STUDIO_FLAG_PREFIX);
}

function shownFields(def)
{
    return Object.fromEntries(Object.entries(def).filter(isShownField));
}

function clickButton(id)
{
    document.getElementById(id).click();
}

function deleteAction(added)
{
    return {
        label: StudioText(MenuText.delete),
        enabled: added,
        hint: added
            ? ''
            : StudioText(MenuText.deleteHint),
        run: () => clickButton(DELETE_BUTTON_ID),
    };
}

function resetHint(def, inGame)
{
    if (!inGame)
    {
        return StudioText(MenuText.resetNotInGame);
    }
    return def._edited
        ? ''
        : StudioText(MenuText.resetNoEdits);
}

function resetAction(def, inGame)
{
    return {
        label: StudioText(MenuText.reset),
        enabled: inGame && !!def._edited && !def._custom,
        hint: resetHint(def, inGame),
        run: () => clickButton(RESET_BUTTON_ID),
    };
}

/** Downloads one card as an importable JSON file. */
export function ExportCardJson(def)
{
    downloadJsonFile(`${def.id}${JSON_FILE_EXTENSION}`, {
        name: def.name,
        cards: [shownFields(def)],
    });
}

/** The JSON text of one card, as the JSON dialog shows it. */
export function CardJsonText(def)
{
    return JSON.stringify(
        shownFields(def),
        null,
        JSON_INDENT,
    );
}

/** Copies one card's JSON text to the clipboard. */
export function CopyCardJson(def)
{
    const text = CardJsonText(def);
    navigator.clipboard?.writeText(text).then(() => Toast(StudioText(JsonText.copied)));
}

function exportAction(def)
{
    return {
        label: StudioText(MenuText.exportJson),
        hint: StudioText(MenuText.exportJsonHint),
        run: () => ExportCardJson(def),
    };
}

function openDecksFor(def)
{
    StudioUi.cardSelectionUi?.select([def.id], { replace: true });
    SetCustomizationView(DECKS_VIEW);
    StudioUi.deckListPanelUi?.element.querySelector(DECK_SELECT_SELECTOR)?.focus();
}

function menuAction(textKey, run)
{
    return {
        label: StudioText(textKey),
        run,
    };
}

function menuSeparator()
{
    return {
        separator: true,
    };
}

function cardActions(def)
{
    const added = isAddedCard(def);
    const inGame = registries.cards.has(def.id);
    return [
        menuAction(MenuText.duplicate, () => clickButton(DUPLICATE_BUTTON_ID)),
        {
            label: StudioText(MenuText.saveTemplate),
            hint: StudioText(MenuText.saveTemplateHint),
            run: () => StudioUi.cardTemplatesUi?.openSaveAsTemplate(def.id),
        },
        deleteAction(added),
        resetAction(def, inGame),
    ];
}

function deckActions(def)
{
    const openDecks = () => openDecksFor(def);
    return [
        menuAction(MenuText.addToDeck, openDecks),
        menuAction(MenuText.removeFromDeck, openDecks),
        menuAction(
            MenuText.rebalance,
            () => StudioUi.studioToolsUi.openBalanceSelection([def.id]),
        ),
    ];
}

function viewActions(def)
{
    return [
        menuAction(MenuText.editArt, () => SetCustomizationView(DESIGN_VIEW)),
        menuAction(MenuText.viewJson, () => OpenCardJson(def.id)),
        menuAction(MenuText.resetSectionOrder, ResetSectionOrder),
        exportAction(def),
        {
            label: StudioText(MenuText.undock),
            enabled: StudioUi.cardEditorDockUi?.isDocked?.() !== false,
            run: () => StudioUi.cardEditorDockUi?.open?.(),
        },
    ];
}

function dialogPart(selector)
{
    return StudioUi.cardJsonDialog.querySelector(selector);
}

function copyCardJson()
{
    const text = dialogPart(DialogSelector.text).value;
    navigator.clipboard?.writeText(text).then(() => Toast(StudioText(JsonText.copied)));
}

function createCardJsonDialog()
{
    const dialog = document.createElement(DIALOG_TAG);
    StudioUi.cardJsonDialog = dialog;
    dialog.id = DIALOG_ID;
    dialog.className = DIALOG_CLASS;
    dialog.setAttribute(LABELLED_BY_ATTRIBUTE, DIALOG_TITLE_ID);
    dialog.innerHTML = dialogHtml();
    document.body.append(dialog);
    dialogPart(DialogSelector.close).addEventListener(
        CLICK_EVENT,
        () => StudioUi.cardJsonDialog.close(),
    );
    dialogPart(DialogSelector.copy).addEventListener(CLICK_EVENT, copyCardJson);
    dialogPart(DialogSelector.apply).addEventListener(CLICK_EVENT, ApplyCardJson);
}

function isEffectObject(effect)
{
    return effect && typeof effect === 'object' && !Array.isArray(effect)
        && typeof effect.op === 'string';
}

function effectsProblem(effects)
{
    if (!Array.isArray(effects))
    {
        return StudioText(JsonText.effectsList);
    }
    const bad = effects.findIndex(effect => !isEffectObject(effect));
    return bad >= 0
        ? StudioText(JsonText.effectShape, { number: bad + 1 })
        : '';
}

function isTextList(list)
{
    return Array.isArray(list) && !list.some(item => typeof item !== 'string');
}

function isJsonObject(value)
{
    return value && typeof value === 'object' && !Array.isArray(value);
}

// A scoring dry run on a copy, so the live card is only touched by JSON that scores.
function scoringProblem(card)
{
    try
    {
        ScoreCardEntry(NormalizeStudioCard(Clone(card)));
    }
    catch (error)
    {
        return StudioText(JsonText.notCard, { message: error.message });
    }
    return '';
}

// The JSON's problem, or '' when it can apply.
function nextCardProblem(next, id)
{
    if (!isJsonObject(next))
    {
        return StudioText(JsonText.notObject);
    }
    if (next.id !== id)
    {
        return StudioText(JsonText.keepId, { id });
    }
    return CardJsonProblem(next) || scoringProblem(next);
}

function autoTextToggle()
{
    return document.getElementById(AUTO_TEXT_TOGGLE_ID);
}

function setAutoText(on)
{
    autoTextToggle().checked = on;
    WriteStoredJson(AUTO_TEXT_KEY, on);
}

// An explicit name or text in the JSON wins, exactly like typing in the Name or Text field:
// it switches that generation off instead of being overwritten by it.
function replaceSelectedCard(
    next,
    nameChanged,
    textChanged,
)
{
    MutateSelectedCard(card =>
    {
        const internal = Object.fromEntries(
            Object.entries(card).filter(([key]) => !isShownField([key])),
        );
        for (const key of Object.keys(card))
        {
            delete card[key];
        }
        Object.assign(
            card,
            next,
            internal,
        );
        if (nameChanged)
        {
            card._autoName = false;
        }
        if (textChanged)
        {
            card._autoText = false;
        }
    }, {
        autoName: !nameChanged,
        autoText: !textChanged,
    });
}

// Roll back everything the edit touched: all cards, the history entry, Auto-text and the views.
function rollBackCardJson({
    snapshot,
    history,
    autoTextBefore,
})
{
    try
    {
        RestoreSnapshot(snapshot);
    }
    catch
    {
        // Snapshot data is restored before the views; retain the original apply error.
    }
    finally
    {
        state.undoStack = history.undo;
        state.redoStack = history.redo;
        const toggle = autoTextToggle();
        if (toggle && autoTextBefore !== undefined && toggle.checked !== autoTextBefore)
        {
            setAutoText(autoTextBefore);
        }
        UpdateUndoButtons();
    }
}

function parseCardJson(text)
{
    try
    {
        return { next: JSON.parse(text) };
    }
    catch (parseError)
    {
        return { problem: StudioText(JsonText.notJson, { message: parseError.message }) };
    }
}

// Snapshot everything first: a failed apply must also undo other cards' auto-names and Auto-text.
function captureRollback()
{
    return {
        snapshot: SnapshotState(),
        history: {
            undo: [...state.undoStack],
            redo: [...state.redoStack],
        },
        autoTextBefore: autoTextToggle()?.checked,
    };
}

// Returns '' when the JSON applied, else why it did not (the edit is then rolled back).
function applyValidCardJson(
    id,
    next,
)
{
    if (state.selectedCardId !== id)
    {
        SelectStudioCard(id);
    }
    const before = Clone(state.cards[state.cards.findIndex(card => card.id === id)]);
    const nameChanged = (next.name ?? '') !== (before.name ?? '');
    const textChanged = (next.textTemplate ?? '') !== (before.textTemplate ?? '');
    const rollback = captureRollback();
    if (textChanged && autoTextToggle()?.checked)
    {
        setAutoText(false);
    }
    try
    {
        replaceSelectedCard(
            next,
            nameChanged,
            textChanged,
        );
    }
    catch (applyError)
    {
        rollBackCardJson(rollback);
        return StudioText(JsonText.notApplied, { message: applyError.message });
    }
    return '';
}

// The card options menu beside the card. Each item runs the handler the rest of the Studio uses.
export function CardMenuActions()
{
    const def = SelectedCardDef();
    if (!def)
    {
        return [];
    }
    return [
        ...cardActions(def),
        menuSeparator(),
        ...deckActions(def),
        menuSeparator(),
        ...viewActions(def),
    ];
}

// View or edit one card as JSON.
export function OpenCardJson(id)
{
    const def = state.cards.find(card => card.id === id);
    if (!def)
    {
        return;
    }
    if (!StudioUi.cardJsonDialog)
    {
        createCardJsonDialog();
    }
    StudioUi.cardJsonDialog.dataset.cardId = id;
    dialogPart(DialogSelector.title).textContent = StudioText(
        JsonText.title,
        {
            name: def.name || id,
        },
    );
    dialogPart(DialogSelector.text).value = CardJsonText(def);
    dialogPart(DialogSelector.error).textContent = '';
    StudioUi.cardJsonDialog.showModal();
}

// Shape checks the Studio's renderers rely on, reported before anything changes.
export function CardJsonProblem(card)
{
    const effectsError = card.effects !== undefined
        ? effectsProblem(card.effects)
        : '';
    if (effectsError)
    {
        return effectsError;
    }
    if (card.tags !== undefined && !isTextList(card.tags))
    {
        return StudioText(JsonText.tagsList);
    }
    if (card.name !== undefined && typeof card.name !== 'string')
    {
        return StudioText(JsonText.nameText);
    }
    if (card.textTemplate !== undefined && typeof card.textTemplate !== 'string')
    {
        return StudioText(JsonText.textTemplateText);
    }
    return '';
}

// The JSON dialog's checks for a template's card: shape first, then a scoring dry run on a copy.
export function TemplateCardProblem(card)
{
    const visible = shownFields(card || {});
    return CardJsonProblem(visible) || scoringProblem(visible);
}

/** Applies JSON text to the card `id`; problem is '' when it applied, else the reason. */
export function ApplyCardJsonText(id, text)
{
    const parsed = parseCardJson(text);
    if (parsed.problem)
    {
        return { problem: parsed.problem };
    }
    const problem = nextCardProblem(parsed.next, id);
    if (problem)
    {
        return { problem };
    }
    return {
        problem: applyValidCardJson(id, parsed.next),
        name: parsed.next.name || id,
    };
}

export function ApplyCardJson()
{
    const id = StudioUi.cardJsonDialog.dataset.cardId;
    const error = dialogPart(DialogSelector.error);
    const result = ApplyCardJsonText(id, dialogPart(DialogSelector.text).value);
    error.textContent = result.problem;
    if (result.problem)
    {
        return;
    }
    StudioUi.cardJsonDialog.close();
    Toast(StudioText(JsonText.applied, { name: result.name }));
}
