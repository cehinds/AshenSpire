// The shared list editor: the rows that are on, each with a remove mark, and an Add dropdown
// that offers the rows that are off. It only flips each row's flag; the values stay.
import text from './optionListEditor.json' with { type: 'json' };
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { CreateElement } from './dom.js';
import { OptionListState, SetOptionActive } from './optionListModel.js';
import { DomTag } from '../studio/kit/dom.js';

const classes = text.classes;
const noOption = text.empty;

function removeMark(id, onRemove)
{
    return CreateElement(DomTag.Button, {
        className: classes.remove,
        text: text.removeMark,
        title: FillTemplate(text.removeTitle, { id }),
        on: { click: () => onRemove(id) },
    });
}

function chip(id, onRemove)
{
    return CreateElement(
        DomTag.Span,
        { className: classes.chip, text: id },
        [removeMark(id, onRemove)],
    );
}

function addOption(id)
{
    return CreateElement(DomTag.Option, { text: id, attributes: { value: id } });
}

function pickList(ids, onAdd)
{
    const placeholder = CreateElement(DomTag.Option, {
        text: text.addPlaceholder,
        attributes: { value: noOption },
    });
    const select = CreateElement(
        DomTag.Select,
        {
            className: classes.add,
            title: text.addLabel,
            on: { change: (event) => onAdd(event.target.value) },
        },
        [placeholder, ...ids.map(addOption)],
    );
    queueMicrotask(() => select.focus());

    return select;
}

// The visible "+ Add" button opens the dropdown of the rows that are off.
function addButton(ids, onAdd)
{
    const button = CreateElement(DomTag.Span, {
        className: classes.addButton,
        text: text.addButton,
        title: text.addLabel,
        on: { click: () => button.replaceWith(pickList(ids, onAdd)) },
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
        if (id !== noOption && SetOptionActive(store, file, kind, id, active))
        {
            onChange();
        }
    };

    return CreateElement(
        DomTag.Div,
        { className: classes.host },
        [
            ...state.active.map((id) => chip(id, (removed) => flip(removed, false))),
            state.addable.length
                ? addButton(state.addable, (added) => flip(added, true))
                : null,
        ],
    );
}
