import settings from './worldStyles.json' with { type: 'json' };
import config from './authoring.json' with { type: 'json' };
import { DomAttr, DomEvent, DomTag } from '../kit/dom.js';
import { El } from './kit/el.js';
import { Button, Field, Group, Input, Select } from './authorControls.js';
import { SceneChoices } from './systems/preferences.js';
import { FillWorldScenes, RebaseWorld, WorldBases } from './worldModel.js';

const { words, appearance, keys } = settings;
const { classes } = config;

function section(view, title, fields, expanded = false)
{
    const group = El(DomTag.Details, classes.group);
    group.open = view.expanded.get(title) ?? expanded;
    group.addEventListener(settings.toggle, () => view.expanded.set(title, group.open));
    const grid = El(DomTag.Div, classes.columns);
    grid.append(...fields);
    group.append(El(DomTag.Summary, '', title), grid);
    return group;
}

function setValue(draft, path, value)
{
    const [key, ...rest] = path;
    if (rest.length)
    {
        draft[key] ??= {};
        setValue(draft[key], rest, value);
        if (!Object.keys(draft[key]).length)
        {
            delete draft[key];
        }
    }
    else if (value === undefined)
    {
        delete draft[key];
    }
    else
    {
        draft[key] = value;
    }
}

function resetButton(view, path, label)
{
    const button = Button(words.reset, () =>
    {
        setValue(view.draft, path, undefined);
        view.render();
        view.controls.get(label)?.focus();
    });
    button.title = words.resetHint + config.space + label;
    button.setAttribute(DomAttr.ariaLabel, button.title);
    button.disabled = path.reduce((current, key) => current?.[key], view.draft) === undefined;
    return button;
}

function control(view, path, label, input)
{
    const inherits = view.draft.original || view.draft.inherits;
    const reset = inherits && path[0] !== keys.name && path[0] !== keys.scenes
        ? resetButton(view, path, label)
        : null;
    view.controls.set(label, input);
    input.addEventListener(DomEvent.Input, () =>
    {
        setValue(view.draft, path, input.value);
        if (reset)
        {
            reset.disabled = false;
        }
        if (path[0] === keys.name)
        {
            view.picker.selectedOptions[0].textContent = input.value;
        }
        view.paint();
    });
    const field = Field(label, input);
    if (!reset)
    {
        return field;
    }
    const row = Group(field, reset);
    row.classList.add(appearance.override);
    return row;
}

function sceneControl(view, key, label)
{
    const draft = view.draft;
    const choices = SceneChoices(settings.choices);
    const inherited = view.parent?.scenes?.[key];
    const source = choices.find(choice => choice.value === inherited);
    const fallback = source
        ? [words.inherit, source.label].join(config.separator)
        : words.base;
    const required = key === settings.previewScene && !draft.original && !draft.inherits;
    const options = required ? [...choices] : [{ label: fallback, value: '' }, ...choices];
    const selected = draft.scenes?.[key] ?? '';
    if (!options.some(choice => choice.value === selected))
    {
        options.push({ label: words.badScene, value: selected });
    }
    const input = Select(options, selected);
    const show = () =>
    {
        view.screen.value = key;
        view.paint();
    };
    input.addEventListener(DomEvent.Focus, show);
    input.addEventListener(DomEvent.Change, () =>
    {
        setValue(draft, [keys.scenes, key], input.value || undefined);
        show();
    });
    const field = Field(label, input);
    view.sceneRows.set(key, field);
    return field;
}

function scenes(view)
{
    view.fill = Button(words.fill, () =>
    {
        FillWorldScenes(view.worlds);
        view.render();
        view.screen.focus();
    });
    view.fill.title = words.fillHint;
    const fields = Object.entries(settings.sceneLabels)
        .map(([key, label]) => sceneControl(view, key, label));
    return section(view, words.scenes, [...fields, view.fill], true);
}

function story(view, world)
{
    const fields = Object.entries(settings.titles)
        .map(([key, label]) => control(view, [key], label, Input(world[key])));
    for (const [key, value] of Object.entries(world.acts))
    {
        const label = words.act + config.space + key;
        fields.push(control(view, [keys.acts, key], label, Input(value)));
    }
    return section(view, words.story, fields, true);
}

function labels(view, world)
{
    return Object.entries(world.nodes).flatMap(([kind, node]) =>
        [settings.name, settings.blurb].map(key =>
        {
            const label = kind + config.space + settings.nodeLabels[key];
            return control(view, [keys.nodes, kind, key], label, Input(node[key]));
        }));
}

function palette(view, world)
{
    const fields = Object.entries(settings.colors).map(([key, label]) =>
    {
        const input = Input(world.palette[key], config.types.color);
        return control(view, [keys.palette, key], label, input);
    });
    return section(view, words.palette, fields);
}

function baseField(view)
{
    const select = Select(WorldBases(view.worlds), view.draft.inherits ?? settings.original);
    view.controls.set(words.baseProfile, select);
    select.addEventListener(DomEvent.Change, () =>
    {
        RebaseWorld(view.worlds, select.value);
        view.render();
        view.controls.get(words.baseProfile).focus();
    });
    return Field(words.baseProfile, select);
}

/** Bind the visible values to sparse overrides in the active profile. */
export function WorldFields(view, world)
{
    const style = Object.entries(settings.options).map(([key, spec]) =>
        control(view, [key], spec.label, Select(spec.choices, world[key])));
    return [
        ...(view.draft.inherits || view.draft.original ? [baseField(view)] : []),
        scenes(view),
        section(view, words.appearance, style),
        palette(view, world),
        story(view, world),
        section(view, words.routes, labels(view, world)),
    ];
}
