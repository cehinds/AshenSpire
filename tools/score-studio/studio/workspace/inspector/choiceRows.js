// A section row of the inspector: its label and a value that is a dropdown (a row with choices)
// or a read-out. The caller says how a picked value is applied, so the rows of a card's Studio
// sections and of an item share one drawing.
import inspector from '../config/inspector.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { ValueButton } from './inspectorUi.js';

const { classes, tags, attributes, studioSections } = inspector;
const PIXELS = 'px';

/** Opens the row's picker under the anchor; a pick calls options.apply(row, value). */
export function PickRowValue(anchor, row, options)
{
    ValuePicker(
        anchor,
        row.choices,
        row.value,
        (value) => options.apply(row, value),
        {
            allowNumber: Boolean(row.allowNumber),
            placeholder: options.placeholder,
        },
    );
}

function fillValueCell(cell, row, options)
{
    if (!row.choices)
    {
        cell.append(El(tags.span, classes.lineValue, row.text));
        return;
    }
    const open = (anchor) => PickRowValue(anchor, row, options);
    const button = ValueButton(row.text, row.tip, open);
    button.disabled = Boolean(row.locked);
    cell.append(button);
}

/**
 * A row's line, its label and an empty value cell: { line, cell }. layout is { columns,
 * labelWidth }; the caller fills the cell.
 */
export function RowFrame(layout, label, tip)
{
    const line = El(tags.div, classes.row);
    line.style.setProperty(attributes.fieldCols, String(layout.columns));
    line.style.setProperty(attributes.fieldLabel, `${layout.labelWidth}${PIXELS}`);
    const key = El(tags.span, classes.key, label);
    key.title = tip;
    Object.assign(key.style, studioSections.keyStyle);
    const cell = El(tags.span, classes.fieldCell);
    line.append(key, cell);
    return { line, cell };
}

/**
 * The row's node: label, then its value. layout is { columns, labelWidth }; options is
 * { apply(row, value), placeholder } and says what a pick does.
 */
export function ChoiceRowNode(row, layout, options)
{
    const { line, cell } = RowFrame(layout, row.label, row.tip);
    fillValueCell(cell, row, options);
    return line;
}
