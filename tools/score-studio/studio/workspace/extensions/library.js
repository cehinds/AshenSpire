import { DomAttr, DomEvent, DomTag } from '../../kit/dom.js';
import { Button, Feedback, Field, Input, Report, Select } from '../authorControls.js';
import { El } from '../kit/el.js';
import { CheckDefinition } from './definition.js';
import { CompileComponent, NewField } from './model.js';
import config from './designer.json' with { type: 'json' };

const {
    words,
    classes,
    catalogStorage,
} = config;
const div = style => El(DomTag.Div, style);
const note = text =>
    El(
        DomTag.Span,
        classes.hint,
        text,
    );

function readEntries()
{
    try
    {
        const text = localStorage.getItem(catalogStorage);
        return text
            ? new Map(JSON.parse(text))
            : new Map();
    }
    catch
    {
        throw new Error(words.libraryUnavailable);
    }
}

function writeEntries(entries)
{
    try
    {
        localStorage.setItem(catalogStorage, JSON.stringify([...entries]));
    }
    catch
    {
        throw new Error(words.libraryUnavailable);
    }
}

function attempt(form, operation)
{
    try
    {
        operation();
    }
    catch (error)
    {
        Report(
            form.status,
            error.message,
            true,
        );
    }
}

function add(
    form,
    name,
    source,
)
{
    const entries = readEntries();
    if (!name || [...entries.keys()].some(key => key.toLowerCase() === name.toLowerCase()))
    {
        throw new Error(words.libraryDuplicate);
    }
    entries.set(name, source);
    writeEntries(entries);
    form.search.value = '';
    draw(form);
    Report(form.status, words.libraryStored);
}

function save(form)
{
    const source = form.view.doc.read();
    CompileComponent(source, form.view.installed);
    add(
        form,
        form.name.value.trim(),
        source,
    );
    form.name.value = '';
}

function remove(
    form,
    name,
    source,
)
{
    const entries = readEntries();
    if (JSON.stringify(entries.get(name)) !== JSON.stringify(source))
    {
        throw new Error(words.stale);
    }
    entries.delete(name);
    writeEntries(entries);
    const undo = Button(words.undoRemove, () => attempt(form, () =>
        add(
            form,
            name,
            source,
        )));
    draw(form);
    Report(form.status, words.removed);
    form.status.append(undo);
}

/**
 * Copy controls into an independent draft and validate the whole module before replacing it.
 * @param {object} target Current component.
 * @param {Array} controls Saved inspector fields.
 * @param {object} installed Installed Workshop catalog.
 * @returns {object} Validated draft with unique field names.
 */
export function InsertControls(
    target,
    controls,
    installed,
)
{
    const next = structuredClone(target);
    const fields = next.manifest.fields;
    for (const control of controls)
    {
        fields.push(NewField(
            fields,
            control.type,
            control,
        ));
    }
    CompileComponent(next, installed);
    return next;
}

function load(
    form,
    source,
    controls,
)
{
    const { view } = form;
    const current = view.doc.read();
    const next = controls
        ? InsertControls(
            current,
            controls,
            view.installed,
        )
        : structuredClone(source);
    if (!controls)
    {
        CompileComponent(next, view.installed);
    }
    view.selected = controls
        ? current.manifest.fields.length
        : 0;
    view.mode = config.views.design;
    view.accept(next);
}

function picker(
    form,
    source,
    fields,
)
{
    const row = div(classes.inline);
    const choices = fields.map((field, index) => ({
        label: [field.label, config.types[field.type]].join(config.separator),
        value: String(index),
    }));
    const select = Select(choices);
    select.setAttribute(DomAttr.ariaLabel, words.fieldChoose);
    const insert = controls => attempt(form, () =>
        load(
            form,
            source,
            controls,
        ));
    row.append(
        select,
        Button(words.insertField, () => insert([fields[select.selectedIndex]])),
        Button(words.insertAll, () => insert(fields)),
    );
    return row;
}

function header(
    form,
    name,
    source,
)
{
    const heading = div(classes.inline);
    heading.append(
        El(
            DomTag.Strong,
            classes.title,
            name,
        ),
        Button(words.openCopy, () => attempt(form, () => load(form, source))),
        Button(words.remove, () => attempt(form, () =>
            remove(
                form,
                name,
                source,
            ))),
    );
    return heading;
}

function entry(
    form,
    name,
    source,
)
{
    const row = div(classes.group);
    row.append(header(
        form,
        name,
        source,
    ));
    try
    {
        CheckDefinition(source);
        const {
            fields,
            id,
            version,
            label,
        } = source.manifest;
        row.append(note([label, id + config.version + version].join(config.separator)));
        if (fields.length)
        {
            row.append(picker(
                form,
                source,
                fields,
            ));
        }
    }
    catch (error)
    {
        row.append(note(error.message));
    }
    return row;
}

function draw(form)
{
    const query = form.search.value.trim().toLowerCase();
    const entries = readEntries();
    const shown = [...entries].filter(([name, source]) =>
        [
            name,
            source?.manifest?.label,
            source?.manifest?.id,
        ]
            .some(value => String(value).toLowerCase().includes(query))
    );
    const message = entries.size
        ? words.libraryNoMatch
        : words.libraryEmpty;
    form.list.replaceChildren(
        ...(shown.length
            ? shown.map(([name, source]) =>
                entry(
                    form,
                    name,
                    source,
                )
            )
            : [note(message)]),
    );
}

/**
 * Show locally saved components, with whole-scene and field-level reuse.
 * @param {object} view Active component designer.
 */
export function DrawLibrary(view)
{
    const form = {
        view,
        name: Input(view.doc.read().manifest.label),
        search: Input(''),
        status: Feedback(),
        list: div(classes.stack),
    };
    const controls = div(classes.inline);
    const store = Button(words.saveComponent, () => attempt(form, () => save(form)));
    store.disabled = !view.ready;
    if (!view.ready)
    {
        form.status.textContent = words.libraryInvalid;
    }
    form.search.addEventListener(DomEvent.Input, () => attempt(form, () => draw(form)));
    controls.append(Field(words.libraryName, form.name), store);
    view.editor.append(
        note(words.libraryHint),
        controls,
        form.status,
        Field(words.librarySearch, form.search),
        form.list,
    );
    attempt(form, () => draw(form));
}
