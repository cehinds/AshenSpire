import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import config from './component.json' with { type: 'json' };

const {
    types,
    classes,
    words,
    style,
} = config;

function display(field, value)
{
    if (field.type === types.toggle)
    {
        return value
            ? words.on
            : words.off;
    }
    if (field.type === types.choice)
    {
        return field.options.find(option => option.value === value)?.label ?? value;
    }
    return field.type === types.json
        ? JSON.stringify(value)
        : String(value);
}

function cell(field, value)
{
    const row = El(DomTag.Div, classes.item);
    row.append(El(
        DomTag.Span,
        classes.label,
        field.label,
    ));
    if (field.type === types.color)
    {
        const swatch = El(DomTag.Span, classes.swatch);
        swatch.style.setProperty(style.tone, value);
        row.append(swatch);
    }
    row.append(El(
        DomTag.Strong,
        classes.value,
        display(field, value),
    ));
    return row;
}

function bounded(field, value)
{
    const lower = field.min ?? Number.MIN_SAFE_INTEGER;
    const upper = field.max ?? Number.MAX_SAFE_INTEGER;
    return Math.min(upper, Math.max(lower, value));
}

function actions(view, field)
{
    const {
        appearance,
        panel,
        state,
        report,
        refresh,
    } = view;
    const controls = El(DomTag.Div, classes.actions);
    const trigger = El(
        DomTag.Button,
        classes.button,
        appearance.button,
    );
    const reset = El(
        DomTag.Button,
        classes.button,
        words.reset,
    );
    const change = value =>
    {
        state[field.id] = bounded(field, value);
        refresh();
        trigger.disabled = bounded(field, state[field.id] + appearance.step) === state[field.id];
        reset.disabled = state[field.id] === view.start[field.id];
    };
    const operate = value =>
    {
        change(value);
        report([field.label, state[field.id]].join(words.colon));
    };
    trigger.addEventListener(DomEvent.Click, () => operate(state[field.id] + appearance.step));
    reset.addEventListener(DomEvent.Click, () => operate(view.start[field.id]));
    controls.append(trigger, reset);
    panel.append(controls);
    change(state[field.id]);
}

function addHeading(
    panel,
    manifest,
    grid,
)
{
    panel.append(
        El(
            DomTag.Heading3,
            classes.heading,
            manifest.label,
        ),
        El(
            DomTag.Paragraph,
            classes.description,
            manifest.description,
        ),
        grid,
    );
}

function mount({ manifest, appearance }, {
    root,
    settings,
    report,
})
{
    const panel = El(DomTag.Section, classes.card);
    panel.style.setProperty(style.accent, appearance.accent);
    panel.style.setProperty(style.columns, appearance.columns);
    const grid = El(DomTag.Div, classes.content);
    const state = structuredClone(settings);
    addHeading(
        panel,
        manifest,
        grid,
    );
    const refresh = () =>
        grid.replaceChildren(...manifest.fields.map(field => cell(field, state[field.id])));
    const field = manifest.fields.find(item => item.id === appearance.target);
    if (field)
    {
        actions({
            appearance,
            panel,
            state,
            report,
            refresh,
            start: settings,
        }, field);
    }
    else
    {
        refresh();
    }
    root.append(panel);
    return () => panel.remove();
}

/**
 * Creates a Workshop package from plain data using the same renderer as the Studio preview.
 * @param {object} definition A designer-validated manifest and presentation.
 * @returns {object} Trusted package with isolated, disposable scene state.
 */
export function ComponentPackage(definition)
{
    const data = structuredClone(definition);
    return {
        manifest: data.manifest,
        mount: context => mount(data, context),
    };
}
