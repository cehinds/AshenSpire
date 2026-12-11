// The shared list editor: the rows that are on, each with a remove mark, and a "+ Add" button
// that opens a popup list of the rows that are off. It only flips each row's flag; values stay.
import text from './optionListEditor.json' with { type: 'json' };
import { CreateElement } from './dom.js';
import { OptionListState, SetOptionActive } from './optionListModel.js';
import { DomTag } from '../studio/kit/dom.js';

const classes = text.classes;

function removeMark(words, onRemove)
{
    return CreateElement(DomTag.Button, {
        className: classes.remove,
        text: text.removeMark,
        title: [text.removeLabel, words.label].join(text.titleJoin),
        on: { click: onRemove },
    });
}

function chip(words, onRemove)
{
    return CreateElement(
        DomTag.Span,
        {
            className: classes.chip,
            text: words.label,
            title: words.note,
        },
        [removeMark(words, onRemove)],
    );
}

function menuItem(words, onPick)
{
    return CreateElement(DomTag.Button, {
        className: classes.menuItem,
        text: words.label,
        title: words.note,
        on: { click: onPick },
    });
}

// Closes the popup on a click outside it or on Escape, then forgets both listeners.
function closeOnOutside(menu, button)
{
    const close = () =>
    {
        menu.remove();
        document.removeEventListener(text.events.click, onOutside, true);
        document.removeEventListener(text.events.key, onKey, true);
    };
    const onOutside = (event) =>
    {
        if (!menu.contains(event.target) && event.target !== button)
        {
            close();
        }
    };
    const onKey = (event) =>
    {
        if (event.key === text.escapeKey)
        {
            close();
        }
    };
    document.addEventListener(text.events.click, onOutside, true);
    document.addEventListener(text.events.key, onKey, true);

    return close;
}

// The visible "+ Add" button opens a popup listing the rows that are off.
function addButton(items, onAdd)
{
    let close = null;
    const button = CreateElement(DomTag.Button, {
        className: classes.addButton,
        text: text.addButton,
        title: text.addLabel,
    });
    button.addEventListener(text.events.click, () =>
    {
        if (button.nextSibling?.classList?.contains(classes.menu))
        {
            close();
            return;
        }
        const menu = CreateElement(
            DomTag.Div,
            { className: classes.menu },
            items.map(({ id, words }) => menuItem(words, () => onAdd(id))),
        );
        button.after(menu);
        close = closeOnOutside(menu, button);
    });

    return button;
}

/**
 * Draws the editor for one list.
 * @param {object} options The store, the list's file and kind, and a callback after a change.
 * @returns {HTMLElement} The editor row.
 */
export function RenderOptionListEditor({ store, file, kind, onChange })
{
    const state = OptionListState(store, file, kind);
    const flip = (id, active) =>
    {
        if (SetOptionActive(store, file, kind, id, active))
        {
            onChange();
        }
    };
    const withWords = (id) => ({ id, words: state.words[id] });
    const offItems = state.addable.map(withWords);

    return CreateElement(
        DomTag.Div,
        { className: classes.host },
        [
            ...state.active.map(withWords).map(({ id, words }) => chip(words, () => flip(id, false))),
            offItems.length
                ? addButton(offItems, (added) => flip(added, true))
                : null,
        ],
    );
}
