// Small modals for pane actions: AskName asks for one name; AskDeck picks one or more decks
// using the reusable studio/kit/searchableDropdown.js control.
import paneTable from './paneActions.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { FormatTooltipParts } from './kit/hoverTooltip.js';
import { CreateSearchableDropdown } from './kit/searchableDropdown.js';

const dialogConfig = paneTable.nameDialog;
const CLOSE_EVENT = 'close';
const CLICK_EVENT = 'click';
const POINTERDOWN_EVENT = 'pointerdown';
const FORM_METHOD = 'dialog';
const DeckTextKey = Object.freeze({
    selectAll: 'editorDock.cardSave.menu.saveToDeckSelectAll',
    remove: 'editorDock.cardSave.menu.saveToDeckRemove',
    overflowOne: 'editorDock.cardSave.menu.saveToDeckOverflowOne',
    overflowMany: 'editorDock.cardSave.menu.saveToDeckOverflowMany',
    confirmMany: 'editorDock.cardSave.menu.saveToDecksConfirm',
    cardOne: 'editorDock.cardSave.menu.deckCardOne',
    cardMany: 'editorDock.cardSave.menu.deckCardMany',
    itemOne: 'editorDock.cardSave.menu.deckItemOne',
    itemMany: 'editorDock.cardSave.menu.deckItemMany',
    activeBadge: 'editorDock.cardSave.menu.deckActiveBadge',
    activeDeck: 'editorDock.cardSave.menu.deckActive',
    builtIn: 'editorDock.cardSave.menu.deckBuiltIn',
    custom: 'editorDock.cardSave.menu.deckCustom',
    classLabel: 'editorDock.cardSave.menu.deckClass',
    created: 'editorDock.cardSave.menu.deckCreated',
    updated: 'editorDock.cardSave.menu.deckUpdated',
});

function renderElement(
    doc,
    tag,
    className,
    text = '',
)
{
    const node = doc.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
}

function renderButton(
    doc,
    value,
    text,
    className,
)
{
    const button = renderElement(
        doc,
        dialogConfig.buttonTag,
        className,
        text,
    );
    button.value = value;
    return button;
}

function renderForm(doc, texts, input)
{
    const form = doc.createElement(dialogConfig.formTag);
    form.method = FORM_METHOD;
    const label = renderElement(
        doc,
        dialogConfig.labelTag,
        dialogConfig.labelClass,
        texts.label,
    );
    label.append(input);
    const actions = renderElement(
        doc,
        dialogConfig.blockTag,
        dialogConfig.actionsClass,
    );
    actions.append(
        renderButton(
            doc,
            dialogConfig.cancelValue,
            texts.cancelText,
            dialogConfig.buttonClass,
        ),
        renderButton(
            doc,
            dialogConfig.confirmValue,
            texts.confirmText,
            dialogConfig.primaryClass,
        ),
    );
    form.append(
        renderElement(
            doc,
            dialogConfig.headingTag,
            '',
            texts.heading,
        ),
        renderElement(
            doc,
            dialogConfig.blockTag,
            dialogConfig.noteClass,
            texts.note,
        ),
        label,
        actions,
    );
    return form;
}

function formatCardCount(count)
{
    const total = Number(count) || 0;
    return total === 1
        ? StudioText(DeckTextKey.cardOne)
        : StudioText(DeckTextKey.cardMany, { count: total });
}

function formatItemCount(count)
{
    return count === 1
        ? StudioText(DeckTextKey.itemOne)
        : StudioText(DeckTextKey.itemMany, { count });
}

function formatDate(value)
{
    if (!value)
    {
        return '';
    }
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime())
        ? String(value)
        : parsed.toLocaleDateString();
}

const DeckDetailFormatters = Object.freeze({
    class: deck =>
    {
        if (!deck.assignedClassId)
        {
            return '';
        }
        const name = deck.assignedClassId.charAt(0).toUpperCase()
            + deck.assignedClassId.slice(1);
        return StudioText(DeckTextKey.classLabel, { name });
    },
    cardCount: deck => formatCardCount(deck.cardCount),
    itemCount: deck => (
        deck.itemCount > 0
            ? formatItemCount(deck.itemCount)
            : ''
    ),
    active: deck => (
        deck.isActive
            ? StudioText(DeckTextKey.activeDeck)
            : ''
    ),
    kind: deck => (
        deck.readOnly
            ? StudioText(DeckTextKey.builtIn)
            : StudioText(DeckTextKey.custom)
    ),
    createdAt: deck =>
    {
        const date = formatDate(deck.createdAt);
        return date
            ? StudioText(DeckTextKey.created, { date })
            : '';
    },
    updatedAt: deck =>
    {
        const date = formatDate(deck.updatedAt);
        return date
            ? StudioText(DeckTextKey.updated, { date })
            : '';
    },
    hint: deck => deck.hint || '',
    notes: deck => deck.notes || '',
});

function toDropdownItem(deck)
{
    const fields = paneTable.deckPicker.tooltip.fields;
    return {
        id: deck.id,
        label: deck.label,
        disabled: Boolean(deck.disabled),
        badge: deck.isActive
            ? StudioText(DeckTextKey.activeBadge)
            : '',
        meta: formatCardCount(deck.cardCount),
        detailTitle: deck.label,
        detailParts: FormatTooltipParts(deck, fields, DeckDetailFormatters),
    };
}

function deckDropdownTexts(texts)
{
    return {
        searchPlaceholder: texts.searchPlaceholder,
        emptyText: texts.emptyText,
        selectAll: StudioText(DeckTextKey.selectAll),
        formatRemove: name => StudioText(DeckTextKey.remove, { name }),
        formatOverflow: count => (
            count === 1
                ? StudioText(DeckTextKey.overflowOne)
                : StudioText(DeckTextKey.overflowMany, { count })
        ),
    };
}

/** Asks for a name in a modal; texts has heading, note, label, confirmText, cancelText. */
export function AskName(doc, texts, initial)
{
    return new Promise(resolve =>
    {
        const dialog = renderElement(
            doc,
            dialogConfig.dialogTag,
            dialogConfig.dialogClass,
        );
        const input = doc.createElement(dialogConfig.inputTag);
        input.value = initial;
        input.maxLength = dialogConfig.maxLength;
        dialog.append(renderForm(doc, texts, input));
        dialog.addEventListener(CLOSE_EVENT, () =>
        {
            const confirmed = dialog.returnValue === dialogConfig.confirmValue;
            const name = input.value.trim();
            dialog.remove();
            resolve(
                confirmed && name
                    ? name
                    : null,
            );
        });
        doc.body.append(dialog);
        dialog.showModal();
        input.focus();
        input.select();
    });
}

/** Asks for one or more decks in a modal; resolves { deckIds, openDeck }, or null. */
export function AskDeck(doc, texts, decks)
{
    return new Promise(resolve =>
    {
        const dialog = renderElement(
            doc,
            dialogConfig.dialogTag,
            dialogConfig.deckDialogClass,
        );
        const form = doc.createElement(dialogConfig.formTag);
        form.method = FORM_METHOD;

        const confirmButton = renderButton(
            doc,
            dialogConfig.confirmValue,
            texts.confirmText,
            dialogConfig.buttonClass,
        );
        const confirmOpenButton = renderButton(
            doc,
            dialogConfig.confirmOpenValue,
            texts.confirmOpenText,
            dialogConfig.primaryClass,
        );
        const updateButtons = ids =>
        {
            const count = ids.length;
            confirmButton.disabled = count === 0;
            confirmOpenButton.disabled = count === 0;
            confirmButton.textContent = count > 1
                ? StudioText(DeckTextKey.confirmMany, { count })
                : texts.confirmText;
        };
        const picker = CreateSearchableDropdown({
            doc,
            items: decks.map(toDropdownItem),
            texts: deckDropdownTexts(texts),
            config: paneTable.deckPicker,
            onSelectionChange: updateButtons,
        });
        updateButtons(picker.getValues());

        const row = renderElement(
            doc,
            dialogConfig.blockTag,
            dialogConfig.deckRowClass,
        );
        const label = renderElement(
            doc,
            dialogConfig.labelTag,
            dialogConfig.deckLabelClass,
            texts.label,
        );
        label.addEventListener(CLICK_EVENT, () => picker.input.focus());
        row.append(label, picker.node);

        const actions = renderElement(
            doc,
            dialogConfig.blockTag,
            dialogConfig.actionsClass,
        );
        actions.append(
            renderButton(
                doc,
                dialogConfig.cancelValue,
                texts.cancelText,
                dialogConfig.buttonClass,
            ),
            confirmButton,
            confirmOpenButton,
        );

        form.append(
            renderElement(
                doc,
                dialogConfig.headingTag,
                '',
                texts.heading,
            ),
            renderElement(
                doc,
                dialogConfig.blockTag,
                dialogConfig.noteClass,
                texts.note,
            ),
            row,
            picker.chips,
            actions,
        );
        dialog.append(form);
        dialog.addEventListener(
            POINTERDOWN_EVENT,
            event => picker.closeIfOutside(event.target),
        );
        dialog.addEventListener(CLOSE_EVENT, () =>
        {
            const confirmed = dialog.returnValue === dialogConfig.confirmValue
                || dialog.returnValue === dialogConfig.confirmOpenValue;
            const openDeck = dialog.returnValue === dialogConfig.confirmOpenValue;
            const chosen = picker.getValues();
            dialog.remove();
            resolve(
                confirmed && chosen.length
                    ? { deckIds: chosen, openDeck }
                    : null,
            );
        });
        doc.body.append(dialog);
        dialog.showModal();
        picker.input.focus();
    });
}
