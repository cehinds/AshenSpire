import { DraftDocument } from '../studio/workspace/systems/document.js';
import { DomTag } from '../studio/kit/dom.js';
import { Compile, SaveGame } from './projects.js';
import { Button, El, LoadStyles, Parts } from './dom.js';
import { DrawInspector, DrawLibrary } from './inspector.js';
import { Play } from './runtime.js';
import config from './workshop.json' with { type: 'json' };

const { words, classes, attrs } = config;

export class Workshop
{
    ui = Parts();
    editors = [];
    invalid = new Map();
    bridge = window.frameElement?.workshop;
    #dispose;
    #timer;

    get pendingCode()
    {
        const { code, editor } = this.ui;
        return code.open && editor.value !== editor.defaultValue;
    }

    cancelCode()
    {
        if (this.pendingCode && !window.confirm(words.discardCode))
        {
            this.ui.editor.focus();
            return;
        }
        this.ui.code.close();
    }

    get dirty()
    {
        return this.document && (this.pendingCode || this.recover || this.upgraded
            || this.document.dirty || this.invalid.size
            || this.ui.projectName.value !== this.draft.name || this.issue);
    }

    canLeave()
    {
        return !this.dirty || window.confirm(words.confirm);
    }

    report(message = '', error = false)
    {
        const node = this.ui.status;
        node.classList.toggle(classes.error, error);
        node.textContent = message;
    }

    pane(current)
    {
        const ui = this.ui;
        for (const [pane, button] of [
            [ui.library, ui.showModules],
            [ui.preview, ui.showPreview],
            [ui.inspector, ui.showSettings],
        ])
        {
            pane.classList.toggle(classes.selected, current === pane);
            button.setAttribute(attrs.pressed, String(current === pane));
        }
    }

    open(host, project, base, focus)
    {
        const compiled = Compile(host, project);
        LoadStyles(host);
        this.recover = false;
        this.upgraded = false;
        this.host = compiled.host;
        this.compiled = compiled;
        this.base = base;
        this.document = new DraftDocument(project);
        this.selected = focus ?? compiled.scenes[0]?.module.manifest.id ?? host.catalog[0]?.id;
        this.ui.filter.value = '';
        this.ui.duplicate.disabled = host.native;
        this.ui.download.disabled = host.native;
        this.ui.projectName.readOnly = host.native;
        this.ui.previewTitle.textContent = host.native ? words.tools : words.preview;
        this.ui.projectName.value = project.name;
        this.pane(this.ui.preview);
        this.refresh();
        this.ui.picker.close();
        this.report(host.native ? words.saveNative : '');
    }

    refresh()
    {
        this.draft = this.document.read();
        this.ui.projectName.value = this.draft.name;
        this.compiled = Compile(this.host, this.draft);
        this.host = this.compiled.host;
        if (!this.host.packages.has(this.selected))
        {
            this.selected = this.compiled.scenes[0]?.module.manifest.id ?? this.host.catalog[0]?.id;
        }
        this.invalid.clear();
        this.issue = '';
        this.buttons();
        DrawLibrary(this);
        DrawInspector(this);
        this.preview();
    }

    buttons()
    {
        const { ui, document: doc } = this;
        ui.undo.disabled = !doc.canUndo && !this.issue;
        ui.redo.disabled = !doc.canRedo || Boolean(this.issue);
        ui.save.disabled = Boolean(this.issue) || (!this.recover && !this.upgraded && !doc.dirty && this.base !== null);
        ui.download.disabled = this.host.native || Boolean(this.issue);
        ui.addComponent.hidden = this.host.native;
        ui.addComponent.disabled = Boolean(this.issue);
        ui.source.disabled = Boolean(this.issue);
        ui.revert.hidden = !this.issue;
        ui.state.textContent = this.dirty ? words.dirty : this.base === null ? words.draft : words.clean;
        ui.play.disabled = Boolean(this.issue) || !this.compiled.scenes.length;
        ui.restart.disabled = ui.play.disabled;
        ui.play.hidden = this.host.native;
        ui.restart.hidden = this.host.native;
    }

    preview()
    {
        clearTimeout(this.#timer);
        this.#dispose?.();
        this.#dispose = null;
        const { ui, compiled } = this;
        try
        {
            if (this.host.native)
            {
                this.tools();
            }
            else
            {
                this.#dispose = Play(compiled, ui, this.selected, (id, target) => this.select(id, target));
                if (!compiled.scenes.length)
                {
                    this.starters();
                }
            }
        }
        catch (error)
        {
            ui.canvas.replaceChildren(El(DomTag.Paragraph, classes.error, error.message));
            this.report(error.message, true);
        }
    }

    starters()
    {
        const cards = El(DomTag.Div, classes.welcome);
        for (const { manifest, mount } of this.host.packages.values())
        {
            if (!mount)
            {
                continue;
            }
            const card = Button('', classes.choice, () =>
            {
                this.select(manifest.id);
                this.toggle(manifest.id);
                if (this.compiled.modules.has(manifest.id))
                {
                    this.pane(this.ui.preview);
                }
            });
            card.dataset.add = manifest.id;
            card.append(
                El(DomTag.Span, classes.meta, words.addScene),
                El(DomTag.Strong, '', manifest.label),
                El(DomTag.Span, classes.help, manifest.description),
            );
            cards.append(card);
        }
        this.ui.canvas.append(cards);
    }

    tools()
    {
        const { canvas, scenes, readout } = this.ui;
        scenes.replaceChildren();
        readout.textContent = words.saveNative;
        const cards = El(DomTag.Div, classes.welcome);
        for (const { module } of this.compiled.entries)
        {
            const { label, description, command } = module.manifest;
            const row = El(DomTag.Section, classes.entry);
            row.append(El(DomTag.Strong, '', label), El(DomTag.Paragraph, classes.help, description));
            if (this.bridge)
            {
                row.append(Button(words.tool, classes.secondary, () =>
                {
                    if (this.dirty)
                    {
                        this.report(words.saveFirst, true);
                        return;
                    }
                    this.bridge.open(command);
                }));
            }
            cards.append(row);
        }
        if (!cards.childElementCount)
        {
            cards.append(El(DomTag.Paragraph, classes.help, words.allOff));
        }
        if (!this.bridge)
        {
            const link = El(DomTag.Anchor, '', words.studio);
            link.href = config.studio;
            cards.append(link);
        }
        canvas.replaceChildren(cards);
    }

    select(id, target)
    {
        if (this.issue && (id !== this.selected || target !== undefined))
        {
            this.report(this.issue, true);
            return;
        }
        this.pane(this.ui.inspector);
        if (id === this.selected && target === undefined)
        {
            return;
        }
        this.selected = id;
        this.report();
        DrawLibrary(this);
        this.ui.inspector.scrollTop = 0;
        DrawInspector(this, target);
    }

    // Keep invalid text in the controls. History and preview use the last complete snapshot.
    change(field, value, error)
    {
        if (field)
        {
            const row = this.draft.modules.find(item => item.id === this.selected);
            if (error)
            {
                this.invalid.set(field, error);
            }
            else
            {
                this.invalid.delete(field);
                row.settings[field] = structuredClone(value);
            }
        }
        this.draft.name = this.ui.projectName.value;
        try
        {
            if (this.invalid.size)
            {
                throw new Error([...this.invalid.values()].join(config.break));
            }
            if (!this.draft.name.trim())
            {
                throw new Error(words.invalidName);
            }
            const compiled = Compile(this.host, this.draft);
            this.document.replace(this.draft);
            this.compiled = compiled;
            this.issue = '';
            this.report(words.updated);
            clearTimeout(this.#timer);
            this.#timer = setTimeout(() => this.preview(), config.buffer);
        }
        catch (failure)
        {
            this.issue = failure.message;
            this.report(this.issue, true);
        }
        this.buttons();
        return !this.issue;
    }

    replace(project, message)
    {
        Compile(this.host, project);
        this.document.replace(project);
        this.refresh();
        this.report(message);
    }

    toggle(id)
    {
        if (this.issue)
        {
            this.report(this.issue, true);
            return;
        }
        try
        {
            const enabled = !this.compiled.modules.has(id);
            const project = this.host.registry.toggle(this.draft, id, enabled);
            this.replace(project, enabled ? words.dependency : words.removed);
        }
        catch (error)
        {
            this.report(error.message, true);
        }
    }

    reset(field)
    {
        const project = this.document.read();
        const row = project.modules.find(item => item.id === this.selected);
        if (field)
        {
            delete row.settings[field];
        }
        else
        {
            row.settings = {};
        }
        try
        {
            this.replace(project, words.updated);
        }
        catch (error)
        {
            this.report(error.message, true);
        }
    }

    history(forward)
    {
        if (!this.issue)
        {
            const changed = forward ? this.document.redo() : this.document.undo();
            if (!changed)
            {
                return;
            }
        }
        this.refresh();
        this.report(forward ? words.redo : words.undo);
    }

    save()
    {
        if (this.issue)
        {
            this.report(this.issue, true);
            return;
        }
        try
        {
            const project = this.document.read();
            if (this.recover)
            {
                localStorage.setItem(config.backup + crypto.randomUUID(), this.base);
            }
            this.base = SaveGame(this.host, localStorage, project, this.base);
            this.recover = false;
            this.document.markSaved(this.document.revision);
            this.upgraded = false;
            this.buttons();
            const large = new Blob([this.base]).size > config.limit;
            this.report(large
                ? words.largeLocal
                : words.saved, large);
            localStorage.setItem(config.active, project.id);
        }
        catch (error)
        {
            this.report(error.message, true);
        }
    }
}
