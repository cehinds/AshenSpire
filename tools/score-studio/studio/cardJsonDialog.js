// The card options menu beside the card, and the dialog that views or edits one card as JSON.
// Applying JSON goes through MutateSelectedCard, so it is one Undo step; a failed apply rolls back.
import { downloadJsonFile } from '../studioToolsModal.js';
import { isAddedCard } from '../cardSelection.js';
import { state, StudioUi } from './studioState.js';
import { Clone, registries } from './studioCore.js';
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

const STUDIO_FLAG_PREFIX = '_';
const DECKS_VIEW = 'decks';
const DESIGN_VIEW = 'design';
const DECK_SELECT_SELECTOR = '[data-deck-select]';
const DUPLICATE_BUTTON_ID = 'btn-duplicate-card';
const DELETE_BUTTON_ID = 'btn-delete-card';
const RESET_BUTTON_ID = 'btn-reset-card';
const AUTO_TEXT_TOGGLE_ID = 'toggle-auto-text';
const JSON_INDENT = 2;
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
const DIALOG_NOTE = 'Edits apply to this card only and can be undone. '
    + 'The card ID cannot change here.';
const DIALOG_LINE_BREAK = '\n      ';
const DIALOG_ACTIONS_HTML = [
    '<button type="button" class="s-btn" data-json-copy>Copy</button>',
    '<button type="button" class="s-btn" data-json-close>Close</button>',
    '<button type="button" class="s-btn s-btn-primary" data-json-apply>Apply</button>',
].join('');
const DIALOG_HTML = [
    '<h2 id="card-json-title"></h2>',
    `<p class="studio-muted">${DIALOG_NOTE}</p>`,
    '<textarea id="card-json-text" spellcheck="false" aria-label="Card JSON"></textarea>',
    '<p id="card-json-error" class="card-json-error" role="alert"></p>',
    `<div class="card-json-actions">${DIALOG_ACTIONS_HTML}</div>`,
].join(DIALOG_LINE_BREAK);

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
        label: 'Delete',
        enabled: added,
        hint: added
            ? ''
            : 'Only cards you added can be deleted',
        run: () => clickButton(DELETE_BUTTON_ID),
    };
}

function resetHint(def, inGame)
{
    if (!inGame)
    {
        return 'Not a game card';
    }
    return def._edited
        ? ''
        : 'No edits to reset';
}

function resetAction(def, inGame)
{
    return {
        label: 'Reset to default',
        enabled: inGame && !!def._edited && !def._custom,
        hint: resetHint(def, inGame),
        run: () => clickButton(RESET_BUTTON_ID),
    };
}

function exportAction(def)
{
    return {
        label: 'Export card JSON',
        hint: 'Download this card as an importable JSON file',
        run: () =>
            downloadJsonFile(`${def.id}.json`, {
                name: def.name,
                cards: [shownFields(def)],
            }),
    };
}

function openDecksFor(def)
{
    StudioUi.cardSelectionUi?.select([def.id], { replace: true });
    SetCustomizationView(DECKS_VIEW);
    StudioUi.deckListPanelUi?.element.querySelector(DECK_SELECT_SELECTOR)?.focus();
}

// The card options menu beside the card. Each item runs the handler the rest of the Studio uses.
export function CardMenuActions()
{
    const def = SelectedCardDef();
    if (!def)
    {
        return [];
    }
    const added = isAddedCard(def);
    const inGame = registries.cards.has(def.id);
    const openDecks = () => openDecksFor(def);
    return [
        {
            label: 'Duplicate',
            run: () => clickButton(DUPLICATE_BUTTON_ID),
        },
        {
            label: 'Save as template…',
            hint: "Keep this card's mechanics to start new cards from",
            run: () => StudioUi.cardTemplatesUi?.openSaveAsTemplate(def.id),
        },
        deleteAction(added),
        resetAction(def, inGame),
        { separator: true },
        {
            label: 'Add to deck…',
            run: openDecks,
        },
        {
            label: 'Remove from deck…',
            run: openDecks,
        },
        {
            label: 'Rebalance…',
            run: () => StudioUi.studioToolsUi.openBalanceSelection([def.id]),
        },
        { separator: true },
        {
            label: 'Edit card art',
            run: () => SetCustomizationView(DESIGN_VIEW),
        },
        {
            label: 'View or edit JSON…',
            run: () => OpenCardJson(def.id),
        },
        exportAction(def),
        {
            label: 'Undock',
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
    navigator.clipboard?.writeText(text).then(() => Toast('Card JSON copied'));
}

function createCardJsonDialog()
{
    const dialog = document.createElement('dialog');
    StudioUi.cardJsonDialog = dialog;
    dialog.id = DIALOG_ID;
    dialog.className = DIALOG_CLASS;
    dialog.setAttribute('aria-labelledby', DIALOG_TITLE_ID);
    dialog.innerHTML = DIALOG_HTML;
    document.body.append(dialog);
    dialogPart(DialogSelector.close).addEventListener(
        'click',
        () => StudioUi.cardJsonDialog.close(),
    );
    dialogPart(DialogSelector.copy).addEventListener('click', copyCardJson);
    dialogPart(DialogSelector.apply).addEventListener('click', ApplyCardJson);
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
    dialogPart(DialogSelector.title).textContent = `${def.name || id} JSON`;
    dialogPart(DialogSelector.text).value = JSON.stringify(shownFields(def), null, JSON_INDENT);
    dialogPart(DialogSelector.error).textContent = '';
    StudioUi.cardJsonDialog.showModal();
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
        return '"effects" must be a list.';
    }
    const bad = effects.findIndex(effect => !isEffectObject(effect));
    return bad >= 0
        ? `Effect ${bad + 1} must be an object with an "op" name.`
        : '';
}

function isTextList(list)
{
    return Array.isArray(list) && !list.some(item => typeof item !== 'string');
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
        return '"tags" must be a list of text.';
    }
    if (card.name !== undefined && typeof card.name !== 'string')
    {
        return '"name" must be text.';
    }
    if (card.textTemplate !== undefined && typeof card.textTemplate !== 'string')
    {
        return '"textTemplate" must be text.';
    }
    return '';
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
        return `Not a valid card: ${error.message}`;
    }
    return '';
}

// The JSON dialog's checks for a template's card: shape first, then a scoring dry run on a copy.
export function TemplateCardProblem(card)
{
    const visible = shownFields(card || {});
    return CardJsonProblem(visible) || scoringProblem(visible);
}

// The JSON's problem, or '' when it can apply.
function nextCardProblem(next, id)
{
    if (!isJsonObject(next))
    {
        return 'The card must be one JSON object.';
    }
    if (next.id !== id)
    {
        return `Keep the card ID "${id}".`;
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
function replaceSelectedCard(next, nameChanged, textChanged)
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
        Object.assign(card, next, internal);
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
function rollBackCardJson({ snapshot, history, autoTextBefore })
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

function readDialogCard(error)
{
    try
    {
        return { next: JSON.parse(dialogPart(DialogSelector.text).value) };
    }
    catch (parseError)
    {
        error.textContent = `Not valid JSON: ${parseError.message}`;
        return null;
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

function applyValidCardJson(id, next, error)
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
        replaceSelectedCard(next, nameChanged, textChanged);
    }
    catch (applyError)
    {
        rollBackCardJson(rollback);
        error.textContent = `Not applied: ${applyError.message}`;
        return;
    }
    StudioUi.cardJsonDialog.close();
    Toast(`Applied JSON to "${next.name || id}"`);
}

export function ApplyCardJson()
{
    const id = StudioUi.cardJsonDialog.dataset.cardId;
    const error = dialogPart(DialogSelector.error);
    const parsed = readDialogCard(error);
    if (!parsed)
    {
        return;
    }
    const problem = nextCardProblem(parsed.next, id);
    if (problem)
    {
        error.textContent = problem;
        return;
    }
    applyValidCardJson(id, parsed.next, error);
}
