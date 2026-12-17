import { WeightEditor } from '../quickControls/weight.js';
import { DomAttr, DomEvent } from '../../kit/dom.js';
import { Button, Field, Select } from '../authorControls.js';
import { BalanceControls } from './controls.js';
import { BulkWeights, UpdateWeights, WeightRows } from './weights.js';
import table from './balance.json' with { type: 'json' };

const {
    addRow,
    bar,
    check,
    css,
    dataTable,
    delta,
    div,
    format,
    label,
    note,
    numeric,
    options,
    picker,
    queryBox,
    sign,
    words,
} = BalanceControls;

function rowLabel(row)
{
    const name = div(css.stack);
    const group = row.section.label;
    name.append(label(row.label), label(group, css.muted));
    if (row.warning)
    {
        name.append(label(table.ratioCheck.warning, css.warning));
        name.setAttribute(DomAttr.ariaLabel, row.note);
    }
    name.title = [row.path.join(format.join), row.note].filter(Boolean).join(format.line);
    return name;
}

function formula(row, change)
{
    if (row.section.note)
    {
        const hint = label(words.model, css.muted);
        hint.title = row.section.note;
        return hint;
    }
    if (!row.section.power)
    {
        return row.sign < 0
            ? words.signed
            : words.off;
    }
    const modes = options([words.flat, words.power]);
    const select = Select(
        modes,
        row.power
            ? words.power
            : words.flat,
    );
    select.setAttribute(DomAttr.ariaLabel, [row.label, words.formulaName].join(format.sep));
    select.addEventListener(DomEvent.Change, () => change({ power: select.value === words.power }));
    return select;
}

function numberCell(
    row,
    field,
    update,
)
{
    const title = [row.label, field].join(format.sep);
    const input = numeric(
        title,
        row[field],
        {
            min: row.section.min,
            max: row.section.max,
            step: row.section.integer
                ? 1
                : format.step,
        },
    );
    input.title = row.note;
    input.addEventListener(DomEvent.Change, () => update({ [field]: input.valueAsNumber }));
    return field === table.keys.value
        ? WeightEditor(input, row)
        : input;
}

function edit(
    view,
    row,
    changes,
    difference,
)
{
    const proposal = view.session.source.proposal;
    const candidate = UpdateWeights(proposal, [{
        id: row.id,
        ...changes,
    }]);
    view.session.edit(candidate);
    Object.assign(row, changes);
    difference.replaceChildren(delta(row.value - row.current));
    view.sync();
}

function selectionBox(sheet, row)
{
    const { view } = sheet;
    const select = check(
        row.label,
        view.selected.has(row.id),
        checked =>
        {
            if (checked)
            {
                view.selected.add(row.id);
            }
            else
            {
                view.selected.delete(row.id);
            }
            updateSelection(sheet);
        },
    );
    sheet.boxes.set(row.id, select);
    return select;
}

function enabledCell(row, change)
{
    return row.section.enabled
        ? check(
            [row.label, words.active].join(format.sep),
            row.enabled,
            enabled => change({ enabled }),
        )
        : words.off;
}

function insertWeight(sheet, row)
{
    const { view } = sheet;
    const difference = div(css.change);
    difference.append(delta(row.value - row.current));
    const change = fields => view.run(() =>
        edit(
            view,
            row,
            fields,
            difference,
        )
    );
    const active = enabledCell(row, change);
    const select = selectionBox(sheet, row);
    addRow(sheet.grid.body, [
        select,
        rowLabel(row),
        sign(row.current),
        numberCell(
            row,
            table.keys.value,
            change,
        ),
        difference,
        row.section.per
            ? numberCell(
                row,
                table.fields.per,
                change,
            )
            : words.off,
        formula(row, change),
        active,
    ]);
}

function updateSelection(sheet)
{
    const { selected } = sheet.view;
    const count = sheet.visible.filter(row => selected.has(row.id)).length;
    sheet.master.checked = count > 0 && count === sheet.visible.length;
    sheet.master.indeterminate = count > 0 && count < sheet.visible.length;
    sheet.master.disabled = !sheet.visible.length;
    sheet.count.textContent = [selected.size, words.selection].join(format.space);
    sheet.submit.disabled = !selected.size;
    sheet.clear.disabled = !selected.size;
}

function selectAll(sheet, checked)
{
    for (const [id, input] of sheet.boxes)
    {
        input.checked = checked;
        if (checked)
        {
            sheet.view.selected.add(id);
        }
        else
        {
            sheet.view.selected.delete(id);
        }
    }
    updateSelection(sheet);
}

function matches(row, view)
{
    const text = [row.label, row.path.join(format.join)].join(format.space);
    return (view.section === words.all || view.section === row.section.label)
        && text.toLowerCase().includes(view.weightQuery.toLowerCase().trim());
}

function redraw(sheet)
{
    const { view, rows } = sheet;
    sheet.visible = rows.filter(row => matches(row, view));
    sheet.boxes.clear();
    sheet.grid.body.replaceChildren();
    sheet.empty.hidden = Boolean(sheet.visible.length);
    for (const row of sheet.visible)
    {
        insertWeight(sheet, row);
    }
    updateSelection(sheet);
}

function bulkBar(sheet)
{
    const { view } = sheet;
    const operation = Select(options(Object.values(table.operations)), view.operation);
    operation.setAttribute(DomAttr.ariaLabel, words.operation);
    const amount = numeric(words.amount, view.amount);
    sheet.submit = Button(words.edit, () => view.run(() =>
    {
        view.operation = operation.value;
        view.amount = amount.valueAsNumber;
        const next = BulkWeights(view.session.source.proposal, {
            selected: view.selected,
            operation: view.operation,
            amount: view.amount,
        });
        view.stage(next);
    }));
    sheet.count = label('', css.muted);
    sheet.clear = Button(words.clear, () =>
    {
        view.selected.clear();
        selectAll(sheet, false);
    });
    const tools = bar(
        operation,
        amount,
        sheet.submit,
        sheet.count,
        sheet.clear,
    );
    tools.classList.add(css.bulk);
    return tools;
}

function filterBar(sheet)
{
    const { view, rows } = sheet;
    const groups = [words.all, ...new Set(rows.map(row => row.section.label))];
    const section = picker(
        words.section,
        groups,
        view.section,
        value =>
        {
            view.section = value;
            redraw(sheet);
        },
    );
    const search = queryBox(view.weightQuery, value =>
    {
        view.weightQuery = value;
        redraw(sheet);
    });
    return bar(search, section);
}

/**
 * Builds the signed formula spreadsheet with editable rows and one bulk transaction.
 * @param {object} view Active balance document.
 */
export function ShowWeights(view)
{
    const { applied, proposal } = view.session.source;
    const values = new Map(WeightRows(applied).map(row => [row.id, row.value]));
    const rows = WeightRows(proposal);
    for (const row of rows)
    {
        row.current = values.get(row.id) ?? 0;
    }
    const sheet = {
        view,
        rows,
        boxes: new Map(),
        empty: note(words.empty),
    };
    sheet.master = check(
        words.allVisible,
        false,
        value => selectAll(sheet, value),
    );
    sheet.grid = dataTable([sheet.master, ...table.columns.sheet]);
    const scroll = div(css.scroll);
    scroll.append(sheet.grid.node, sheet.empty);
    view.body.append(
        filterBar(sheet),
        bulkBar(sheet),
        note(words.formula),
        label(words.swipe, css.mobile),
        scroll,
    );
    redraw(sheet);
}
