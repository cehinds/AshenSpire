// A section row of the inspector: its label and a value that is a dropdown (a row with choices)
// or a read-out. The caller says how a picked value is applied, so the rows of a card's Studio
// sections and of an item share one drawing.
import inspector from '../config/inspector.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { DomTag } from '../../kit/dom.js';
import { ValueButton } from './inspectorUi.js';
import { ActionButton } from './designerActions.js';
import { BindNumericKeys } from './inlineNumberStepper.js';
import config from './inspectorDesigner.json' with { type: 'json' };

const {
    classes,
    attributes,
    glyphs,
    basics,
    studioSections,
} = inspector;
const PIXELS = studioSections.pixelUnit;

/** Opens the row's picker under the anchor; a pick calls options.apply(row, value). */
export function PickRowValue(anchor, row, options)
{
    const isBoolChoices = Array.isArray(row.choices)
        && row.choices.length <= studioSections.booleanChoiceLimit
        && row.choices.every((choice) => choice.value === true || choice.value === false);
    const searchable = row.searchable !== undefined
        ? Boolean(row.searchable)
        : (Boolean(row.allowNumber) || !isBoolChoices);
    ValuePicker(
        anchor,
        row.choices,
        row.value,
        (value) => options.apply(row, value),
        {
            allowNumber: Boolean(row.allowNumber),
            searchable,
            placeholder: options.placeholder,
        },
    );
}

// The value ends in an ellipsis and a caret, as the Card basics dropdowns look.
function dropdownLook(button, text)
{
    const value = El(DomTag.Span, '', text);
    Object.assign(value.style, basics.valueText.style);
    button.className = classes.ctl;
    button.replaceChildren(value, El(DomTag.Span, classes.caret, glyphs.view));
}

function valueButton(row, options)
{
    const open = (anchor) => PickRowValue(anchor, row, options);
    const activate = () => options.activate(row);
    const button = ValueButton(
        row.text,
        row.tip,
        row.activate
            ? activate
            : open,
    );
    button.disabled = Boolean(row.locked);
    dropdownLook(button, row.text);
    if (row.allowNumber && options.apply)
    {
        BindNumericKeys(
            button,
            row,
            next => options.apply(row, next),
        );
    }
    return button;
}

function fillValueCell(cell, row, options)
{
    if (!row.choices && !row.activate)
    {
        cell.append(El(DomTag.Span, classes.lineValue, row.text));
        return;
    }
    cell.append(valueButton(row, options));
    if (row.removeIndex !== undefined && options.remove)
    {
        cell.append(options.remove(row));
    }
}

/**
 * A row's line, its label and an empty value cell: { line, cell }. layout is { columns,
 * labelWidth }; the caller fills the cell.
 */
export function RowFrame(layout, label, tip)
{
    const line = El(DomTag.Div, classes.row);
    line.style.setProperty(attributes.fieldCols, String(layout.columns));
    line.style.setProperty(attributes.fieldLabel, `${layout.labelWidth}${PIXELS}`);
    const key = El(DomTag.Span, classes.key, label);
    key.title = tip;
    Object.assign(key.style, studioSections.keyStyle);
    const cell = El(DomTag.Span, classes.fieldCell);
    line.append(key, cell);
    return { line, cell };
}

/**
 * The row's node: label, then its value. layout is { columns, labelWidth }; options is
 * { apply(row, value), placeholder, activate(row), remove(row) }: what a pick does, what a click
 * on an activate row does, and the × node of a row that can be removed.
 */
export function ChoiceRowNode(row, layout, options)
{
    const label = row.favorite
        ? [config.words.star, row.label].join(config.space)
        : row.label;
    const { line, cell } = RowFrame(layout, label, row.tip);
    fillValueCell(cell, row, options);
    cell.append(ActionButton(
        cell,
        row,
        options,
        line.firstElementChild,
    ));
    return line;
}
