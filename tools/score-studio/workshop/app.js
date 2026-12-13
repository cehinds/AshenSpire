import { DomEvent, DomTag } from '../studio/kit/dom.js';
import { ReadStoredJson, WriteStoredJson } from '../studio/studioEnv.js';
import { Button, El } from './dom.js';
import { DrawLibrary } from './inspector.js';
import {
    AttachComponent,
    GameTransfer,
    LoadPackages,
    OpenSource,
    ReadGame,
    ReadGameFile,
    SavedGames,
} from './projects.js';
import { Workshop } from './workspace.js';
import catalog from './catalog.json' with { type: 'json' };
import config from './workshop.json' with { type: 'json' };

const view = new Workshop();
const { ui } = view;
const { words, classes, shortcuts } = config;
const hosts = new Map();
const newId = () => config.idPrefix + crypto.randomUUID();
const json = project => JSON.stringify(project, null, config.indent);

async function packages(native)
{
    if (!hosts.has(native))
    {
        hosts.set(native, await LoadPackages(native));
    }
    return hosts.get(native);
}

async function openSaved(id)
{
    const native = id === catalog.native.id;
    const host = await packages(native);
    const source = OpenSource(localStorage, id);
    if (source === null && native)
    {
        const project = host.registry.create(id, catalog.native.name, catalog.native.modules);
        view.open(host, project, null);
        return;
    }
    if (source === null)
    {
        throw new Error(words.missing);
    }
    let project;
    try
    {
        project = ReadGame(host, source);
        if (project.id !== id)
        {
            throw new Error(words.changedId);
        }
    }
    catch (error)
    {
        if (!native)
        {
            throw error;
        }
        const defaults = host.registry.create(id, catalog.native.name, catalog.native.modules);
        view.open(host, defaults, source);
        view.recover = true;
        view.buttons();
        view.report([words.recover, error.message].join(config.break), true);
        return;
    }
    view.open(host, project, source);
    if (json(project) !== json(JSON.parse(source)))
    {
        view.upgraded = true;
        view.buttons();
        view.report(words.upgraded);
    }
}

async function create(template)
{
    const host = await packages(false);
    const project = host.registry.create(newId(), template.name, template.modules);
    view.open(host, project, null, template.focus);
}

async function choose(action)
{
    if (!view.canLeave())
    {
        return;
    }
    try
    {
        await action();
    }
    catch (error)
    {
        ui.pickerStatus.textContent = error.message;
    }
}

function card(template, run)
{
    const node = Button('', classes.choice, () => choose(run));
    node.dataset.template = template.id;
    node.append(
        El(DomTag.Span, classes.meta, template.kind),
        El(DomTag.Strong, '', template.name),
        El(DomTag.Span, classes.help, template.description),
    );
    return node;
}

function picker()
{
    ui.pickerStatus.textContent = '';
    ui.duplicate.disabled = !view.document || view.host.native || Boolean(view.issue);
    ui.templates.replaceChildren(...catalog.templates.map(item => card(item, () => create(item))));
    ui.native.replaceChildren();
    ui.nativeTitle.hidden = Boolean(view.bridge?.component);
    if (!view.bridge?.component)
    {
        ui.native.append(card(catalog.native, () => openSaved(catalog.native.id)));
    }
    ui.saved.replaceChildren();
    try
    {
        for (const { id, name } of SavedGames(localStorage))
        {
            ui.saved.append(Button(name, classes.secondary, () => choose(() => openSaved(id))));
        }
    }
    catch
    {
        ui.pickerStatus.textContent = words.storage;
    }
    if (!ui.saved.childElementCount)
    {
        ui.saved.append(El(DomTag.Paragraph, classes.help, words.none));
    }
    ui.picker.showModal();
}

function copy(
    host,
    project,
    focus,
)
{
    project.id = newId();
    view.open(
        host,
        project,
        null,
        focus,
    );
    view.upgraded = true;
    view.buttons();
    view.report(words.imported);
}

async function importFile(file)
{
    if (!file)
    {
        return;
    }
    await choose(async () =>
    {
        const host = await packages(false);
        copy(host, await ReadGameFile(host, file));
    });
    ui.file.value = '';
}

async function addComponent(file)
{
    ui.componentFile.value = '';
    if (!file || view.issue || view.host.native)
    {
        return;
    }
    const original = view.document;
    try
    {
        if (file.size > config.limit)
        {
            throw new Error(words.fileSize);
        }
        const data = JSON.parse(await file.text());
        if (original !== view.document || view.issue)
        {
            return;
        }
        const next = AttachComponent(
            view.host,
            original.read(),
            data,
        );
        view.selected = data.manifest.id;
        ui.filter.value = '';
        view.replace(next, words.componentAdded);
        view.pane(ui.preview);
    }
    catch (error)
    {
        view.report(error.message, true);
    }
}

function exportFile()
{
    const { text, portable } = GameTransfer(view.document.read());
    if (!portable && !window.confirm(words.largeBackup))
    {
        return;
    }
    const link = El(DomTag.Anchor);
    const file = new Blob([text], { type: config.mime });
    link.href = URL.createObjectURL(file);
    link.download = view.draft.id + (portable
        ? config.ext
        : config.backupExt);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), config.buffer);
    view.report(portable
        ? words.exported
        : words.backedUp, !portable);
}

function checkCode()
{
    try
    {
        const project = ReadGame(view.host, ui.editor.value);
        if (project.id !== view.draft.id)
        {
            throw new Error(words.changedId);
        }
        ui.apply.disabled = false;
        ui.diagnosis.textContent = '';
        return project;
    }
    catch (error)
    {
        ui.diagnosis.textContent = error.message;
        ui.apply.disabled = true;
        return null;
    }
}

function play(on)
{
    ui.workbench.classList.toggle(classes.compact, on);
    ui.exit.hidden = !on;
    if (on)
    {
        view.pane(ui.preview);
        ui.exit.focus();
    }
    else
    {
        ui.play.focus();
    }
}

function keys(event)
{
    if (ui.picker.open || ui.code.open)
    {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === shortcuts.save)
        {
            event.preventDefault();
        }
        return;
    }
    if (event.key === shortcuts.escape && !ui.exit.hidden)
    {
        play(false);
        return;
    }
    if (!(event.ctrlKey || event.metaKey))
    {
        return;
    }
    const key = event.key.toLowerCase();
    if (key === shortcuts.save)
    {
        event.preventDefault();
        view.save();
    }
    else if (!event.target.closest(config.selectors.input)
        && [shortcuts.undo, shortcuts.redo].includes(key))
    {
        event.preventDefault();
        view.history(event.shiftKey || key === shortcuts.redo);
    }
}

function wireDensity()
{
    const { key, options } = config.density;
    const saved = ReadStoredJson(key, null);
    for (const { value, label } of options)
    {
        ui.density.add(new Option(label, value, false, saved === value));
    }
    document.documentElement.dataset.density = ui.density.value;
    ui.density.onchange = () =>
    {
        document.documentElement.dataset.density = ui.density.value;
        WriteStoredJson(key, ui.density.value);
    };
}

function wire()
{
    wireDensity();
    ui.projects.onclick = picker;
    ui.done.onclick = () => ui.picker.close();
    ui.importProject.onclick = () => ui.file.click();
    ui.file.onchange = () => importFile(ui.file.files[0]);
    ui.duplicate.onclick = () =>
    {
        const project = view.document.read();
        project.name += words.copy;
        copy(view.host, project);
    };
    ui.addComponent.onclick = () => ui.componentFile.click();
    ui.componentFile.onchange = () => addComponent(ui.componentFile.files[0]);
    ui.download.onclick = exportFile;
    ui.projectName.oninput = () => view.change();
    ui.filter.oninput = () => DrawLibrary(view);
    ui.showModules.onclick = () => view.pane(ui.library);
    ui.showPreview.onclick = () => view.pane(ui.preview);
    ui.showSettings.onclick = () => view.pane(ui.inspector);
    ui.undo.onclick = () => view.history(false);
    ui.redo.onclick = () => view.history(true);
    ui.revert.onclick = () =>
    {
        view.refresh();
        view.report();
    };
    ui.save.onclick = () => view.save();
    ui.restart.onclick = () => view.preview();
    ui.play.onclick = () => play(true);
    ui.exit.onclick = () => play(false);
    ui.source.onclick = () =>
    {
        ui.editor.defaultValue = json(view.draft);
        ui.editor.value = ui.editor.defaultValue;
        checkCode();
        ui.code.showModal();
        ui.editor.focus();
    };
    ui.apply.onclick = () =>
    {
        const project = checkCode();
        if (project)
        {
            view.replace(project, words.updated);
            ui.code.close();
            view.buttons();
        }
    };
    ui.editor.oninput = checkCode;
    ui.cancelCode.onclick = () => view.cancelCode();
    ui.code.addEventListener(DomEvent.Cancel, event =>
    {
        event.preventDefault();
        view.cancelCode();
    });
    if (view.bridge)
    {
        ui.closeWorkshop.hidden = false;
        view.bridge.canClose = () => view.canLeave();
        ui.closeWorkshop.onclick = () => view.bridge.close();
    }
    else
    {
        ui.backToStudio.href = config.studio;
        ui.backToStudio.hidden = false;
    }
    window.addEventListener(DomEvent.KeyDown, keys);
    window.addEventListener(DomEvent.BeforeUnload, event =>
    {
        if (view.dirty)
        {
            event.preventDefault();
        }
    });
}

async function openComponent(text)
{
    const host = await packages(false);
    const project = ReadGame(host, text);
    copy(
        host,
        project,
        project.components[0].manifest.id,
    );
    view.report(words.componentReady);
}

async function start()
{
    wire();
    try
    {
        if (view.bridge?.component)
        {
            await openComponent(view.bridge.component);
            return;
        }
        const requested = catalog.templates.find(item => item.id === view.bridge?.template);
        if (requested)
        {
            await create(requested);
            return;
        }
        const previous = localStorage.getItem(config.active);
        if (previous)
        {
            await openSaved(previous);
            return;
        }
        await create(catalog.templates[0]);
    }
    catch (error)
    {
        try
        {
            await create(catalog.templates[0]);
            view.report(error.message, true);
        }
        catch (failure)
        {
            view.report(failure.message, true);
        }
    }
}

start();
