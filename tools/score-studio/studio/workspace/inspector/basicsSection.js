// Card basics (E2): the card's fields as label and dropdown rows, in the columns the section's
// settings give. A change goes to Studio as one undoable edit; the fields shown are a preference.
import inspector from '../config/inspector.json' with { type: 'json' };
import tools from '../config/sectionTools.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomAttr, DomEvent, DomTag } from '../../kit/dom.js';
import { BindNumericKeys } from './inlineNumberStepper.js';
import { El } from '../kit/el.js';
import { WorkspaceToast } from '../kit/toast.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { ChangedFieldIds } from './basicsChanges.js';
import { BasicsRows, FieldValue, FreeFieldIds } from './cardViewModel.js';
import polish from './propertyBar.json' with { type: 'json' };
import design from './inspectorDesigner.json' with { type: 'json' };
import layoutConfig from '../config/propertyLayout.json' with { type: 'json' };
import { CurrentDesign, SectionMode } from './designerModes.js';
import { VisibleProperties } from './designerModel.js';
import { NumberControl, PropertyActions } from './designerControls.js';
import { ShownFormFieldIds } from '../../cardCategoryForm.js';
import { CardScoreSnapshot } from './fieldContribution.js';
import { FieldWeightChip } from './fieldWeightChip.js';
import { DecorateSectionLabel } from './sectionChrome.js';
import { AddLink, CommitValue, PickAndApply } from './inspectorUi.js';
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

function bindDrag(button, value, card, row)
{
    let drag;
    let ignoreClick = false;
    button.classList.add(polish.classes.number);
    button.title = polish.words.step;
    button.addEventListener(DomEvent.PointerDown, event =>
    {
        ignoreClick = false;
        if (event.button || !event.isPrimary || event.pointerType !== polish.mouse)
        {
            return;
        }
        button.setPointerCapture(event.pointerId);
        drag = { origin: event.clientX, next: row.value };
    });
    button.addEventListener(DomEvent.PointerMove, event =>
    {
        if (!drag)
        {
            return;
        }
        const offset = Math.trunc((event.clientX - drag.origin) / polish.stepPixels);
        const next = row.value + offset * (event.shiftKey ? polish.shiftStep : 1);
        drag.next = Math.max(row.range.min, Math.min(row.range.max, next));
        ignoreClick ||= Boolean(offset);
        value.textContent = String(drag.next);
    });
    button.addEventListener(DomEvent.PointerUp, () =>
    {
        const next = drag?.next;
        drag = null;
        if (ignoreClick && next !== undefined)
        {
            CommitValue(card, row, next);
        }
    });
    button.addEventListener(DomEvent.LostPointerCapture, () =>
    {
        if (drag)
        {
            value.textContent = row.text;
            drag = null;
        }
    });
    button.addEventListener(DomEvent.Click, event =>
    {
        if (ignoreClick && event.detail)
        {
            event.stopImmediatePropagation();
            ignoreClick = false;
        }
    });
}

function fieldDropdown(card, row)
{
    const button = El(DomTag.Button, classes.ctl);
    const value = El(DomTag.Span, '', row.text);
    Object.assign(value.style, basics.valueText.style);
    if (row.range && !row.locked && Number.isFinite(row.value))
    {
        bindDrag(button, value, card, row);
        BindNumericKeys(
            button,
            row,
            next => CommitValue(
                card,
                row,
                next,
            ),
        );
    }
    button.setAttribute(DomAttr.ariaLabel, [row.label, row.text].join(polish.separator));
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

function fieldCell(
    card,
    row,
    changed,
    snapshot,
    key,
)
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
        row.range && row.display.control
            ? NumberControl(card, row)
            : fieldDropdown(card, row),
        weightColumn(row, card, snapshot),
        PropertyActions(
            cell,
            card,
            row,
            snapshot,
            key,
        ),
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
        if (row.display.favorite)
        {
            key.textContent = [design.words.star, row.label].join(design.space);
        }
        line.append(key, fieldCell(
            card,
            row,
            changed.has(row.id),
            layout.snapshot,
            key,
        ));
    });
    const notes = chunk.flatMap(row =>
    {
        const help = layout.mode === design.essential
            ? row.tip
            : '';
        const description = row.display.description || help;
        const developer = layout.mode === design.developer;
        const source = developer
            ? [row.id, row.source].join(design.separator)
            : '';
        return [description, source].filter(Boolean);
    });
    if (notes.length)
    {
        line.append(El(DomTag.Div, design.classes.description, notes.join(design.separator)));
    }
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

function drawGroups(rows, card, layout, shown, preferences)
{
    const changed = ChangedFieldIds(card, shown.map(row => row.id));
    const groups = [
        { id: '', label: '' },
        ...preferences?.sections ?? [],
    ];
    const pinned = shown.filter(row => row.display.favorite);
    function draw(entries, title)
    {
        if (title && entries.length)
        {
            rows.append(El(DomTag.Div, design.classes.added, title));
        }
        chunksOf(entries, layout.columns).forEach(
            chunk => rows.append(rowOf(chunk, card, layout, changed)),
        );
    }
    draw(pinned, design.words.favoriteTitle);
    for (const group of groups)
    {
        const entries = shown.filter(row => !row.display.favorite
            && row.display.section === group.id);
        draw(entries, group.label || (pinned.length ? design.words.properties : ''));
    }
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
    const preferences = CurrentDesign();
    const members = BasicsRows(card, ShownFormFieldIds(card, ShownFieldIds()));
    const mode = SectionMode(inspector.ids.basics);
    const display = preferences?.groups[layoutConfig.scopes.fields] ?? [];
    const shown = VisibleProperties(members, display, mode, id => FieldValue(id, card).value);
    const layout = {
        ...layoutOf(),
        mode,
        snapshot: CardScoreSnapshot(card),
    };
    if (shown.some(row => row.weight))
    {
        const header = El(DomTag.Div, polish.classes.heading);
        header.title = polish.words.compareWeight;
        header.append(
            El(DomTag.Span, polish.classes.unit, polish.words.units),
            El(DomTag.Span, polish.classes.point, polish.words.points),
        );
        rows.append(header);
    }
    drawGroups(rows, card, layout, shown, preferences);
    if (!shown.length)
    {
        rows.append(El(DomTag.Div, classes.muted, basicsText('none')));
    }
}
