import { DomEvent, DomTag } from '../../kit/dom.js';
import { Button, Field, Input, Select } from '../authorControls.js';
import { Modal } from '../kit/modal.js';
import { El } from '../kit/el.js';
import { BalanceControls } from './controls.js';
import { ProfileDraws } from './impact.js';
import { CompareRuns, RunHistory } from './runHistory.js';
import table from './balance.json' with { type: 'json' };

const {
    addRow,
    bar,
    css,
    dataTable,
    delta,
    differences,
    div,
    format,
    note,
    number,
    numeric,
    options,
    title,
    words,
} = BalanceControls;
const pair = (key, value) => [key, value].join(format.space);
const inputSummary = values =>
    Object.keys(table.draws)
        .map(key => pair(words[key], values[key]))
        .join(format.sep);

function timing(run)
{
    return note([
        pair(run.pool.length, words.activeCards),
        pair(words.shifts, run.shifts),
        pair(words.candidates, number(run.examined)),
        pair(words.profileTime, number(run.elapsed) + words.millis),
    ].join(format.sep));
}

function comparison(record, active)
{
    const comparison = CompareRuns(record.run, active);
    const { node, body } = dataTable(table.columns.runs);
    for (const metric of comparison.rows)
    {
        addRow(body, [
            metric.name,
            number(metric.current),
            number(metric.proposed),
            number(metric.live),
            delta(metric.delta),
        ]);
    }
    const pane = div(css.detail);
    pane.append(
        note(
            comparison.comparable
                ? words.samePool
                : words.mismatch,
        ),
        node,
    );
    return pane;
}

function savedSettings(record)
{
    const details = El(DomTag.Details);
    details.append(El(
        DomTag.Summary,
        '',
        words.runDetails,
    ));
    const changes = record.changes.length
        ? record.changes
        : [words.noPending];
    details.append(note(changes.join(format.sep)));
    return details;
}

function showRecord(
    view,
    output,
    record,
    active,
)
{
    const stamp = new Date(record.saved).toLocaleString();
    const summary = [
        stamp,
        record.group,
        record.query,
    ].filter(Boolean).join(format.sep);
    const restore = Button(words.rerun, () =>
    {
        view.group = record.group;
        view.query = record.query;
        view.sim = { ...record.run.options };
        view.draw();
    });
    const remove = Button(words.removeRun, () => view.run(async () =>
    {
        const ok = await Modal({ title: words.deleteRun, danger: true });
        if (ok && !view.closed)
        {
            historyOf(view).remove(record.name);
            view.savedRun = null;
            view.draw();
        }
    }));
    output.replaceChildren(
        bar(restore, remove),
        note(summary),
        note(inputSummary(record.run.options)),
        timing(record.run),
        savedSettings(record),
        comparison(record, active),
    );
}

function historyOf(view)
{
    return RunHistory(view.options.storage ?? globalThis.localStorage);
}

function library(view, active)
{
    const records = historyOf(view).list();
    if (!records.length)
    {
        return note(words.emptyRuns);
    }
    const holder = div(css.run);
    const output = div(css.run);
    const labels = records.map(entry => entry.name);
    const selection = labels.includes(view.savedRun)
        ? view.savedRun
        : labels[0];
    const select = Select(options(labels), selection);
    const refresh = () =>
    {
        view.savedRun = select.value;
        const record = records.find(row => row.name === select.value);
        showRecord(
            view,
            output,
            record,
            active,
        );
    };
    select.addEventListener(DomEvent.Change, refresh);
    holder.append(bar(Field(words.compareRun, select)), output);
    refresh();
    return holder;
}

function paths(session)
{
    const read = (source, path) => path.reduce((entry, id) => entry?.[id], source);
    const { applied, proposal } = session.source;
    return session.paths.map(path =>
    {
        const from = read(applied, path);
        const to = read(proposal, path);
        const values = [from, to].map(value => JSON.stringify(value) ?? words.off);
        return pair(path.join(format.join), values.join(format.arrow));
    });
}

function saveControls(
    view,
    run,
    history,
)
{
    const name = Input('');
    const save = Button(words.saveRun, () =>
    {
        try
        {
            const row = historyOf(view).save(name.value, {
                run,
                group: view.group,
                query: view.query,
                changes: paths(view.session),
            });
            view.savedRun = row.name;
            name.value = '';
            history.replaceChildren(library(view, run));
            view.message(words.savedRun);
        }
        catch (error)
        {
            view.message(error.message, true);
        }
    });
    return bar(Field(words.runName, name), save);
}

function results(view, run)
{
    const panel = div(css.run);
    const main = div(css.detail);
    const history = div(css.run);
    main.append(differences(run.metrics, table.columns.simulation));
    panel.append(
        timing(run),
        saveControls(
            view,
            run,
            history,
        ),
        main,
        title(words.historyTitle),
        history,
    );
    try
    {
        history.append(library(view, run));
    }
    catch (error)
    {
        history.append(note(error.message));
    }
    return panel;
}

function drawParameters(
    view,
    fields,
    output,
)
{
    for (const [key, limits] of Object.entries(table.draws))
    {
        const control = numeric(
            words[key],
            view.sim[key],
            { ...limits, step: 1 },
        );
        fields.append(Field(words[key], control));
        control.addEventListener(DomEvent.Input, () =>
        {
            view.sim[key] = control.valueAsNumber;
            output.replaceChildren(note(words.runInput));
        });
    }
}

/**
 * Shows matched seeded trials with local save, input restore and comparison.
 * @param {object} view Active balance document.
 * @param {Array} rows Selected card pool.
 * @returns {HTMLElement} Planner panel.
 */
export function SimulationPanel(view, rows)
{
    const panel = div(css.sim);
    const fields = bar();
    const output = div(css.run);
    const report = () =>
    {
        try
        {
            const run = ProfileDraws(rows, view.sim);
            output.replaceChildren(results(view, run));
        }
        catch (error)
        {
            output.replaceChildren(note(error.message));
        }
    };
    drawParameters(
        view,
        fields,
        output,
    );
    fields.append(Button(words.simulate, report));
    panel.append(
        note(words.sim),
        fields,
        note(words.drawHint),
        note(words.simHelp),
        output,
    );
    report();
    return panel;
}
