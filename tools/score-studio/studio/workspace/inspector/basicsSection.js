// Card basics (E2): the card's fields as label and dropdown rows, in the columns the section's
// settings give. A change goes to Studio as one undoable edit; the fields shown are a preference.
import inspector from '../config/inspector.json' with { type: 'json' };
import tools from '../config/sectionTools.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { ChangedFieldIds } from './basicsChanges.js';
import { BasicsRows, FreeFieldIds } from './cardViewModel.js';
import { ShownFormFieldIds } from '../../cardCategoryForm.js';
import { CardScoreSnapshot } from './fieldContribution.js';
import { FieldWeightChip } from './fieldWeightChip.js';
import { DecorateSectionLabel } from './sectionChrome.js';
import { AddLink, PickAndApply } from './inspectorUi.js';
import { SectionSettings, SetShownFieldIds, ShownFieldIds } from './inspectorState.js';

const { classes, attributes, glyphs, basics } = inspector;
const BASICS_TEXT = 'workspaceInspector.basics';
const FIELD_TEXT = 'workspaceInspector.fields';
const FIRST_COLUMN = 1;
const FIRST_INDEX = 0;
const PIXELS = 'px';

function basicsText(key, tokens)
{
    return StudioText(`${BASICS_TEXT}.${key}`, tokens);
}

function removeField(fieldId, label)
{
    SetShownFieldIds(ShownFieldIds().filter((shown) => shown !== fieldId));
    WorkspaceToast(basicsText('removed', { field: label }), null);
}

function fieldDropdown(card, row)
{
    const button = El(DomTag.Button, classes.ctl);
    const value = El(DomTag.Span, '', row.text);
    Object.assign(value.style, basics.valueText.style);
    button.append(value, El(DomTag.Span, classes.caret, glyphs.view));
    button.dataset[attributes.menu] = attributes.menuValue;
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        PickAndApply(button, card, row);
    });
    return button;
}

function sourceTip(row)
{
    const key = basics.sourceTipKeys[row.source];
    return StudioText(`${FIELD_TEXT}.${key}`, { field: row.label });
}

function sourceDot(cell, changed)
{
    const dot = El(DomTag.Span, classes.sourceDot);
    dot.title = cell.title;
    if (changed)
    {
        cell.dataset[attributes.source] = basics.dot.changedSlug;
        return dot;
    }
    Object.assign(dot.style, basics.dot.hiddenStyle);
    return dot;
}

function weightColumn(row, card, snapshot)
{
    const chip = row.weight
        ? FieldWeightChip(row, card, snapshot)
        : El(DomTag.Span, classes.weight);
    Object.assign(chip.style, basics.weightColumn.style);
    return chip;
}

function fieldCell(card, row, changed, snapshot)
{
    const cell = El(DomTag.Span, classes.fieldCell);
    cell.dataset[attributes.field] = row.id;
    cell.dataset[attributes.source] = basics.sourceSlugs[row.source];
    if (row.source === basics.defaultSource)
    {
        cell.classList.add(classes.inherited);
    }
    cell.title = sourceTip(row);
    const remove = El(DomTag.Button, classes.remove, glyphs.remove);
    remove.title = basicsText('removeTip', { field: row.label });
    remove.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        removeField(row.id, row.label);
    });
    cell.append(
        sourceDot(cell, changed),
        fieldDropdown(card, row),
        weightColumn(row, card, snapshot),
        remove,
    );
    return cell;
}

function layoutOf()
{
    const settings = SectionSettings(inspector.ids.basics);
    return {
        columns: Math.max(FIRST_COLUMN, Number(settings.columns) || basics.defaultColumns),
        labelWidth: Math.max(
            basics.minLabelWidth,
            Number(settings.labelWidth) || basics.defaultLabelWidth,
        ),
    };
}

function rowOf(chunk, card, layout, changed)
{
    const line = El(DomTag.Div, classes.row);
    line.style.setProperty(attributes.fieldCols, String(layout.columns));
    line.style.setProperty(attributes.fieldLabel, `${layout.labelWidth}${PIXELS}`);
    chunk.forEach((row) =>
    {
        const key = El(DomTag.Span, classes.key, row.label);
        key.title = row.tip;
        line.append(key, fieldCell(card, row, changed.has(row.id), layout.snapshot));
    });
    return line;
}

function chunksOf(list, size)
{
    const chunks = [];
    for (let start = 0; start < list.length; start += size)
    {
        chunks.push(list.slice(start, start + size));
    }
    return chunks;
}

// The field goes before the first shown one that follows it in the section's own part order.
function withFieldInOrder(shownIds, fieldId)
{
    const order = tools.parts[inspector.ids.basics].all;
    const nextAt = shownIds.findIndex(
        (own) => order.indexOf(own) > order.indexOf(fieldId),
    );
    if (nextAt < FIRST_INDEX)
    {
        return [...shownIds, fieldId];
    }
    return [...shownIds.slice(FIRST_INDEX, nextAt), fieldId, ...shownIds.slice(nextAt)];
}

function addField(card, fieldId)
{
    SetShownFieldIds(withFieldInOrder(ShownFieldIds(), fieldId));
    const [row] = BasicsRows(card, [fieldId]);
    WorkspaceToast(basicsText('added', { field: row.label }), null);
}

function addFieldPicker(anchor, card)
{
    const free = ShownFormFieldIds(card, FreeFieldIds(ShownFieldIds(), card));
    if (!free.length)
    {
        WorkspaceToast(basicsText('everyField'), null);
        return;
    }
    const rows = BasicsRows(card, free);
    ValuePicker(
        anchor,
        rows.map((row) => (
            {
                value: row.id,
                label: row.label,
                tip: row.tip,
            }
        )),
        null,
        (fieldId) => addField(card, fieldId),
        { placeholder: basicsText('searchFields') },
    );
}

function addLink(card)
{
    return AddLink(
        basicsText('add'),
        basicsText('addTip'),
        (anchor) => addFieldPicker(anchor, card),
    );
}

/** Fills the Card basics section: the + Add link and chrome on the label, the rows under it. */
export function FillBasicsSection(rows, label, card)
{
    if (!card)
    {
        rows.append(El(DomTag.Div, classes.empty, basicsText('noCard')));
        return;
    }
    DecorateSectionLabel(label, inspector.ids.basics, card, [addLink(card)]);
    const shown = BasicsRows(card, ShownFormFieldIds(card, ShownFieldIds()));
    const layout = { ...layoutOf(), snapshot: CardScoreSnapshot(card) };
    const changed = ChangedFieldIds(card, shown.map((row) => row.id));
    chunksOf(shown, layout.columns).forEach(
        (chunk) => rows.append(rowOf(chunk, card, layout, changed)),
    );
    if (!shown.length)
    {
        rows.append(El(DomTag.Div, classes.muted, basicsText('none')));
    }
}
