import { Button, Field, Input } from '../authorControls.js';
import { Modal } from '../kit/modal.js';
import { BalanceHistory, ProfileStore } from './profiles.js';
import { ProfileValues, UpdateWeights } from './weights.js';
import { BalanceControls } from './controls.js';
import table from './balance.json' with { type: 'json' };

const {
    action,
    addRow,
    bar,
    css,
    dataTable,
    div,
    format,
    label,
    note,
    words,
} = BalanceControls;

const valueAt = (source, path) => path.reduce((obj, key) => obj?.[key], source);
const show = value =>
    value === undefined
        ? words.off
        : JSON.stringify(value);

function historyChanges(entry)
{
    const list = div(css.stack);
    for (const path of entry.changes)
    {
        const before = show(valueAt(entry.before, path));
        const after = show(valueAt(entry.after, path));
        const names = path.join(format.join);
        list.append(label([names, before + format.arrow + after].join(format.sep)));
    }
    return list;
}

function stage(view, edits)
{
    const next = UpdateWeights(view.session.source.proposal, edits);
    view.mode = table.views.impact;
    view.changed = true;
    view.query = '';
    view.group = words.all;
    view.stage(next);
}

/**
 * Lists Studio history and can replay the editable fields into the pending proposal.
 * @param {object} view Balance document.
 */
export function ShowHistory(view)
{
    const entries = BalanceHistory(view.session.source);
    const grid = dataTable(table.columns.history);
    const baseline = Button(
        words.stageBaseline,
        () => view.run(() => stage(view, ProfileValues(view.session.source.baseline))),
    );
    for (const entry of entries)
    {
        const revert = action(
            words.revert,
            () => view.run(() => stage(view, ProfileValues(entry.before))),
        );
        addRow(grid.body, [
            [words.previous, entry.steps].join(format.space),
            historyChanges(entry),
            revert,
        ]);
    }
    const scroll = div(css.scroll);
    scroll.append(
        entries.length
            ? grid.node
            : note(words.noHistory),
    );
    view.body.append(
        bar(baseline),
        note(words.history),
        scroll,
    );
}

async function remove(
    view,
    store,
    name,
)
{
    const answer = await Modal({
        title: words.confirmDelete,
        text: name,
        confirm: words.delete,
        danger: true,
    });
    if (answer && !view.closed)
    {
        store.remove(name);
        view.draw();
    }
}

function profileTable(view, store)
{
    const rows = store.list();
    if (!rows.length)
    {
        return note(words.noProfiles);
    }
    const grid = dataTable(table.columns.profiles);
    for (const row of rows)
    {
        const load = action(words.load, () => view.run(() => stage(view, row.values)));
        const drop = action(words.delete, () => view.run(() =>
            remove(
                view,
                store,
                row.name,
            )
        ));
        addRow(grid.body, [
            row.name,
            row.values.length,
            bar(load, drop),
        ]);
    }
    return grid.node;
}

/**
 * Offers named, persistent scoring presets without overwriting the live configuration.
 * @param {object} view Balance document.
 */
export function ShowProfiles(view)
{
    const name = Input('');
    const scroll = div(css.scroll);
    const save = Button(words.save, () => view.run(() =>
    {
        const store = ProfileStore(view.options.storage ?? globalThis.localStorage);
        store.save(name.value, view.session.source.proposal);
        view.draw();
        view.message(words.saved);
    }));
    view.body.append(
        bar(Field(words.profileName, name), save),
        note(words.profiles),
        scroll,
    );
    try
    {
        const store = ProfileStore(view.options.storage ?? globalThis.localStorage);
        scroll.append(profileTable(view, store));
    }
    catch (error)
    {
        scroll.append(note(error.message || words.noStorage));
    }
}
