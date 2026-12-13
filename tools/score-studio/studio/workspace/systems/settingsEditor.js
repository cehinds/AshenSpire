import routes from '../../../contentEditor/contentApi.json' with { type: 'json' };
import { ContentApi } from '../../../contentEditor/contentApi.js';
import { DomAttr, DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { CustomModal, Modal } from '../kit/modal.js';
import { Button, CanDiscard, Feedback, Field, Group, Report, Select } from '../authorControls.js';
import author from '../authoring.json' with { type: 'json' };
import { DraftDocument } from './document.js';
import { Comparison, Highlight, NumericField } from './controls.js';
// The Tools menu lazy-loads each editor. Register the built-ins before describing them.
import './tuning.js';
import '../ruleSimulation.js';
import { BuiltInOptions, StudioProviders } from './registry.js';
import {
    FieldOptions,
    ProfileIssues,
    ReadProfile,
    SaveProfile,
    SuggestProfile,
} from './preferences.js';
import config from './systems.json' with { type: 'json' };

const { groups, classes, words } = config;
const fields = groups.flatMap(group => group.fields);
const serialize = profile => JSON.stringify(profile, null, config.indent);

function display(field, value)
{
    return field.options
        ? FieldOptions(field).find(option => option.value === value)?.label ?? value
        : value;
}

function compare(view, draft)
{
    const changes = fields.filter(field => draft[field.id] !== view.initial[field.id]);
    const heading = El(DomTag.Strong, '', [words.summary, changes.length].join(author.separator));
    const details = changes.map(field => Comparison(
        field.label,
        display(field, view.initial[field.id]),
        display(field, draft[field.id]),
    ));
    view.summary.replaceChildren(heading, ...(changes.length
        ? [Comparison('', words.savedLabel, words.draftLabel), ...details]
        : [El(DomTag.Span, author.classes.hint, words.noChanges)]));
}

function sourceIssue(input)
{
    try
    {
        return ProfileIssues(JSON.parse(input.value)).join(config.line);
    }
    catch (error)
    {
        return error.message;
    }
}

function refresh(view)
{
    const draft = view.doc.read();
    const pending = view.json && view.input.value !== serialize(draft);
    view.pending = pending || Boolean(view.invalid.size);
    const issue = pending ? sourceIssue(view.input) : [...view.invalid.values()].join(config.line);
    const recovery = view.repair ? words.unavailable : '';
    const message = issue || (pending ? words.pendingCode : recovery);
    const blocked = view.pending || view.busy;
    view.undo.disabled = blocked || !view.doc.canUndo;
    view.redo.disabled = blocked || !view.doc.canRedo;
    view.save.disabled = blocked || !(view.doc.dirty || view.repair);
    view.revert.disabled = view.busy || (!view.pending && !view.doc.dirty);
    view.tabs.forEach(button => { button.disabled = blocked; });
    view.input.setAttribute(config.attributes.invalid, String(Boolean(view.json && issue)));
    view.update.disabled = Boolean(issue) || !pending;
    view.discard.disabled = !pending;
    if (view.group)
    {
        const changed = view.group.fields.some(({ id }) => draft[id] !== view.baseline[id]);
        view.restore.disabled = !changed && !view.invalid.size;
    }
    compare(view, draft);
    const status = view.doc.dirty ? author.words.changed : words.noChanges;
    Report(view.status, message || status, Boolean(issue));
}

function showProvider(hint, field, id)
{
    const { version, requires } = StudioProviders.describe(field.slot, id);
    const builtIn = BuiltInOptions(field).some(option => option.value === id);
    const owner = builtIn ? words.builtIn : words.extension;
    const name = [owner, id, words.version + version];
    if (requires.length)
    {
        name.push(words.dependencies, ...requires.map(item => item.id));
    }
    hint.textContent = name.join(author.separator);
}

function setting(view, field, profile)
{
    const pane = El(DomTag.Div, classes.card);
    const value = profile[field.id];
    const update = (next, valid) =>
    {
        if (valid)
        {
            view.invalid.delete(field.id);
            view.doc.execute([before => ({ ...before, [field.id]: next })]);
        }
        else
        {
            view.invalid.set(field.id, [field.label, field.min, field.max].join(author.separator));
        }
        refresh(view);
    };
    if (field.options)
    {
        const select = Select(FieldOptions(field), value);
        select.addEventListener(DomEvent.Change, () => update(select.value, true));
        pane.append(Field(field.label, select));
        if (field.slot)
        {
            const hint = El(DomTag.Div, classes.badge);
            const describe = () => showProvider(hint, field, select.value);
            select.addEventListener(DomEvent.Change, describe);
            describe();
            pane.append(hint);
        }
    }
    else
    {
        const control = NumericField({ field, value, control: profile.properties, update });
        pane.append(control.row);
    }
    pane.append(El(DomTag.Div, classes.text, field.help));
    return pane;
}

function draw(view, group)
{
    view.group = group;
    view.invalid.clear();
    view.json = !group;
    const profile = view.doc.read();
    view.input.value = serialize(profile);
    for (const [key, button] of view.tabs)
    {
        Highlight(button, key === group);
    }
    if (group)
    {
        const grid = El(DomTag.Div, classes.grid);
        grid.append(...group.fields.map(field => setting(view, field, profile)));
        view.restore = Button(words.restore, () =>
        {
            const resets = group.fields.map(({ id }) =>
                draft => ({ ...draft, [id]: view.baseline[id] }));
            view.doc.execute(resets);
            draw(view, group);
            view.tabs.get(group).focus();
        });
        const hint = El(DomTag.Div, classes.text, group.hint);
        view.panel.replaceChildren(hint, grid, Group(view.restore));
    }
    else
    {
        view.panel.replaceChildren(view.input, Group(view.update, view.discard));
    }
    refresh(view);
}

function updateSource(view)
{
    try
    {
        view.doc.replace(JSON.parse(view.input.value));
        draw(view, null);
        view.input.focus();
    }
    catch (error)
    {
        Report(view.status, error.message, true);
        view.input.focus();
    }
}

async function save(view)
{
    view.busy = true;
    view.controls.inert = true;
    view.close.disabled = true;
    view.save.disabled = true;
    Report(view.status, words.busy);
    const revision = view.doc.revision;
    let failure;
    try
    {
        const profile = view.doc.read();
        const result = await SaveProfile(view.api, view.base, profile);
        view.base = result.next;
        view.initial = profile;
        view.baseline = profile;
        view.repair = false;
        view.doc.markSaved(revision);
        failure = result.rebuildError;
    }
    catch (error)
    {
        failure = error.stale ? words.changed : error.message;
    }
    finally
    {
        view.busy = false;
        view.controls.inert = false;
        view.close.disabled = false;
        refresh(view);
        Report(view.status, failure || words.saved, Boolean(failure));
    }
}

function toolbar(view)
{
    const nav = El(DomTag.Div, classes.tabs);
    for (const group of [...groups, null])
    {
        const button = Button(group?.label ?? words.code, () => draw(view, group));
        view.tabs.set(group, button);
        nav.append(button);
    }
    view.undo = Button(words.undo, () =>
    {
        view.doc.undo();
        draw(view, view.group);
    });
    view.redo = Button(words.redo, () =>
    {
        view.doc.redo();
        draw(view, view.group);
    });
    view.revert = Button(words.revert, () =>
    {
        view.doc.revert();
        draw(view, view.group);
    });
    return nav;
}

function profileDocument(baseline)
{
    // A broken third-party history policy must not lock its own recovery screen.
    const options = {
        limit: baseline.history,
        undoPolicy: baseline.undoPolicy,
        validate: ProfileIssues,
    };
    try
    {
        return new DraftDocument(baseline, options);
    }
    catch
    {
        baseline.undoPolicy = config.defaults.undoPolicy;
        return new DraftDocument(baseline, {
            ...options,
            undoPolicy: baseline.undoPolicy,
        });
    }
}

function fill(box, api, base, initial, baseline)
{
    const doc = profileDocument(baseline);
    const view = {
        api,
        base,
        initial,
        baseline,
        repair: serialize(initial) !== serialize(baseline),
        doc,
        tabs: new Map(),
        invalid: new Map(),
        status: Feedback(),
        input: El(DomTag.TextArea, author.classes.code),
        panel: El(DomTag.Div, classes.panel),
        controls: El(DomTag.Div, author.classes.body),
        summary: El(DomTag.Div, classes.summary),
        update: Button(words.update, () => updateSource(view)),
        discard: Button(words.discard, () => draw(view, null)),
        save: Button(words.save, () => save(view), author.classes.primary),
    };
    box.classList.add(author.classes.shell, classes.shell);
    view.input.spellcheck = false;
    view.input.setAttribute(DomAttr.ariaLabel, words.json);
    view.input.addEventListener(DomEvent.Input, () => refresh(view));
    const split = El(DomTag.Div, classes.body);
    split.append(view.panel, view.summary);
    view.controls.append(toolbar(view), split, Group(view.undo, view.redo, view.revert));
    box.append(view.controls);
    draw(view, groups[0]);
    return {
        read: () => null,
        actions: view.save,
        feedback: view.status,
        canClose: () => !view.busy && CanDiscard(view, view.doc.dirty || view.pending),
        focus(button, cancel)
        {
            view.cancel = cancel;
            view.close = button;
            view.tabs.get(groups[0]).focus();
        },
    };
}

export async function OpenSettings()
{
    try
    {
        const api = new ContentApi(routes);
        const base = await api.ReadFile(config.path);
        const initial = ReadProfile(base);
        const baseline = SuggestProfile(initial);
        await CustomModal({
            title: words.title,
            text: words.scope,
            confirm: words.close,
            cancelLabel: '',
            fill: box => fill(box, api, base, initial, baseline),
        });
    }
    catch (error)
    {
        await Modal({ title: words.title, text: error.message });
    }
}
