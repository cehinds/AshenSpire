import config from './inspectorDesigner.json' with { type: 'json' };
import tools from './propertyBar.json' with { type: 'json' };
import { AddPropertyTools } from './propertyBar.js';
import layout from '../config/propertyLayout.json' with { type: 'json' };
import { DomAttr, DomEvent, DomTag, KeyName } from '../../kit/dom.js';
import { Button, Feedback, Input, Report, Select } from '../authorControls.js';
import { El } from '../kit/el.js';
import { CopyToClipboard } from '../hosted/outputClipboard.js';
import { WorkspaceToast } from '../kit/toast.js';
import { InspectorSchema, ReadInspector } from './designerSchema.js';
import { DesignRows } from './designerRows.js';
import {
    CreateDesign,
    DesignProblem,
    InspectorMode,
    LibraryFor,
    SetInspectorMode,
} from './designerModel.js';

const { words, classes } = config;
let active;

/** The current editor supplies display actions only for the fields it owns. */
export function ActiveDesigner()
{
    return active;
}

function revision(view, load)
{
    try
    {
        view.draft = ReadInspector(view.context, load());
        view.expanded = null;
        view.render();
        Report(view.feedback, words.activated);
    }
    catch (error)
    {
        Report(view.feedback, error.message, true);
    }
}

function jsonPanel(view)
{
    const details = El(DomTag.Details, classes.scope);
    const source = El(DomTag.TextArea, classes.source);
    source.spellcheck = false;
    source.setAttribute(DomAttr.ariaLabel, words.schema);
    const refresh = () => source.value = JSON.stringify(view.draft, null, config.jsonSpaces);
    const actions = El(DomTag.Div, classes.actions);
    actions.append(
        Button(words.schemaNew, () =>
        {
            source.value = JSON.stringify(InspectorSchema(view.context), null, config.jsonSpaces);
            Report(view.feedback, words.schemaLoaded);
            source.focus();
        }, classes.button),
        Button(words.refresh, refresh, classes.button),
        Button(words.export, async () =>
        {
            const text = JSON.stringify(view.draft, null, config.jsonSpaces);
            const copied = await CopyToClipboard(text).catch(() => false);
            Report(view.feedback, copied ? words.copiedLayout : words.copyFailed, !copied);
        }, classes.button),
        Button(words.import, () => revision(view, () => JSON.parse(source.value)), classes.button),
    );
    details.append(
        El(DomTag.Summary, '', words.schema),
        El(DomTag.Div, classes.note, words.schemaHint),
        actions,
        source,
    );
    details.addEventListener(DomEvent.Toggle, () =>
    {
        if (details.open && !source.value)
        {
            refresh();
        }
    });
    return details;
}

function templateControls(view, root)
{
    const choices = view.library.map(entry => ({ label: entry.name, value: entry.name }));
    const select = Select(choices, choices[0]?.value);
    select.setAttribute(DomAttr.ariaLabel, words.reusable);
    const selected = () => view.library.find(entry => entry.name === select.value);
    const load = Button(words.load, () => revision(view, () => selected().design), classes.button);
    const remove = Button(words.delete, () =>
    {
        view.library = view.library.filter(entry => entry !== selected());
        templateControls(view, root);
        Report(view.feedback, words.deletePending);
    }, classes.button);
    remove.title = words.deleteTip;
    load.disabled = remove.disabled = !choices.length;
    const name = Input('');
    name.placeholder = words.name;
    name.setAttribute(DomAttr.ariaLabel, words.name);
    const copy = Button(words.saveAs, () =>
    {
        const title = name.value.trim();
        const problem = DesignProblem(view.draft, view.context);
        const exists = view.library.some(entry => entry.name.toLowerCase() === title.toLowerCase());
        if (problem || !title || exists)
        {
            Report(view.feedback, problem || words.duplicate, true);
            return;
        }
        view.library.unshift({ name: title, design: structuredClone(view.draft) });
        templateControls(view, root);
        Report(view.feedback, words.templateSaved);
    }, classes.button);
    const saveBar = El(DomTag.Div, classes.actions);
    const loadBar = El(DomTag.Div, classes.actions);
    saveBar.append(name, copy);
    loadBar.append(select, load, remove);
    root.replaceChildren(
        El(DomTag.Summary, '', words.reusable),
        El(DomTag.Div, classes.note, words.copyUsage),
        saveBar,
        loadBar,
    );
}

function editor(context, close, commit, expanded)
{
    const panel = El(DomTag.Div, classes.layout);
    const canvas = El(DomTag.Div);
    const view = {
        context,
        panel,
        expanded,
        feedback: Feedback(),
        library: LibraryFor(context.kind),
        draft: CreateDesign(context),
        render: () => canvas.replaceChildren(DesignRows(view)),
    };
    const actions = El(DomTag.Div, classes.actions);
    const library = El(DomTag.Details, classes.scope);
    templateControls(view, library);
    const save = Button(words.save, () =>
    {
        const problem = DesignProblem(view.draft, context);
        if (problem)
        {
            Report(view.feedback, problem, true);
            return;
        }
        close();
        commit(view.draft, view.library, view.reset);
    }, classes.primary);
    const reset = Button(words.reset, () =>
    {
        view.draft = CreateDesign(context, true);
        view.expanded = null;
        view.reset = true;
        Report(view.feedback, '');
        view.render();
    }, classes.button);
    actions.append(save, Button(words.cancel, close, classes.button), reset);
    const header = El(DomTag.Div, classes.head);
    header.append(actions, view.feedback);
    panel.append(
        header,
        El(DomTag.Div, classes.note, words.helper),
        library,
        canvas,
        jsonPanel(view),
    );
    view.render();
    panel.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.key === KeyName.Escape)
        {
            event.preventDefault();
            event.stopPropagation();
            close();
        }
    });
    return panel;
}

/** Mounts the shared mode control and a cancellable layout editor inside Properties. */
export function MountDesigner(body, context, actions)
{
    const bar = El(DomTag.Div, classes.bar);
    const current = InspectorMode();
    const modes = Select(config.modes, current);
    modes.setAttribute(DomAttr.ariaLabel, words.mode);
    modes.title = words.global;
    modes.addEventListener(DomEvent.Change, () =>
    {
        if (!SetInspectorMode(modes.value))
        {
            WorkspaceToast(layout.words.unsaved, null);
        }
        actions.redraw();
    });
    let panel;
    let offset;
    let expanded;
    function close()
    {
        panel?.remove();
        panel = null;
        body.classList.remove(classes.open);
        const scroller = body.closest(tools.selectors.scroll) ?? body;
        scroller.scrollTop = offset;
        customize.textContent = words.custom;
        modes.disabled = precise.disabled = false;
        customize.focus();
    }
    const customize = Button(words.custom, () =>
    {
        if (panel)
        {
            close();
            return;
        }
        const scroller = body.closest(tools.selectors.scroll) ?? body;
        offset = scroller.scrollTop;
        modes.disabled = precise.disabled = true;
        customize.textContent = words.exit;
        panel = editor(context, close, actions.commit, expanded);
        body.classList.add(classes.open);
        body.prepend(panel);
        scroller.scrollTop = 0;
        if (expanded)
        {
            const edit = panel.querySelector(config.selectors.propertyForm);
            edit?.scrollIntoView?.(config.focus);
            edit?.querySelector(config.selectors.input)?.focus();
            expanded = null;
        }
        else
        {
            panel.querySelector(config.selectors.save)?.focus();
        }
    }, classes.button);
    const precise = Button(words.detailsIcon, actions.precise, classes.button);
    precise.title = words.details;
    precise.setAttribute(DomAttr.ariaLabel, words.details);
    bar.append(modes, customize, precise);
    body.before(bar);
    AddPropertyTools(
        body,
        bar,
        context.workspace,
    );
    active = {
        has: id => !panel && bar.isConnected
            && context.groups[layout.scopes.fields]?.some(row => row.id === id),
        edit(id)
        {
            expanded = id;
            customize.click();
        },
        pin(id)
        {
            const draft = CreateDesign(context);
            const field = draft.groups[layout.scopes.fields].find(entry => entry.id === id);
            field.favorite = !field.favorite;
            actions.commit(draft, LibraryFor(context.kind), false);
        },
    };
}
