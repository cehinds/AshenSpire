import settings from './worldStyles.json' with { type: 'json' };
import config from './authoring.json' with { type: 'json' };
import routes from '../../contentEditor/contentApi.json' with { type: 'json' };
import { ContentApi } from '../../contentEditor/contentApi.js';
import { DomEvent, DomTag } from '../kit/dom.js';
import { El } from './kit/el.js';
import { CustomModal, Modal } from './kit/modal.js';
import { Button, CanDiscard, Field, Feedback, Group, Input, Report, Select } from './authorControls.js';
import {
    DuplicateWorld,
    ReadWorlds,
    SaveWorlds,
    WorldContrast,
    WorldProblems,
} from './worldModel.js';

const { classes } = config;
const { words, original } = settings;

function changed(view)
{
    return JSON.stringify(view.worlds) !== view.initial;
}

function check(view)
{
    const issues = WorldProblems(view.worlds);
    const pending = changed(view) || view.stale;
    view.save.disabled = !pending || Boolean(issues.length) || view.busy;
    view.reset.disabled = !changed(view);
    view.live.disabled = pending || view.busy;
    const status = changed(view) ? config.words.changed : words.active;
    const stale = view.stale && !changed(view);
    Report(view.status, issues.join(config.line) || (stale ? settings.stale : status),
        Boolean(issues.length) || stale);
}

function paint(view)
{
    const world = view.worlds.profiles[view.worlds.active];
    const art = world?.scenes[view.scene] ?? settings.previewArt;
    if (view.art.getAttribute(settings.source) !== art)
    {
        view.art.src = art;
    }
    view.caption.textContent = world?.subtitle ?? words.original;
    view.message.textContent = world?.tagline ?? '';
    for (const [key, value] of Object.entries(world?.palette ?? {}))
    {
        view.preview.style.setProperty(key, value);
    }
    view.ratio.textContent = world
        ? words.contrast + config.space + WorldContrast(world.palette)
        : words.originalHint;
    check(view);
}

function control(view, data, key, label, input)
{
    input.addEventListener(DomEvent.Input, () =>
    {
        data[key] = input.value;
        if (data === view.worlds.profiles[view.worlds.active])
        {
            view.picker.selectedOptions[0].textContent = data.name;
        }
        paint(view);
    });
    return Field(label, input);
}

function section(title, fields, opened = false)
{
    const group = El(DomTag.Details, classes.group);
    group.open = opened;
    const grid = El(DomTag.Div, classes.columns);
    grid.append(...fields);
    group.append(El(DomTag.Summary, '', title), grid);
    return group;
}

function sceneControls(view, world)
{
    return Object.entries(settings.sceneLabels).map(([key, label]) =>
    {
        const input = Select(settings.choices, world.scenes[key]);
        const show = () =>
        {
            view.scene = key;
            paint(view);
        };
        input.addEventListener(DomEvent.Focus, show);
        input.addEventListener(DomEvent.Change, show);
        return control(view, world.scenes, key, label, input);
    });
}

function storyFields(view, world)
{
    const fields = Object.entries(settings.titles)
        .map(([key, label]) => control(view, world, key, label, Input(world[key])));
    for (const [key, value] of Object.entries(world.acts))
    {
        const label = words.act + config.space + key;
        fields.push(control(view, world.acts, key, label, Input(value)));
    }
    return fields;
}

function fields(view, world)
{
    const palette = Object.entries(settings.colors).map(([key, label]) =>
        control(view, world.palette, key, label, Input(world.palette[key], config.types.color)));
    const nodes = Object.entries(world.nodes).flatMap(([kind, node]) => [
        control(view, node, settings.name, kind + config.space + words.label, Input(node.name)),
        control(view, node, settings.blurb, kind + config.space + words.blurb, Input(node.blurb)),
    ]);
    return [
        section(words.scenes, sceneControls(view, world), true),
        section(words.story, storyFields(view, world), true),
        section(words.palette, palette),
        section(words.routes, nodes),
    ];
}

function render(view)
{
    const { profiles, active } = view.worlds;
    const options = Object.entries(profiles).map(([value, world]) => ({ value, label: world.name }));
    const picker = Select([{ value: original, label: words.original }, ...options], active);
    view.picker = picker;
    picker.addEventListener(DomEvent.Change, () =>
    {
        view.worlds.active = picker.value;
        render(view);
        view.picker.focus();
    });
    const duplicate = Button(words.copy, () =>
    {
        DuplicateWorld(view.worlds);
        render(view);
    });
    duplicate.disabled = !profiles[active];
    view.tools.replaceChildren(Field(words.profile, picker), duplicate, view.reset);
    view.scene = settings.previewScene;
    view.preview.removeAttribute(settings.style);
    view.body.replaceChildren(...(profiles[active] ? fields(view, profiles[active]) : []));
    paint(view);
}

async function verifyBuild(worlds)
{
    const module = await import(settings.generated + Date.now());
    const built = module.uiConfig.presentation.uiContent.components.worldStyles;
    if (!built)
    {
        return worlds.active === original;
    }
    return built.active === worlds.active &&
        JSON.stringify(built.profiles) === JSON.stringify(worlds.profiles);
}

async function save(view)
{
    view.busy = true;
    view.editor.inert = true;
    view.save.disabled = true;
    view.close.disabled = true;
    Report(view.status, words.saving);
    try
    {
        const { saved, rebuildError } = await SaveWorlds(view.api, view.base, view.worlds);
        view.base = saved;
        view.stale = true;
        view.initial = JSON.stringify(view.worlds);
        view.reset.disabled = true;
        if (rebuildError)
        {
            throw new Error(rebuildError);
        }
        if (!await verifyBuild(view.worlds))
        {
            throw new Error(settings.stale);
        }
        view.stale = false;
        view.busy = false;
        check(view);
        Report(view.status, words.saved);
    }
    catch (error)
    {
        view.save.disabled = false;
        Report(view.status, error.stale ? words.missing : error.message, true);
    }
    finally
    {
        view.busy = false;
        view.editor.inert = false;
        view.close.disabled = false;
    }
}

function showGame()
{
    return CustomModal({
        title: words.game,
        confirm: config.words.close,
        cancelLabel: '',
        fill(box)
        {
            box.classList.add(classes.shell);
            const frame = El(settings.gameTag, settings.previewClass);
            frame.title = words.game;
            frame.src = settings.gamePath;
            box.append(frame);
            return { read: () => null, focus: button => button.focus() };
        },
    });
}

function layout(view, box)
{
    view.art.alt = words.preview;
    view.art.addEventListener(settings.error, () => Report(view.status, words.artError, true));
    const plaque = El(DomTag.Div, classes.panel);
    plaque.append(El(DomTag.Strong, '', words.title), view.caption, view.message);
    view.preview.append(view.art, plaque);
    const side = El(DomTag.Div, classes.side);
    side.append(view.preview, view.ratio, view.live);
    const split = El(DomTag.Div, classes.split);
    split.append(view.body, side);
    view.editor.append(view.tools, split);
    view.reset = Button(words.restore, () =>
    {
        view.worlds = JSON.parse(view.initial);
        render(view);
    });
    box.classList.add(classes.shell, settings.shell);
    box.append(view.editor, Group(view.save, view.status));
    render(view);
}

function fill(box, api, base, worlds, stale)
{
    const view = {
        api,
        base,
        worlds,
        stale,
        initial: JSON.stringify(worlds),
        status: Feedback(),
        tools: Group(),
        editor: El(DomTag.Div, classes.body),
        body: El(DomTag.Div, classes.body),
        preview: El(DomTag.Div, classes.preview),
        art: El(DomTag.Image, classes.art),
        caption: El(DomTag.Span),
        message: El(DomTag.Span),
        ratio: El(DomTag.Div, classes.hint),
        save: Button(words.save, () => save(view), classes.primary),
        live: Button(words.live, showGame),
    };
    layout(view, box);
    return {
        read: () => null,
        canClose: () => !view.busy && CanDiscard(view, changed(view)),
        focus(button, cancel)
        {
            view.cancel = cancel;
            view.close = button;
            view.picker.focus();
        },
    };
}

export async function OpenWorldStyles()
{
    try
    {
        const api = new ContentApi(routes);
        const base = await api.ReadFile(settings.path);
        const worlds = ReadWorlds(base);
        const stale = !await verifyBuild(worlds);
        await CustomModal({
            title: config.words.world,
            text: words.intro,
            confirm: config.words.close,
            cancelLabel: '',
            fill: box => fill(box, api, base, worlds, stale),
        });
    }
    catch (error)
    {
        await Modal({ title: config.words.world, text: error.message });
    }
}
