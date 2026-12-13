import config from './creation.json' with { type: 'json' };
import docs from '../documents/documents.json' with { type: 'json' };
import { DomEvent, DomTag } from '../../kit/dom.js';
import { OnStudioEvent, StudioEventNames } from '../../studioEvents.js';
import { El } from '../kit/el.js';
import { Button, Field, Input, Select, Feedback, Report, CanDiscard } from '../authorControls.js';
import { Documents } from '../documents/host.js';
import { Modal } from '../kit/modal.js';
import { InspectorTarget } from '../inspector/inspectorState.js';
import { NewFromSection } from '../../newFromSection.js';
import { OpenGameRules } from '../../fieldMenuNavigation.js';
import { BlankFields, PlanRecord, ReadFields, Sources } from './records.js';
import { Properties } from './inheritance.js';
import { CommitRecord } from './project.js';
import { DrawLinks, ImpactSummary, Inspect, PreviewRows } from './details.js';

export { InstallCreationLinks } from './project.js';

const { words, classes, actions } = config;
const block = style => El(DomTag.Div, style);
const message = value => El(DomTag.Div, classes.prompt, value);
const json = value => JSON.stringify(value, null, config.jsonIndent);
const launch = {
    async template(type)
    {
        Documents().Hide();
        if (!await NewFromSection(type.id))
        {
            Documents().Show();
            throw new Error(words.access);
        }
    },
    async section(type)
    {
        Documents().Hide();
        await OpenGameRules(type.id);
    },
    async mechanic()
    {
        const { CreateMechanic } = await import('../inspector/mechanicCreateFlow.js');
        await CreateMechanic('');
    },
    async lab()
    {
        const { OpenRuleLab } = await import('../ruleLab.js');
        await OpenRuleLab();
    },
    async world()
    {
        const { OpenWorldStyles } = await import('../worldStyles.js');
        await OpenWorldStyles();
    },
    async extension()
    {
        const { OpenExtensions } = await import('../documents/editors.js');
        await OpenExtensions();
    },
};

function routed(view)
{
    const { type } = view;
    const open = Button(words.edit, async () =>
    {
        open.disabled = true;
        try
        {
            await launch[type.action](type);
        }
        catch (error)
        {
            Documents().Show();
            Report(view.feedback, error.message, true);
        }
        finally
        {
            open.disabled = false;
        }
    }, classes.commit);
    const hints = { template: words.templateRoute, section: words.sectionRoute };
    view.main.append(message(hints[type.action] ?? words.toolRoute), open, view.feedback);
}

function preview(view)
{
    try
    {
        const values = ReadFields(view.type, view.source.value);
        const title = view.name.value.trim();
        const plan = title
            ? PlanRecord(view.type, title, values)
            : PlanRecord(view.type, view.type.label, values, []);
        view.proposal.replaceChildren(PreviewRows(view, plan));
        view.create.disabled = !title;
        Report(view.feedback, '');
        return plan;
    }
    catch (error)
    {
        view.sourceBox.open = true;
        view.create.disabled = true;
        view.proposal.replaceChildren();
        Report(view.feedback, error.message, true);
        return null;
    }
}

function definition(view, values)
{
    view.source.value = json(values);
    preview(view);
}

function create(view)
{
    const plan = preview(view);
    if (!plan || view.create.disabled)
    {
        return;
    }
    const { record } = plan;
    view.create.disabled = true;
    try
    {
        CommitRecord(view.type, record, view.parent);
        view.dirty = false;
        view.linked = record.id;
        view.reviewing = Boolean(view.parent);
        const inspect = Button(words.open, () => Inspect(view.type, record), classes.commit);
        const next = Button(words.newRecord, () => reset(view));
        view.form.replaceChildren(message([words.saved, record.name].join(config.split)));
        view.form.append(inspect, next);
        Report(view.feedback, '');
        DrawLinks(view);
    }
    catch (error)
    {
        Report(view.feedback, error.message, true);
        view.create.disabled = false;
    }
}

function fileInput(view)
{
    const file = Input('', config.inputType);
    file.accept = config.accept;
    const source = view.source;
    file.addEventListener(DomEvent.Change, async () =>
    {
        const selected = file.files?.[0];
        if (!selected)
        {
            return;
        }
        try
        {
            const content = await selected.text();
            if (view.source === source)
            {
                source.value = content;
                view.dirty = true;
                preview(view);
            }
        }
        catch (error)
        {
            Report(view.feedback, error.message, true);
        }
    });
    return Field(words.file, file);
}

function sourceBox(view)
{
    const box = El(DomTag.Details, classes.detail);
    box.open = view.method === actions.import;
    view.source = El(DomTag.TextArea, classes.code);
    view.source.spellcheck = false;
    view.source.setAttribute(config.ariaLabel, words.draft);
    view.source.addEventListener(DomEvent.Input, () =>
    {
        view.dirty = true;
        view.create.disabled = true;
        view.proposal.replaceChildren();
        Report(view.feedback, words.changedSource);
    });
    box.append(
        El(DomTag.Summary, '', words.draft),
        view.source,
        Button(words.apply, () => preview(view)),
    );
    return box;
}

async function replaceDraft(view, action)
{
    if (view.dirty && !await Modal({ title: words.replace, confirm: words.discard }))
    {
        return false;
    }
    view.dirty = false;
    guarded(view, action);
    return true;
}

function guarded(view, action)
{
    try
    {
        action();
    }
    catch (error)
    {
        Report(view.feedback, error.message, true);
    }
}

function draftForm(view, source)
{
    const { type, method, form } = view;
    view.parent = method === actions.derive
        ? structuredClone(source)
        : null;
    const line = block(classes.tabs);
    const name = source?.name
        ? [source.name, words.copy].join(config.space)
        : '';
    view.name = Input(name);
    view.name.placeholder = words.nameTip;
    view.name.addEventListener(DomEvent.Input, () =>
    {
        view.dirty = true;
        preview(view);
    });
    view.proposal = block(classes.table);
    view.create = Button(words.create, () => create(view), classes.commit);
    view.sourceBox = sourceBox(view);
    line.append(Field(words.name, view.name), view.create);
    form.append(line, view.sourceBox);
    if (method === actions.import)
    {
        form.append(fileInput(view));
    }
    form.append(view.proposal);
    if (method === actions.import)
    {
        view.create.disabled = true;
        return;
    }
    definition(view, source ? Properties(type, source) : BlankFields(type));
}

function chooseSource(view)
{
    const { method, type, form } = view;
    const options = Sources(type, method === actions.template);
    const target = InspectorTarget();
    const initial = options.find(option => option.id === view.selected)
        ?? options.find(option => target?.kind === type.kind && target.id === option.id);
    const selection = method === actions.select;
    const chosen = selection ? initial : initial ?? options[0];
    if (!chosen)
    {
        form.append(message(selection ? words.noSelection : words.noSource));
        return;
    }
    const picker = Select(options.map(row => ({ value: row.id, label: row.label })), chosen.id);
    picker.disabled = selection;
    picker.addEventListener(DomEvent.Change, async () =>
    {
        if (!await replaceDraft(view, () =>
        {
            view.selected = picker.value;
            reset(view);
        }))
        {
            picker.value = chosen.id;
        }
    });
    form.append(Field(method === actions.derive ? words.parent : words.sourceKey, picker));
    draftForm(view, chosen.value);
    view.impact.replaceChildren(ImpactSummary(view, chosen.value.id));
}

function reset(view)
{
    const { method, form } = view;
    Report(view.feedback, '');
    view.impact.replaceChildren();
    view.parent = null;
    view.dirty = false;
    form.replaceChildren(message(words[method]));
    if (method === actions.blank || method === actions.import)
    {
        draftForm(view, null);
        return;
    }
    chooseSource(view);
}

function recordEditor(view)
{
    view.method = actions.blank;
    view.selected = null;
    view.linked = null;
    view.form = block(classes.row);
    view.relationships = block(classes.wrap);
    view.impact = block(classes.wrap);
    const picker = Select(config.choices, view.method);
    picker.addEventListener(DomEvent.Change, async () =>
    {
        if (!await replaceDraft(view, () =>
        {
            view.method = picker.value;
            view.selected = null;
            reset(view);
        }))
        {
            picker.value = view.method;
        }
    });
    view.main.append(
        Field(words.mode, picker),
        view.feedback,
        view.relationships,
        view.form,
        view.impact,
    );
    reset(view);
    DrawLinks(view);
}

function open(view, type)
{
    view.type = type;
    view.reviewing = false;
    view.main.replaceChildren(El(DomTag.Heading3, classes.heading, type.label));
    Report(view.feedback, '');
    if (type.action)
    {
        routed(view);
        return;
    }
    recordEditor(view);
}

function navigation(view)
{
    const query = view.search.value.trim().toLowerCase();
    view.list.replaceChildren();
    for (const [name, title] of Object.entries(config.groups))
    {
        const rows = [...config.types, ...config.routes].filter(row =>
            row.group === name && row.label.toLowerCase().includes(query));
        if (rows.length)
        {
            view.list.append(El(DomTag.Div, classes.caption, title));
        }
        for (const row of rows)
        {
            const style = row === view.type ? classes.current : classes.option;
            view.list.append(Button(row.label, () => replaceDraft(view, () =>
            {
                open(view, row);
                navigation(view);
            }), style));
        }
    }
    if (!view.list.children.length)
    {
        view.list.append(message(words.emptySearch));
    }
}

/** Mounts Studio's creation catalog, live preview and linked-property controls. */
export function MountCreation(root)
{
    const { creation } = docs.ids;
    const view = {
        main: block(classes.main),
        list: block(classes.types),
        feedback: Feedback(),
        search: Input(''),
        cancel: () => Documents().entries.get(creation)?.cancel(),
        changeField(key, value)
        {
            guarded(view, () =>
            {
                const values = ReadFields(view.type, view.source.value);
                view.dirty = true;
                definition(view, { ...values, [key]: value });
            });
        },
        update(change, notice)
        {
            guarded(view, () =>
            {
                change();
                DrawLinks(view);
                Report(view.feedback, notice);
            });
        },
    };
    const target = InspectorTarget();
    root.classList.add(classes.base);
    const rail = block(classes.rail);
    view.search.placeholder = words.search;
    view.search.setAttribute(config.ariaLabel, words.search);
    view.search.addEventListener(DomEvent.Input, () => navigation(view));
    rail.append(view.search, view.list);
    root.append(rail, view.main);
    guarded(view, () => open(view, config.types.find(row => row.kind === target?.kind)
        ?? config.types[0]));
    navigation(view);
    const dispose = OnStudioEvent(StudioEventNames.content, () =>
    {
        if (!view.type.action)
        {
            DrawLinks(view);
            if (view.parent)
            {
                view.impact.replaceChildren(ImpactSummary(view, view.parent.id));
            }
        }
    });
    return {
        dispose,
        canClose: () => CanDiscard(view, view.dirty),
    };
}
