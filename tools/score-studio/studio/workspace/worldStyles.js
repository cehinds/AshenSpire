import surfaces from './documents/documents.json' with { type: 'json' };
import settings from './worldStyles.json' with { type: 'json' };
import config from './authoring.json' with { type: 'json' };
import routes from '../../contentEditor/contentApi.json' with { type: 'json' };
import { ContentApi } from '../../contentEditor/contentApi.js';
import { DomEvent, DomTag } from '../kit/dom.js';
import { El } from './kit/el.js';
import { CustomModal, Modal } from './kit/modal.js';
import { Button, CanDiscard, Field, Feedback, Group, Report, Select } from './authorControls.js';
import { InitialScene } from './systems/preferences.js';
import { WorldFields } from './worldFields.js';
import {
    ContrastReport,
    DuplicateWorld,
    EffectiveWorld,
    OriginalWorld,
    ReadWorlds,
    SaveWorlds,
    SceneSource,
    WorldProblems,
} from './worldModel.js';

const { classes } = config;
const { words, original, appearance } = settings;

function changed(view)
{
    return JSON.stringify(view.worlds) !== view.initial;
}

function check(view)
{
    const issues = WorldProblems(view.worlds);
    const dirty = changed(view);
    const pending = dirty || view.stale;
    view.save.disabled = !pending || Boolean(issues.length) || view.busy;
    view.reset.disabled = !dirty;
    view.live.disabled = pending || view.busy;
    view.live.title = pending ? words.savedHint : words.screenHint;
    const status = dirty ? config.words.changed : words.active;
    const stale = view.stale && !dirty;
    Report(view.status, issues.join(config.line) || (stale ? settings.stale : status),
        Boolean(issues.length) || stale);
}

function selectedScreen(view)
{
    return settings.screenChoices.find(option => option.value === view.screen.value)
        ?? settings.screenChoices[0];
}

function previewScene(view, world)
{
    const { scene, label } = selectedScreen(view);
    const art = world?.scenes[scene];
    const choice = settings.choices.find(option => option.value === art);
    const image = choice?.value ?? settings.previewArt;
    view.art.hidden = !choice && scene !== settings.previewScene;
    if (!view.art.hidden && view.art.getAttribute(settings.source) !== image)
    {
        view.art.src = image;
    }
    const caption = [label, choice?.label ?? words.base];
    view.art.alt = caption.join(config.separator);
    view.source.textContent = choice
        ? [choice.label, SceneSource(view.worlds, scene)].join(config.separator)
        : words.noArt;
    for (const [key, row] of view.sceneRows)
    {
        row.classList.toggle(appearance.selection, key === scene);
    }
    if (view.fill && world)
    {
        view.fill.disabled = Object.keys(settings.sceneLabels).every(key => world.scenes[key]);
    }
}

function showContrast(view, world)
{
    if (!world)
    {
        view.ratio.textContent = words.originalHint;
        return;
    }
    const rows = ContrastReport(world.palette).map(pair =>
    {
        const color = pair.pass ? classes.hint : classes.error;
        const line = El(DomTag.Div, color);
        const ratio = pair.ratio + words.ratio;
        line.append(El(DomTag.Span, '', pair.label), El(DomTag.Strong, '', ratio));
        return line;
    });
    view.ratio.replaceChildren(El(DomTag.Strong, '', words.contrast), ...rows);
}

function paint(view)
{
    const world = EffectiveWorld(view.worlds, view.original);
    previewScene(view, world);
    view.caption.textContent = world?.subtitle ?? view.original.subtitle;
    view.message.textContent = world?.tagline ?? view.original.tagline;
    view.preview.dataset.worldFont = world?.font ?? '';
    view.preview.dataset.worldLight = world?.light ?? '';
    view.preview.dataset.worldMenu = world?.menu ?? '';
    for (const [key, value] of Object.entries(world?.palette ?? view.original.palette))
    {
        if (Object.hasOwn(settings.colors, key))
        {
            view.preview.style.setProperty(key, value);
        }
    }
    showContrast(view, world);
    check(view);
}

function duplicateButton(view, linked)
{
    const button = Button(linked ? words.linked : words.copy, () =>
    {
        DuplicateWorld(view.worlds, linked);
        render(view);
        view.controls.get(settings.titles.name)?.focus();
    });
    button.title = linked ? words.linkedHint : words.plainHint;
    button.disabled = linked && !view.draft;
    return button;
}

function profilePicker(view)
{
    const { profiles, active } = view.worlds;
    const options = Object.entries(profiles).map(([value, world]) => ({ value, label: world?.name ?? value }));
    const picker = Select([{ value: original, label: words.original }, ...options], active);
    picker.addEventListener(DomEvent.Change, () =>
    {
        view.worlds.active = picker.value;
        render(view);
        view.picker.focus();
    });
    return picker;
}

function render(view)
{
    const { profiles, active } = view.worlds;
    view.draft = profiles[active];
    view.picker = profilePicker(view);
    view.tools.replaceChildren(
        Field(words.profile, view.picker),
        Button(surfaces.words.profiles, async () => (await import('./documents/profiles.js')).OpenPresets()),
        duplicateButton(view, false),
        duplicateButton(view, true),
        view.reset,
    );
    view.controls.clear();
    view.sceneRows.clear();
    view.preview.removeAttribute(settings.style);
    const world = EffectiveWorld(view.worlds, view.original);
    const parent = view.draft?.inherits;
    view.parent = parent
        ? EffectiveWorld({ profiles, active: parent }, view.original)
        : null;
    const source = parent ? view.parent?.name : words.original;
    const header = parent || view.draft?.original
        ? [words.inherited, source].join(config.space)
        : words.independent;
    view.profileType.textContent = world ? header : words.originalOnly;
    view.body.replaceChildren(view.profileType, ...(world ? WorldFields(view, world) : []));
    paint(view);
}

/** Check real assets before the write so missing art cannot replace a good build. */
async function checkAssets(worlds)
{
    const paths = Object.values(worlds.profiles).flatMap(world => Object.values(world.scenes ?? {}));
    const missing = [];
    await Promise.all([...new Set(paths)].map(async path =>
    {
        const image = new Image();
        image.src = path;
        try
        {
            await image.decode();
        }
        catch
        {
            missing.push(settings.choices.find(choice => choice.value === path)?.label ?? path);
        }
    }));
    if (missing.length)
    {
        throw new Error([words.libraryError, ...missing].join(config.separator));
    }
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
        await checkAssets(view.worlds);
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

function showGame(view)
{
    const screen = selectedScreen(view);
    const title = [words.game, screen.label].join(config.separator);
    return CustomModal({
        title,
        confirm: config.words.close,
        cancelLabel: '',
        fill(box)
        {
            box.classList.add(classes.shell);
            const frame = El(settings.gameTag, settings.previewClass);
            frame.title = title;
            frame.src = settings.gamePath + screen.shot;
            const viewport = Select(settings.viewports);
            viewport.addEventListener(DomEvent.Change, () =>
            {
                frame.dataset.view = viewport.value;
            });
            box.append(Field(words.viewport, viewport), frame);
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
    view.screen.addEventListener(DomEvent.Change, () => paint(view));
    side.append(
        Field(words.screen, view.screen),
        view.preview,
        view.source,
        view.live,
        view.ratio,
    );
    const split = El(DomTag.Div, classes.split);
    split.append(view.body, side);
    view.editor.append(view.tools, split);
    view.reset = Button(words.restore, () =>
    {
        view.worlds = JSON.parse(view.initial);
        render(view);
    });
    box.classList.add(classes.shell, settings.shell);
    box.append(view.editor);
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
        original: OriginalWorld(base),
        screen: Select(settings.screenChoices, InitialScene(settings.previewScene)),
        controls: new Map(),
        expanded: new Map(),
        sceneRows: new Map(),
        paint: () => paint(view),
        render: () => render(view),
        source: El(DomTag.Div, appearance.source),
        profileType: El(DomTag.Div, classes.hint),
        status: Feedback(),
        tools: Group(),
        editor: El(DomTag.Div, classes.body),
        body: El(DomTag.Div, classes.body),
        preview: El(DomTag.Div, classes.preview),
        art: El(DomTag.Image, classes.art),
        caption: El(DomTag.Span),
        message: El(DomTag.Span),
        ratio: El(DomTag.Div, appearance.contrast),
        save: Button(words.save, () => save(view), classes.primary),
        live: Button(words.live, () => showGame(view)),
    };
    layout(view, box);
    return {
        read: () => null,
        actions: view.save,
        feedback: view.status,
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
            documentKey: surfaces.ids.world,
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
