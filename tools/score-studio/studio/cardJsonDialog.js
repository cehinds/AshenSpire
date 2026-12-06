// The card options menu beside the card, and the dialog that views or edits one card as JSON.
// Applying JSON goes through MutateSelectedCard, so it is one Undo step; a failed apply rolls back.
import dialogConfig from './cardJsonDialog.json' with { type: 'json' };
import { downloadJsonFile } from '../studioToolsModal.js';
import { isAddedCard } from '../cardSelection.js';
import { state, StudioUi } from './studioState.js';
import {
    Clone,
    EscapeHtml,
    registries,
} from './studioCore.js';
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
import { DomEvents } from './kit/dom.js';
import {
    Notify,
    TextGroup,
} from './kit/text.js';

const STUDIO_FLAG_PREFIX = dialogConfig.studioFlagPrefix;
const DECKS_VIEW = dialogConfig.views.decks;
const DESIGN_VIEW = dialogConfig.views.design;
const DECK_SELECT_SELECTOR = dialogConfig.deckSelectSelector;
const DUPLICATE_BUTTON_ID = dialogConfig.buttonIds.duplicate;
const DELETE_BUTTON_ID = dialogConfig.buttonIds.delete;
const RESET_BUTTON_ID = dialogConfig.buttonIds.reset;
const AUTO_TEXT_TOGGLE_ID = dialogConfig.autoTextToggleId;
const JSON_INDENT = dialogConfig.jsonIndent;
const JSON_FILE_EXTENSION = dialogConfig.jsonFileExtension;
const DialogSelector = Object.freeze(dialogConfig.dialog.selectors);
const DIALOG_ID = dialogConfig.dialog.id;
const DIALOG_CLASS = dialogConfig.dialog.className;
const DIALOG_TITLE_ID = dialogConfig.dialog.titleId;
const DIALOG_LINE_BREAK = dialogConfig.dialog.lineBreak;
const DialogPartId = Object.freeze(dialogConfig.dialog.partIds);
const DialogPartClass = Object.freeze(dialogConfig.dialog.partClasses);
const DIALOG_TAG = dialogConfig.dialog.tag;
const LABELLED_BY_ATTRIBUTE = dialogConfig.dialog.labelledByAttribute;
const CLICK_EVENT = DomEvents.click;
const DialogAttribute = Object.freeze(dialogConfig.dialog.attributes);
const BUTTON_CLASS = dialogConfig.dialog.buttonClass;
const PRIMARY_BUTTON_CLASS = dialogConfig.dialog.primaryButtonClass;
const OBJECT_TYPE = dialogConfig.types.object;
const STRING_TYPE = dialogConfig.types.string;
const menuText = TextGroup(dialogConfig.textGroups.menu);
const jsonText = TextGroup(dialogConfig.textGroups.json);
const deckFieldsText = TextGroup(dialogConfig.textGroups.deckFields);
const paneText = TextGroup(dialogConfig.textGroups.pane);
const modalText = TextGroup(dialogConfig.textGroups.modal);

function actionButtonHtml(
    className,
    attribute,
    textEntry,
)
{
    const label = EscapeHtml(textEntry());
    return `<button type="button" class="${className}" ${attribute}>${label}</button>`;
}

function dialogHtml()
{
    const actions = [
        actionButtonHtml(
            BUTTON_CLASS,
            DialogAttribute.copy,
            jsonText.copy,
        ),
        actionButtonHtml(
            BUTTON_CLASS,
            DialogAttribute.close,
            modalText.close,
        ),
        actionButtonHtml(
            PRIMARY_BUTTON_CLASS,
            DialogAttribute.apply,
            jsonText.apply,
        ),
    ].join('');
    const note = EscapeHtml(jsonText.note());
    const textLabel = EscapeHtml(jsonText.textLabel());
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
        label: menuText.delete(),
        enabled: added,
        hint: added
            ? ''
            : menuText.deleteHint(),
        run: () => clickButton(DELETE_BUTTON_ID),
    };
}

function resetHint(def, inGame)
{
    if (!inGame)
    {
        return menuText.resetNotInGame();
    }
    return def._edited
        ? ''
        : menuText.resetNoEdits();
}

function resetAction(def, inGame)
{
    return {
        label: menuText.reset(),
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
    navigator.clipboard?.writeText(text).then(() => Notify(jsonText.copied));
}

function exportAction(def)
{
    return {
        label: menuText.exportJson(),
        hint: menuText.exportJsonHint(),
        run: () => ExportCardJson(def),
    };
}

function openDecksFor(def)
{
    StudioUi.cardSelectionUi?.select([def.id], { replace: true });
    SetCustomizationView(DECKS_VIEW);
    StudioUi.deckListPanelUi?.element.querySelector(DECK_SELECT_SELECTOR)?.focus();
}

function menuAction(textEntry, run)
{
    return {
        label: textEntry(),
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
        menuAction(menuText.duplicate, () => clickButton(DUPLICATE_BUTTON_ID)),
        {
            label: menuText.saveTemplate(),
            hint: menuText.saveTemplateHint(),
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
        menuAction(deckFieldsText.addPrompt, openDecks),
        menuAction(menuText.removeFromDeck, openDecks),
        menuAction(
            menuText.rebalance,
            () => StudioUi.studioToolsUi.openBalanceSelection([def.id]),
        ),
    ];
}

function viewActions(def)
{
    return [
        menuAction(menuText.editArt, () => SetCustomizationView(DESIGN_VIEW)),
        menuAction(menuText.viewJson, () => OpenCardJson(def.id)),
        menuAction(menuText.resetSectionOrder, ResetSectionOrder),
        exportAction(def),
        {
            label: paneText.undock(),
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
    navigator.clipboard?.writeText(text).then(() => Notify(jsonText.copied));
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
    return effect && typeof effect === OBJECT_TYPE && !Array.isArray(effect)
        && typeof effect.op === STRING_TYPE;
}

function effectsProblem(effects)
{
    if (!Array.isArray(effects))
    {
        return jsonText.effectsList();
    }
    const bad = effects.findIndex(effect => !isEffectObject(effect));
    return bad >= 0
        ? jsonText.effectShape({ number: bad + 1 })
        : '';
}

function isTextList(list)
{
    return Array.isArray(list) && !list.some(item => typeof item !== STRING_TYPE);
}

function isJsonObject(value)
{
    return value && typeof value === OBJECT_TYPE && !Array.isArray(value);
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
        return jsonText.notCard({ message: error.message });
    }
    return '';
}

// The JSON's problem, or '' when it can apply.
function nextCardProblem(next, id)
{
    if (!isJsonObject(next))
    {
        return jsonText.notObject();
    }
    if (next.id !== id)
    {
        return jsonText.keepId({ id });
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
        return { problem: jsonText.notJson({ message: parseError.message }) };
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
        return jsonText.notApplied({ message: applyError.message });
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
    dialogPart(DialogSelector.title).textContent = jsonText.title({
        name: def.name || id,
    });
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
        return jsonText.tagsList();
    }
    if (card.name !== undefined && typeof card.name !== STRING_TYPE)
    {
        return jsonText.nameText();
    }
    if (card.textTemplate !== undefined && typeof card.textTemplate !== STRING_TYPE)
    {
        return jsonText.textTemplateText();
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
    Notify(jsonText.applied, { name: result.name });
}
