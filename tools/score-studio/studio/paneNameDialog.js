// Small modals for pane actions: AskName asks for one name; AskDeck picks one or more decks
// using the reusable studio/kit/searchableDropdown.js control.
import paneTable from './paneActions.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { DomEvent } from './kit/dom.js';
import { FormatTooltipParts } from './kit/hoverTooltip.js';
import { CreateSearchableDropdown } from './kit/searchableDropdown.js';

const dialogConfig = paneTable.nameDialog;
const DeckTextKey = paneTable.deckDialogText.picker;
const SINGLE_DECK = 1;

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

function renderCancelButton(doc, texts)
{
    return renderButton(
        doc,
        dialogConfig.cancelValue,
        texts.cancelText,
        dialogConfig.buttonClass,
    );
}

function renderActions(doc, buttons)
{
    const actions = renderElement(
        doc,
        dialogConfig.blockTag,
        dialogConfig.actionsClass,
    );
    actions.append(...buttons);
    return actions;
}

function renderHeading(doc, texts)
{
    return renderElement(
        doc,
        dialogConfig.headingTag,
        '',
        texts.heading,
    );
}

function renderNote(doc, texts)
{
    return renderElement(
        doc,
        dialogConfig.blockTag,
        dialogConfig.noteClass,
        texts.note,
    );
}

function renderForm(doc, texts, input)
{
    const form = doc.createElement(dialogConfig.formTag);
    form.method = dialogConfig.formMethod;
    const label = renderElement(
        doc,
        dialogConfig.labelTag,
        dialogConfig.labelClass,
        texts.label,
    );
    label.append(input);
    const confirmButton = renderButton(
        doc,
        dialogConfig.confirmValue,
        texts.confirmText,
        dialogConfig.primaryClass,
    );
    form.append(
        renderHeading(doc, texts),
        renderNote(doc, texts),
        label,
        renderActions(doc, [renderCancelButton(doc, texts), confirmButton]),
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

function formatDated(textKey, value)
{
    const date = formatDate(value);
    return date
        ? StudioText(textKey, { date })
        : '';
}

function formatClass(deck)
{
    if (!deck.assignedClassId)
    {
        return '';
    }
    const initial = deck.assignedClassId.charAt(0).toUpperCase();
    const name = initial + deck.assignedClassId.slice(1);
    return StudioText(DeckTextKey.classLabel, { name });
}

const DeckDetailFormatters = Object.freeze({
    class: formatClass,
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
    createdAt: deck => formatDated(DeckTextKey.created, deck.createdAt),
    updatedAt: deck => formatDated(DeckTextKey.updated, deck.updatedAt),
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

// Both confirm buttons stay disabled until a deck is chosen; the first names the deck count.
function renderDeckConfirms(doc, texts)
{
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
    const update = ids =>
    {
        const count = ids.length;
        confirmButton.disabled = count === 0;
        confirmOpenButton.disabled = count === 0;
        confirmButton.textContent = count > SINGLE_DECK
            ? StudioText(DeckTextKey.confirmMany, { count })
            : texts.confirmText;
    };
    return {
        confirmButton,
        confirmOpenButton,
        update,
    };
}

function renderDeckRow(doc, texts, picker)
{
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
    label.addEventListener(DomEvent.Click, () => picker.input.focus());
    row.append(label, picker.node);
    return row;
}

function renderDeckForm(
    doc,
    texts,
    picker,
    confirms,
)
{
    const form = doc.createElement(dialogConfig.formTag);
    form.method = dialogConfig.formMethod;
    const buttons = [
        renderCancelButton(doc, texts),
        confirms.confirmButton,
        confirms.confirmOpenButton,
    ];
    form.append(
        renderHeading(doc, texts),
        renderNote(doc, texts),
        renderDeckRow(doc, texts, picker),
        picker.chips,
        renderActions(doc, buttons),
    );
    return form;
}

function readDeckChoice(dialog, picker)
{
    const opensDeck = dialog.returnValue === dialogConfig.confirmOpenValue;
    const confirmed = dialog.returnValue === dialogConfig.confirmValue || opensDeck;
    const chosen = picker.getValues();
    return confirmed && chosen.length
        ? {
            deckIds: chosen,
            openDeck: opensDeck,
        }
        : null;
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
        dialog.addEventListener(DomEvent.Close, () =>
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
        const confirms = renderDeckConfirms(doc, texts);
        const picker = CreateSearchableDropdown({
            doc,
            items: decks.map(toDropdownItem),
            texts: deckDropdownTexts(texts),
            config: paneTable.deckPicker,
            onSelectionChange: confirms.update,
        });
        confirms.update(picker.getValues());
        dialog.append(renderDeckForm(
            doc,
            texts,
            picker,
            confirms,
        ));
        dialog.addEventListener(
            dialogConfig.pointerDownEvent,
            event => picker.closeIfOutside(event.target),
        );
        dialog.addEventListener(DomEvent.Close, () =>
        {
            const choice = readDeckChoice(dialog, picker);
            dialog.remove();
            resolve(choice);
        });
        doc.body.append(dialog);
        dialog.showModal();
        picker.input.focus();
    });
}
