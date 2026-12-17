import { DrawInspector } from '../../../workshop/inspector.js';
import { Compile } from '../../../workshop/projects.js';
import { DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import config from './designer.json' with { type: 'json' };

const { words, classes } = config;

function report(view, message)
{
    view.log.textContent = message;
}

function mount(view)
{
    view.cleanup?.();
    view.canvas.replaceChildren();
    if (!view.compiled.modules.has(view.selected))
    {
        report(view, words.disabled);
        return;
    }
    const settings = view.compiled.modules.get(view.selected);
    const scene = {
        root: view.canvas,
        settings: structuredClone(settings),
        report: text => report(view, text),
    };
    view.cleanup = view.entry.mount(scene);
    report(view, words.success);
}

function update(
    view,
    draft,
    redraw = false,
)
{
    try
    {
        view.compiled = Compile(view.host, draft);
        view.draft = draft;
        if (redraw)
        {
            DrawInspector(view);
        }
        mount(view);
        return true;
    }
    catch (error)
    {
        report(view, error.message);
        return false;
    }
}

function change(
    view,
    key,
    value,
    error,
)
{
    if (error)
    {
        report(view, error);
        return false;
    }
    const draft = structuredClone(view.draft);
    const row = draft.modules.find(entry => entry.id === view.selected);
    if (key === undefined)
    {
        row.settings = {};
    }
    else if (value === undefined)
    {
        delete row.settings[key];
    }
    else
    {
        row.settings[key] = value;
    }
    return update(
        view,
        draft,
        value === undefined,
    );
}

function toggle(view, id)
{
    try
    {
        const active = view.compiled.modules.has(id);
        update(
            view,
            view.host.registry.toggle(
                view.draft,
                id,
                !active,
            ),
            true,
        );
    }
    catch (error)
    {
        report(view, error.message);
    }
}

function inspector(ready)
{
    const form = El(DomTag.Div, classes.form);
    const version = El(DomTag.Span, classes.badge);
    const view = {
        ...ready,
        ui: {
            form,
            version,
        },
        selected: ready.entry.manifest.id,
        editors: [],
        canvas: El(DomTag.Div, classes.card),
        log: El(DomTag.Div, classes.message),
        reset: key => change(view, key),
        toggle: id => toggle(view, id),
        change: (...args) => change(view, ...args),
        select: id => report(view, view.host.packages.get(id).manifest.description),
    };
    return view;
}

/**
 * Runs Workshop's actual inspector against a fresh project with isolated trial settings.
 * @param {HTMLElement} root Preview panel.
 * @param {object} ready Compiled component, trusted host, and sample game.
 * @returns {Function} Disposes the scene and all inspector hooks.
 */
export function TestComponent(root, ready)
{
    const view = inspector(ready);
    const { form, version } = view.ui;
    const heading = El(
        DomTag.Heading4,
        classes.title,
        words.inspector,
    );
    heading.append(version);
    root.replaceChildren(
        El(
            DomTag.Heading4,
            classes.title,
            words.preview,
        ),
        view.canvas,
        view.log,
        heading,
        El(
            DomTag.Paragraph,
            classes.hint,
            words.controls,
        ),
        form,
    );
    DrawInspector(view);
    mount(view);
    return () =>
    {
        view.cleanup?.();
        view.editors.splice(0).forEach(dispose => dispose());
    };
}
