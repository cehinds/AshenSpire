import copies from '../instances/instance.json' with { type: 'json' };
import { PanelSession } from '../instances/storage.js';
import config from './documents.json' with { type: 'json' };
import { EntriesSourceRows } from '../gallery/galleryFilterState.js';
import { EditEntry } from '../gallery/galleryActions.js';
import { InspectorTarget } from '../inspector/inspectorState.js';
import { El } from '../kit/el.js';
import { CustomModal } from '../kit/modal.js';
import { state } from '../../studioState.js';
import { Caption } from '../settingsLibrary/document.js';
import { ProfileStore } from '../balance/profiles.js';
import { ProfileValues, UpdateWeights } from '../balance/weights.js';
import { Control, Choices } from './controls.js';
import { Documents } from './host.js';

const {
    types,
    classes,
    words,
    attributes,
    symbols,
    ids,
} = config;
const json = value => JSON.stringify(value) ?? symbols.empty;
const keyOf = entry => [entry.kind, entry.id].join(symbols.key);

function profileField({
    id,
    value,
    per,
    power,
    enabled,
})
{
    let label = id;
    try
    {
        const path = JSON.parse(id);
        label = path.map(Caption).join(words.dot);
    }
    catch
    {
        // Keep older profile identifiers readable.
    }
    const signed = value > 0
        ? words.positive + value
        : String(value);
    const parts = [signed];
    if (per !== undefined)
    {
        parts.push(words.per, per);
    }
    if (power !== undefined)
    {
        parts.push(
            power
                ? words.power
                : words.flat,
        );
    }
    if (enabled === false)
    {
        parts.push(words.off);
    }
    return [label, parts.join(symbols.spacer)];
}

function profiles()
{
    let rows = [];
    try
    {
        rows = ProfileStore(localStorage).list();
    }
    catch
    {
        // Applied weights remain available if the browser has blocked storage.
    }
    rows.unshift({ name: words.applied, values: ProfileValues(state.scoring) });
    return rows.map(({ name, values }) => ({
        name,
        values,
        id: name,
        kind: words.profile,
        def: Object.fromEntries(values.map(profileField)),
    }));
}

function display(value)
{
    if (value == null)
    {
        return symbols.empty;
    }
    if (typeof value !== typeof {})
    {
        return String(value);
    }
    return JSON.stringify(
        value,
        null,
        config.bounds.step,
    );
}

function fields(entry)
{
    const source = entry?.def ?? entry ?? {};
    const values = {};
    if (entry?.cp !== undefined)
    {
        values[words.cost] = entry.cp;
    }
    for (const [key, value] of Object.entries(source))
    {
        if (!config.ignored.includes(key) && typeof value !== typeof fields)
        {
            values[key] = value;
        }
    }
    return values;
}

function table(view)
{
    const left = fields(view.first);
    const right = fields(view.second);
    const labels = new Set([...Object.keys(left), ...Object.keys(right)]);
    const needle = view.filter.value.trim().toLowerCase();
    view.grid.replaceChildren();
    for (const key of labels)
    {
        const first = left[key];
        const second = right[key];
        const different = json(first) !== json(second);
        const found = matches(
            key,
            first,
            second,
            needle,
        );
        if ((!different && view.only.checked) || !found)
        {
            continue;
        }
        appendPair(
            view,
            key,
            first,
            second,
            different,
        );
    }
    if (!view.grid.childElementCount)
    {
        view.grid.append(El(
            types.div,
            classes.bar,
            words.empty,
        ));
    }
}

async function editInTab(entry)
{
    if (entry.kind === words.profile)
    {
        const { OpenScoreProfile } = await import('./scoreProfile.js');
        return OpenScoreProfile(entry);
    }
    const { OpenObjectDocument } = await import('../inspector/objectDocument.js');
    return OpenObjectDocument(entry);
}

function picker(view, left)
{
    const current = left
        ? view.first
        : view.second;
    const choose = left
        ? words.leftSide
        : words.rightSide;
    const entry = key => view.rows.find(row => keyOf(row) === key);
    const choices = Object.fromEntries(view.rows.map(row => [keyOf(row), row.name || row.id]));
    const select = Choices(
        choose,
        choices,
        keyOf(current),
        id =>
        {
            if (left)
            {
                view.first = entry(id);
            }
            else
            {
                view.second = entry(id);
            }
            table(view);
        },
    );
    return pickerActions(
        view,
        select,
        entry,
    );
}

function refresh(view)
{
    const data = view.kind === words.profile
        ? profiles()
        : EntriesSourceRows().filter(row => row.kind === view.kind);
    view.rows = data.slice().sort((first, second) =>
        String(first.name).localeCompare(String(second.name))
    );
    const active = InspectorTarget();
    const first = view.first?.kind === view.kind
        ? view.first.id
        : active?.id;
    view.first = view.rows.find(row => row.id === first) ?? view.rows[0];
    view.second = view.rows.find(row => row.id === view.second?.id)
        ?? view.rows.find(row => row !== view.first) ?? view.first;
    if (view.rows.length)
    {
        view.pickers.replaceChildren(
            view.kindSelect,
            picker(view, true),
            picker(view, false),
        );
        table(view);
    }
    else
    {
        view.pickers.replaceChildren(view.kindSelect);
        view.grid.replaceChildren(El(
            types.div,
            '',
            words.missing,
        ));
    }
}

function fill(box, origin)
{
    const kinds = { ...words.kindNames, [words.profile]: words.scoring };
    const view = {
        kind: origin?.kind ?? Object.keys(kinds)[0],
        first: origin,
        grid: El(types.div, classes.grid),
        pickers: El(types.div, classes.pair),
        filter: El(types.input, classes.mode),
        only: El(types.input),
    };
    view.kindSelect = Choices(
        words.section,
        kinds,
        view.kind,
        id =>
        {
            view.kind = id;
            view.second = null;
            refresh(view);
        },
    );
    const bar = toolbar(view);
    const body = El(types.div, classes.inspection);
    body.append(
        bar,
        view.pickers,
        view.grid,
    );
    box.append(body);
    refresh(view);
    return { read: () => null, focus: () => view.filter.focus() };
}

let serial = 0;

/**
 * Keep a pair of objects in an independent searchable tab.
 * @param {object} origin Selected record.
 * @returns {Promise} Editor completion.
 */
export function OpenComparison(origin = InspectorTarget())
{
    const name = [words.inspect, ++serial].join(words.dot);
    return CustomModal({
        documentKey: [ids.inspect, serial].join(symbols.key),
        title: name,
        text: words.editHint,
        confirm: words.close,
        cancelLabel: '',
        fill: box => fill(box, origin),
    });
}

function toolbar(view)
{
    view.filter.placeholder = words.match;
    view.filter.setAttribute(attributes.label, words.match);
    view.filter.oninput = () => table(view);
    view.only.type = types.checkbox;
    view.only.onchange = () => table(view);
    const line = El(types.label, classes.bar);
    line.append(
        view.only,
        El(
            types.span,
            '',
            words.changedOnly,
        ),
    );
    const bar = El(types.div, classes.bar);
    bar.append(
        view.filter,
        line,
        Control(words.refresh, () => refresh(view)),
        Control(words.clone, () => OpenComparison(view.second)),
    );
    return bar;
}

async function independent(entry)
{
    const { OpenPanelCopy } = await import('../instances/instance.js');
    if (entry.kind === words.profile)
    {
        return OpenPanelCopy({
            pane: copies.defaults.weights,
            name: entry.name,
            scoring: UpdateWeights(state.scoring, entry.values),
        });
    }
    return OpenPanelCopy({
        pane: copies.defaults.inspector,
        name: entry.name,
        selected: {
            kind: entry.kind,
            id: entry.id,
        },
    });
}

function openLive(view, id)
{
    const live = EntriesSourceRows().find(row => keyOf(row) === id);
    if (live)
    {
        EditEntry(live);
        Documents().Hide();
    }
    else
    {
        refresh(view);
    }
}

function pickerActions(
    view,
    select,
    entry,
)
{
    const box = El(types.div, classes.bar);
    box.append(select);
    const profile = view.kind === words.profile;
    const tab = profile || config.editableKinds.includes(view.kind);
    const primary = () =>
        tab
            ? editInTab(entry(select.value))
            : openLive(view, select.value);
    const edit = Control(words.editMain, primary);
    edit.title = tab
        ? words.tabEdit
        : words.sourceEdit;
    box.append(edit);
    const options = new Map();
    if (tab && !profile)
    {
        options.set(words.sourceEdit, () => openLive(view, select.value));
    }
    if (!PanelSession)
    {
        options.set(copies.words.duplicate, () => independent(entry(select.value)));
    }
    if (options.size)
    {
        box.append(editOptions(options));
    }
    return box;
}

function editOptions(options)
{
    const labels = Object.fromEntries([...options.keys()].map(name => [name, name]));
    const menu = Choices(
        words.editMenu,
        { [config.single]: words.dropdown, ...labels },
        config.single,
        key =>
        {
            menu.value = config.single;
            options.get(key)?.();
        },
    );
    menu.classList.add(classes.button);
    menu.style.width = config.editMenuWidth;
    return menu;
}

function appendPair(
    view,
    key,
    first,
    second,
    different,
)
{
    const row = El(types.div, classes.pair);
    row.classList.toggle(classes.selected, different);
    row.append(
        El(
            types.strong,
            '',
            Caption(key),
        ),
        El(
            types.code,
            '',
            display(first),
        ),
        El(
            types.code,
            '',
            display(second),
        ),
    );
    view.grid.append(row);
}

function matches(
    key,
    first,
    second,
    needle,
)
{
    return [
        Caption(key),
        display(first),
        display(second),
    ].join(symbols.spacer).toLowerCase()
        .includes(needle);
}
