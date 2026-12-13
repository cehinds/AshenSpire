import { DomAttr, DomEvent, DomTag, InputType } from '../../kit/dom.js';
import { Button, Feedback, Report } from '../authorControls.js';
import { El } from '../kit/el.js';
import { DraftDocument } from '../systems/document.js';
import { OpenWorkshop } from '../../../workshop/bridge.js';
import { LoadPackages } from '../../../workshop/projects.js';
import { CompileComponent } from './model.js';
import { ComponentArchive } from './archive.js';
import { DrawLibrary } from './library.js';
import { DrawFields } from './fields.js';
import { TestComponent } from './preview.js';
import workshop from '../../../workshop/workshop.json' with { type: 'json' };
import config from './designer.json' with { type: 'json' };

const {
    views,
    words,
    classes,
    initial,
} = config;
const div = style => El(DomTag.Div, style);
const note = text =>
    El(
        DomTag.Paragraph,
        classes.hint,
        text,
    );
const pretty = data =>
    JSON.stringify(
        data,
        null,
        workshop.indent,
    );

function download(name, blob)
{
    const link = El(DomTag.Anchor);
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), config.releaseDelay);
}

function save(view)
{
    try
    {
        const text = view.pending ?? pretty(view.doc.read());
        globalThis.localStorage.setItem(config.storage, text);
        view.unsaved = false;
    }
    catch
    {
        view.unsaved = true;
    }
}

function restore(view)
{
    let text;
    try
    {
        text = globalThis.localStorage.getItem(config.storage);
    }
    catch
    {
        view.unsaved = true;
        return;
    }
    if (!text)
    {
        return;
    }
    try
    {
        const data = JSON.parse(text);
        CompileComponent(data, view.installed);
        view.doc = new DraftDocument(data);
    }
    catch
    {
        view.pending = text;
        view.mode = views.schema;
    }
}

function sync(view)
{
    const pending = view.pending !== null;
    view.undo.disabled = pending || !view.doc.canUndo;
    view.redo.disabled = pending || !view.doc.canRedo;
    view.create.disabled = pending;
    view.example.disabled = pending;
    view.open.disabled = pending;
    view.archive.disabled = pending || !view.ready;
    view.play.disabled = view.archive.disabled;
    for (const [mode, tab] of view.tabs)
    {
        tab.setAttribute(DomAttr.ariaPressed, mode === view.mode);
        tab.disabled = pending && !view.ready && mode !== views.schema;
    }
    if (view.mode === views.schema)
    {
        view.apply.disabled = !pending || !view.ready;
        view.format.disabled = !view.ready;
        view.revert.disabled = !pending;
    }
}

function preview(view)
{
    view.cleanup?.();
    view.cleanup = null;
    view.ready = null;
    try
    {
        const data = view.pending === null
            ? view.doc.read()
            : JSON.parse(view.pending);
        const ready = CompileComponent(data, view.installed);
        view.cleanup = TestComponent(view.preview, ready);
        view.ready = ready;
        const message = view.unsaved
            ? words.storage
            : words.ready;
        Report(
            view.status,
            view.pending !== null
                ? words.pending
                : message,
            view.unsaved,
        );
    }
    catch (error)
    {
        view.preview.replaceChildren(note(error.message));
        Report(
            view.status,
            error.message,
            true,
        );
    }
    sync(view);
}

function accept(
    view,
    next,
    redraw = true,
)
{
    view.doc.replace(next);
    view.pending = null;
    save(view);
    if (redraw)
    {
        view.draw();
    }
    else
    {
        preview(view);
    }
}

function applyCode(view, mode = views.design)
{
    if (view.ready && view.pending !== null)
    {
        const next = JSON.parse(view.pending);
        view.selected = 0;
        view.mode = mode;
        view.accept(next);
    }
}

function schema(view)
{
    const area = El(DomTag.TextArea, classes.code);
    area.spellcheck = false;
    area.value = view.pending ?? pretty(view.doc.read());
    area.setAttribute(DomAttr.ariaLabel, words.code);
    area.addEventListener(DomEvent.Input, () =>
    {
        view.pending = area.value === pretty(view.doc.read())
            ? null
            : area.value;
        save(view);
        preview(view);
    });
    const actions = div(classes.inline);
    view.apply = Button(words.apply, () => applyCode(view));
    view.format = Button(words.format, () =>
    {
        area.value = pretty(JSON.parse(area.value));
        area.dispatchEvent(new Event(DomEvent.Input));
        area.focus();
    });
    view.revert = Button(words.revert, () =>
    {
        view.pending = null;
        save(view);
        view.draw();
    });
    actions.append(
        view.apply,
        view.format,
        view.revert,
    );
    view.editor.append(
        actions,
        note(words.onlyData),
        area,
    );
}

function testReport(view)
{
    const heading = El(
        DomTag.Heading4,
        classes.title,
        words.testResult,
    );
    view.editor.append(heading);
    if (!view.ready)
    {
        view.editor.append(note(view.status.textContent));
        return;
    }
    const { compiled } = view.ready;
    view.editor.append(note(words.success));
    for (const { module, settings } of compiled.entries)
    {
        const {
            id,
            label,
            version,
        } = module.manifest;
        const name = [label, id + config.version + version].join(config.separator);
        view.editor.append(
            El(
                DomTag.Strong,
                classes.title,
                name,
            ),
            El(
                DomTag.Pre,
                classes.summary,
                pretty(settings),
            ),
        );
    }
    view.editor.append(note(words.launchHint), note(words.saveHint));
}

function render(view)
{
    const top = view.mode === view.lastMode
        ? view.editor.scrollTop
        : 0;
    view.lastMode = view.mode;
    view.editor.replaceChildren();
    if (view.mode === views.schema)
    {
        schema(view);
    }
    else if (view.mode === views.design)
    {
        const data = view.doc.read();
        view.selected = Math.max(0, Math.min(view.selected, data.manifest.fields.length - 1));
        DrawFields(view, data);
    }
    preview(view);
    if (view.mode === views.library)
    {
        DrawLibrary(view);
    }
    if (view.mode === views.test)
    {
        testReport(view);
    }
    view.editor.scrollTop = top;
}

function step(view, redo)
{
    if (redo)
    {
        view.doc.redo();
    }
    else
    {
        view.doc.undo();
    }
    save(view);
    view.draw();
}

function newDocument(view, sample)
{
    view.selected = 0;
    view.mode = views.design;
    view.accept(structuredClone(sample));
}

function openFile(view)
{
    const input = El(DomTag.Input);
    input.type = InputType.file;
    input.accept = config.fileAccept;
    input.addEventListener(DomEvent.Change, async () =>
    {
        try
        {
            const file = input.files[0];
            if (!file || file.size > workshop.limit)
            {
                throw new Error(words.oversize);
            }
            const text = await file.text();
            if (!view.closed)
            {
                view.mode = views.schema;
                view.pending = text;
                save(view);
                view.draw();
            }
        }
        catch (error)
        {
            Report(
                view.status,
                error.message,
                true,
            );
        }
    });
    input.click();
}

function exportFile(view, zip)
{
    try
    {
        const data = view.doc.read();
        const paths = config.package;
        if (zip)
        {
            const blob = ComponentArchive(data, view.installed);
            download(data.manifest.id + paths.archive, blob);
            Report(view.status, words.exported);
        }
        else
        {
            const text = view.pending ?? pretty(data);
            const blob = new Blob([text], { type: workshop.mime });
            download(paths.file, blob);
            view.unsaved = false;
        }
    }
    catch (error)
    {
        Report(
            view.status,
            error.message,
            true,
        );
    }
}

function navigation(view)
{
    const tabs = div(classes.tabs);
    for (const mode of Object.values(views))
    {
        const tab = Button(
            mode,
            () =>
            {
                if (view.pending !== null && mode !== views.schema)
                {
                    applyCode(view, mode);
                    return;
                }
                view.mode = mode;
                view.draw();
            },
            classes.field,
        );
        view.tabs.set(mode, tab);
        tabs.append(tab);
    }
    return tabs;
}

function launch(view)
{
    try
    {
        OpenWorkshop(
            null,
            undefined,
            undefined,
            JSON.stringify(view.ready.draft),
        );
    }
    catch (error)
    {
        Report(
            view.status,
            error.message,
            true,
        );
    }
}

function toolbar(view)
{
    const tools = div(classes.toolbar);
    view.undo = Button(words.undo, () => step(view, false));
    view.redo = Button(words.redo, () => step(view, true));
    view.archive = Button(words.export, () => exportFile(view, true));
    view.play = Button(
        words.play,
        () => launch(view),
        classes.selected,
    );
    view.play.title = words.launchHint;
    view.archive.title = words.saveHint;
    view.create = Button(words.new, () => newDocument(view, config.blank));
    view.example = Button(words.reset, () => newDocument(view, config.initial));
    view.open = Button(words.import, () => openFile(view));
    tools.append(
        view.create,
        view.example,
        view.undo,
        view.redo,
        view.open,
        Button(words.download, () => exportFile(view, false)),
        view.archive,
        view.play,
    );
    return tools;
}

async function initialize(view, root)
{
    try
    {
        view.installed = await LoadPackages();
        if (view.closed)
        {
            return;
        }
        restore(view);
        const shell = div(classes.shell);
        const layout = div(classes.layout);
        layout.append(view.editor, view.preview);
        shell.append(
            navigation(view),
            toolbar(view),
            view.status,
            layout,
        );
        root.replaceChildren(shell);
        view.draw();
    }
    catch (error)
    {
        root.replaceChildren(note(words.broken), note(error.message));
    }
}

/**
 * Mounts an isolated Workshop designer and inspector. No user script is evaluated.
 * @param {HTMLElement} root Studio document slot.
 * @returns {object} Initialization, close protection and disposal hooks.
 */
export function MountExtensions(root)
{
    const view = {
        doc: new DraftDocument(initial),
        editor: div(classes.editor),
        preview: div(classes.preview),
        tabs: new Map(),
        selected: 0,
        type: config.keys.integer,
        mode: views.design,
        status: Feedback(),
        pending: null,
    };
    view.accept = (data, redraw) =>
        accept(
            view,
            data,
            redraw,
        );
    view.draw = () => render(view);
    return {
        ready: initialize(view, root),
        canClose: () => !view.unsaved || globalThis.confirm(words.closeUnsafe),
        dispose()
        {
            view.closed = true;
            view.cleanup?.();
            root.replaceChildren();
        },
    };
}
