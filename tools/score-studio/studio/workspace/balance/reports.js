import { DomEvent } from '../../kit/dom.js';
import { Field } from '../authorControls.js';
import { BalanceControls } from './controls.js';
import { ClassSummary, Distribution, OutlierRows, ScoreParts } from './impact.js';
import { SimulationPanel } from './simulation.js';
import table from './balance.json' with { type: 'json' };

const {
    action,
    addRow,
    bar,
    check,
    css,
    dataTable,
    delta,
    differences,
    div,
    format,
    label,
    note,
    number,
    numeric,
    picker,
    queryBox,
    title,
    words,
} = BalanceControls;

const {
    views,
    analysis,
    order,
    columns,
} = table;
const sorts = new Map([
    [order.name, (first, second) => first.name.localeCompare(second.name)],
    [order.cp, (first, second) => second.proposed - first.proposed],
    [order.change, (first, second) => Math.abs(second.change) - Math.abs(first.change)],
]);

function classTable(rows)
{
    const { node, body } = dataTable(columns.classes);
    for (const entry of ClassSummary(rows))
    {
        addRow(body, [
            entry.name,
            entry.count,
            number(entry.current),
            number(entry.proposed),
            delta(entry.change),
            entry.affected,
            entry.ranks,
        ]);
    }
    return node;
}

function histogram(rows)
{
    const bins = Distribution(rows);
    const maximum = Math.max(...bins.flatMap(bin => [bin.current, bin.proposed]));
    const chart = div(css.chart);
    const now = label(words.current, css.current);
    const next = label(words.proposed, css.proposed);
    chart.append(note(words.distrib), bar(now, next));
    for (const bin of bins)
    {
        const line = div(css.barRow);
        line.append(label([number(bin.low), number(bin.high)].join(format.interval)));
        for (const key of table.series)
        {
            const track = div(css.bar);
            const fill = div(css[key]);
            fill.style.width = (bin[key] / maximum * format.ratio) + format.percent;
            track.append(fill);
            line.append(track, label(bin[key]));
        }
        chart.append(line);
    }
    return chart;
}

function objectRow(
    row,
    show,
    grid,
)
{
    const open = action(row.name, () => show(row, tr));
    open.title = row.id;
    const cells = [
        open,
        row.group,
        number(row.current),
        number(row.proposed),
        delta(row.change),
        [row.before.rank, row.after.rank].join(format.arrow),
    ];
    if (row.z !== undefined)
    {
        cells.push(number(row.z));
    }
    const tr = addRow(grid.body, cells);
    return tr;
}

function objectList(view, rows)
{
    const grid = dataTable(
        view.mode === views.outliers
            ? columns.outlier
            : columns.compare,
    );
    const split = div(css.split);
    const detail = div(css.detail);
    const list = div(css.scroll);
    const preferred = view.focus;
    let selected;
    const show = (row, tr) =>
    {
        view.focus = row.key;
        selected?.classList.remove(css.selected);
        selected = tr;
        tr.classList.add(css.selected);
        detail.replaceChildren(
            title(row.name),
            note(row.id),
            differences(ScoreParts(row)),
        );
    };
    for (const row of rows)
    {
        const tr = objectRow(
            row,
            show,
            grid,
        );
        if (row.key === preferred || !selected)
        {
            show(row, tr);
        }
    }
    list.append(grid.node);
    split.append(list, detail);
    return split;
}

function renderReport(
    view,
    pane,
    rows,
)
{
    if (!rows.length)
    {
        pane.replaceChildren(note(words.empty));
        return;
    }
    if (view.mode === views.classes)
    {
        pane.replaceChildren(note(words.grouped), classTable(rows));
    }
    else if (view.mode === views.distribution)
    {
        pane.replaceChildren(histogram(rows));
    }
    else if (view.mode === views.simulation)
    {
        pane.replaceChildren(SimulationPanel(view, rows));
    }
    else if (view.mode === views.outliers)
    {
        const outliers = OutlierRows(rows, view.threshold);
        const report = outliers.length
            ? objectList(view, outliers)
            : note(words.noOutlier);
        pane.replaceChildren(note(words.outlier), report);
    }
    else
    {
        pane.replaceChildren(objectList(view, rows.sort(sorts.get(view.order))));
    }
}

function thresholdInput(view, redraw)
{
    const threshold = numeric(
        words.threshold,
        view.threshold,
        {
            min: analysis.minThreshold,
            max: analysis.maxThreshold,
        },
    );
    threshold.addEventListener(DomEvent.Change, () =>
    {
        if (threshold.validity.valid && Number.isFinite(threshold.valueAsNumber))
        {
            view.threshold = threshold.valueAsNumber;
            redraw();
        }
        else
        {
            threshold.value = view.threshold;
            view.message(words.thresholdRange, true);
        }
    });
    return threshold;
}

function criteria(
    view,
    tools,
    redraw,
)
{
    if (view.mode === views.impact)
    {
        const changed = check(
            words.changed,
            view.changed,
            value =>
            {
                view.changed = value;
                redraw();
            },
        );
        const sort = picker(
            words.sort,
            Object.values(order),
            view.order,
            value =>
            {
                view.order = value;
                redraw();
            },
        );
        tools.append(sort, Field(words.changed, changed));
    }
    if (view.mode === views.outliers)
    {
        const threshold = thresholdInput(view, redraw);
        tools.append(Field(words.threshold, threshold));
    }
}

function match(view, row)
{
    const text = [row.name, row.id].join(format.space).toLowerCase();
    return (view.group === words.all || view.group === row.group)
        && text.includes(view.query.toLowerCase().trim())
        && (view.mode !== views.impact || !view.changed || row.changed);
}

function reportFilters(
    view,
    groups,
    redraw,
)
{
    const search = queryBox(view.query, value =>
    {
        view.query = value;
        redraw();
    });
    const group = picker(
        words.class,
        groups,
        view.group,
        value =>
        {
            view.group = value;
            redraw();
        },
    );
    return { search, group };
}

/**
 * Hosts the filtered analysis views with shared search and class selection.
 * @param {object} view Mounted balance document.
 */
export function ShowReport(view)
{
    const rows = view.mode === views.simulation
        ? view.session.rows.filter(row => row.type === table.types.card)
        : view.session.rows;
    const groups = [words.all, ...new Set(rows.map(row => row.group))];
    if (!groups.includes(view.group))
    {
        view.group = words.all;
    }
    const pane = div(css.panel);
    const redraw = () =>
        renderReport(
            view,
            pane,
            rows.filter(row => match(view, row)),
        );
    const { search, group } = reportFilters(
        view,
        groups,
        redraw,
    );
    const tools = bar(search, group);
    criteria(
        view,
        tools,
        redraw,
    );
    view.body.append(tools, pane);
    redraw();
}
