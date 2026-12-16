// The spreadsheet uses the same choices, preview setters and undo transaction as Edit selected.
// A sparse change set means opening or cancelling the sheet never writes into the project.
import input from '../config/galleryInput.json' with { type: 'json' };
import gallery from '../config/galleryConfig.js';
import properties from '../inspector/propertyBar.json' with { type: 'json' };
import { BatchProperties, CommitBatch, PreviewBatch } from '../inspector/batchCards.js';
import { state } from '../../studioState.js';
import { SelectionOf } from '../../gallerySelection.js';
import { DomAttr, DomEvent, DomTag, KeyName } from '../../kit/dom.js';
import { CanDiscard, Feedback, Report, Select } from '../authorControls.js';
import { El } from '../kit/el.js';
import { CustomModal } from '../kit/modal.js';
import { WorkspaceToast } from '../kit/toast.js';
import { VisibleTiles } from './navigation.js';

const { sheetClasses: classes, sheetWords: words } = input;
const { separator, space } = properties;

function records()
{
    const cards = new Map(state.cards.map(source => [source.id, source]));
    const items = new Map(state.items.map(source => [source.key, source]));
    return { [gallery.kinds.card]: cards, [gallery.kinds.item]: items };
}

function sheetRows(tile)
{
    const lookup = records();
    const all = VisibleTiles().flatMap(node =>
    {
        const { tileKind: kind, key: id } = node.dataset;
        const source = lookup[kind]?.get(id);
        return source
            ? [{
                kind,
                id,
                source,
                node,
            }]
            : [];
    });
    const marked = all.filter(row => SelectionOf(row.kind).isSelected(row.id));
    const scoped = marked.length && (!tile || marked.some(row => row.node === tile));
    const rows = scoped
        ? marked
        : all;
    for (const row of rows)
    {
        row.version = JSON.stringify(row.source);
        row.original = BatchProperties(row.kind, row.source);
        row.fields = row.original;
        row.cells = [];
        row.next = row.source;
    }
    return {
        rows,
        scope: scoped
            ? words.selected
            : words.visible,
    };
}

function commit(view)
{
    const lookup = records();
    const rows = [...view.changes];
    if (
        !rows.length
        || rows.some(row =>
            lookup[row.kind].get(row.id) !== row.source
            || JSON.stringify(row.source) !== row.version
        )
    )
    {
        Report(
            view.feedback,
            words.stale,
            true,
        );
        return false;
    }
    CommitBatch(rows, [properties.words.updated, rows.length].join(space));
    return true;
}

function update(
    view,
    row,
    field,
    choice,
)
{
    if (!choice || choice.disabled)
    {
        Report(
            view.feedback,
            words.invalid,
            true,
        );
        return;
    }
    const [change] = PreviewBatch(
        { kind: row.kind, sources: [row.next] },
        { id: field.id, fields: [field] },
        choice,
    );
    if (!change)
    {
        return;
    }
    row.next = change.next;
    row.fields = BatchProperties(row.kind, row.next);
    refreshStatus(view, row);
}

function refreshStatus(view, row)
{
    if (JSON.stringify(row.next) === row.version)
    {
        view.changes.delete(row);
    }
    else
    {
        view.changes.add(row);
    }
    view.confirm.disabled = !view.changes.size;
    const message = view.changes.size
        ? [words.changed, view.changes.size].join(space)
        : words.unchanged;
    Report(view.feedback, message);
}

function activate(view, button)
{
    if (!button || button.disabled)
    {
        return;
    }
    if (view.active)
    {
        view.active.tabIndex = -1;
    }
    view.active = button;
    button.tabIndex = 0;
    button.focus({ preventScroll: true });
    button.scrollIntoView(input.scroll);
}

function nextCell(
    view,
    row,
    index,
    dx,
    dy,
)
{
    let rowIndex = view.rows.indexOf(row) + dy;
    let columnIndex = index + dx;
    while (view.rows[rowIndex]?.cells[columnIndex])
    {
        const button = view.rows[rowIndex].cells[columnIndex];
        if (!button.disabled)
        {
            return button;
        }
        columnIndex += dx;
        rowIndex += dy;
    }
}

function editCell(
    view,
    row,
    index,
)
{
    const button = row.cells[index];
    activate(view, button);
    const field = button.field;
    const options = field.choices.filter(option => !option.disabled);
    const picker = Select(options, field.value);
    picker.classList.add(classes.picker);
    picker.setAttribute(DomAttr.ariaLabel, button.getAttribute(DomAttr.ariaLabel));
    const cell = {
        view,
        row,
        index,
        button,
        field,
        picker,
        options,
    };
    picker.addEventListener(DomEvent.KeyDown, event => pickerKey(event, cell));
    picker.addEventListener(DomEvent.Change, () =>
    {
        view.confirm.disabled = !view.changes.size && picker.value === String(field.value);
    });
    picker.addEventListener(DomEvent.Blur, () => finishEdit(cell, true));
    button.replaceWith(picker);
    picker.focus();
}

function finishEdit(
    cell,
    keep,
    focus,
)
{
    if (cell.closed)
    {
        return;
    }
    cell.closed = true;
    const {
        view,
        row,
        picker,
        options,
        button,
        field,
    } = cell;
    const choice = options[picker.selectedIndex];
    picker.replaceWith(button);
    if (keep && choice)
    {
        update(
            view,
            row,
            field,
            choice,
        );
        refreshRow(view, row);
    }
    view.confirm.disabled = !view.changes.size;
    if (focus)
    {
        activate(view, focus);
    }
}

function pickerKey(event, cell)
{
    if (
        ![
            KeyName.Enter,
            KeyName.Escape,
            KeyName.Tab,
        ].includes(event.key)
    )
    {
        return;
    }
    event.preventDefault();
    const step = event.shiftKey
        ? -1
        : 1;
    const {
        view,
        row,
        index,
        button,
    } = cell;
    const target = event.key === KeyName.Tab
        ? nextCell(
            view,
            row,
            index,
            step,
            0,
        )
        : button;
    finishEdit(
        cell,
        event.key !== KeyName.Escape,
        target ?? button,
    );
}

const moves = {
    [KeyName.ArrowLeft]: [-1, 0],
    [KeyName.ArrowRight]: [1, 0],
    [KeyName.ArrowUp]: [0, -1],
    [KeyName.ArrowDown]: [0, 1],
};

function addCell(
    view,
    row,
    index,
)
{
    const td = El(DomTag.TableCell);
    const button = El(DomTag.Button, classes.cell);
    button.tabIndex = -1;
    button.addEventListener(DomEvent.Click, () =>
        editCell(
            view,
            row,
            index,
        ));
    button.addEventListener(DomEvent.KeyDown, event =>
    {
        if (Object.hasOwn(moves, event.key))
        {
            event.preventDefault();
            const next = nextCell(
                view,
                row,
                index,
                ...moves[event.key],
            );
            activate(view, next);
        }
        else if (event.key === input.cellEditKey)
        {
            event.preventDefault();
            button.click();
        }
    });
    row.cells.push(button);
    td.append(button);
    return td;
}

function refreshRow(view, row)
{
    row.cells.forEach((button, index) =>
    {
        const id = view.columns[index].id;
        const field = row.fields.find(item => item.id === id);
        const before = row.original.find(item => item.id === id);
        button.field = field;
        button.textContent = field?.text ?? words.unavailable;
        button.disabled = !field?.choices.some(choice => !choice.disabled);
        const changed = String(before?.value) !== String(field?.value);
        button.classList.toggle(classes.changed, changed);
        button.title = changed
            ? [words.changedFrom, before?.text ?? words.unavailable].join(space)
            : field?.tip ?? '';
        const label = [
            row.source.name,
            field?.label,
            button.textContent,
        ].join(separator);
        button.setAttribute(DomAttr.ariaLabel, label);
    });
}

function buildHead(view)
{
    const head = El(DomTag.TableHead);
    const header = El(DomTag.TableRow);
    const titles = [
        words.name,
        ...view.columns.map(column => words.headers[column.id] ?? column.label),
    ];
    header.append(...titles.map(label =>
        El(
            DomTag.TableHeaderCell,
            '',
            label,
        )
    ));
    head.append(header);
    return head;
}

function buildTable(view)
{
    const table = El(DomTag.Table);
    const head = buildHead(view);
    const body = El(DomTag.TableBody);
    for (const row of view.rows)
    {
        const tr = El(DomTag.TableRow);
        const name = El(
            DomTag.TableHeaderCell,
            '',
            row.source.name,
        );
        name.title = [
            words.types[row.kind],
            row.source.name,
            row.id,
        ].join(separator);
        tr.append(
            name,
            ...view.columns.map((column, index) =>
                addCell(
                    view,
                    row,
                    index,
                )
            ),
        );
        body.append(tr);
        refreshRow(view, row);
    }
    table.append(head, body);
    return table;
}

function fill(
    box,
    view,
    tile,
)
{
    box.classList.add(classes.modal);
    const frame = El(DomTag.Div, classes.frame);
    frame.append(buildTable(view));
    box.append(frame);
    return {
        read: () => true,
        feedback: view.feedback,
        canClose: answer =>
            answer
                ? commit(view)
                : CanDiscard(view, view.changes.size),
        focus(confirm, cancel)
        {
            view.confirm = confirm;
            view.cancel = cancel;
            confirm.disabled = true;
            const start = view.rows.find(row => row.node === tile);
            const enabled = button => !button.disabled;
            const button = start?.cells.find(enabled)
                ?? view.rows.flatMap(row => row.cells).find(enabled);
            activate(view, button);
        },
    };
}

/**
 * Start with marked rows, or the current filtered view when no marks apply.
 * @param {HTMLElement} tile Optional tile that opened the spreadsheet.
 * @returns {Promise | undefined} Dialog result when editable rows exist.
 */
export function OpenSheet(tile)
{
    const { rows, scope } = sheetRows(tile);
    const fields = rows.flatMap(row => row.fields);
    const columns = [...new Map(fields.map(field => [field.id, field])).values()];
    if (!columns.length)
    {
        WorkspaceToast(
            rows.length
                ? words.empty
                : words.hidden,
        );
        return;
    }
    const view = {
        rows,
        columns,
        feedback: Feedback(),
        changes: new Set(),
    };
    return CustomModal({
        title: [
            words.title,
            scope,
            rows.length,
        ].join(separator),
        text: words.description,
        confirm: words.save,
        fill: box =>
            fill(
                box,
                view,
                tile,
            ),
    });
}
