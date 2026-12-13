import surfaces from '../documents/documents.json' with { type: 'json' };
import catalog from '../../../../../docs/score-studio/settings-sources/catalog.json' with { type: 'json' };
import config from './library.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };
import routes from '../../../contentEditor/contentApi.json' with { type: 'json' };
import { ContentApi } from '../../../contentEditor/contentApi.js';
import { DomAttr, DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { CustomModal, Modal } from '../kit/modal.js';
import { Button, ChangeRow, FieldRow, Paginate, Search } from './controls.js';
import { At, Caption, Differences, FilterFields, SettingsDocument } from './document.js';

const { classes } = config;
const group = style => El(DomTag.Div, style);
const hint = text => El(DomTag.Span, classes.hint, text);
function titleOf(file)
{
    if (file.path.endsWith(config.wording))
    {
        return config.wordLabel;
    }
    const path = file.path.split(config.slash);
    const name = Caption(path.pop().replace(/\.(json|csv)$/, ''));
    const parent = Caption(path.pop() ?? '');
    return [parent, name].filter(Boolean).join(config.dot);
}
const terms = query => query.toLowerCase().trim().split(/\s+/);
const names = catalog.map(file =>
{
    const title = titleOf(file);
    const search = [title, file.path, file.area, file.keywords].join(config.space).toLowerCase();
    return { ...file, title, search };
}).sort((a, b) => a.title.localeCompare(b.title));

class Library
{
    api = new ContentApi(routes);
    body = group(classes.body);
    nav = group(classes.nav);
    files = group(classes.files);
    main = group(classes.main);
    list = group(classes.list);
    bar = group(classes.toolbar);
    trail = group(classes.crumbs);
    status = group(classes.message);
    actions = group(classes.actions);
    filter = Search(config.fieldSearch, () => this.ShowFields());
    invalid = new Set();
    location = [];
    mode = config.fields;

    constructor()
    {
        this.search = Search(config.sourceSearch, () => this.ShowFiles());
        this.category = El(DomTag.Select, classes.filter);
        this.category.setAttribute(DomAttr.ariaLabel, config.all);
        this.category.add(new Option(config.all, ''));
        for (const area of [...new Set(names.map(file => file.area))].sort())
        {
            this.category.add(new Option(area, area));
        }
        this.category.onchange = () => this.ShowFiles();
        this.nav.append(this.search, this.category, this.files);
        this.body.append(this.nav, this.main);
        this.main.append(hint(config.help));
        this.ShowFiles();
        this.PrepareActions();
    }

    Shortcut(event)
    {
        if (!(event.ctrlKey || event.metaKey) || event.altKey)
        {
            return;
        }
        const key = event.key.toLowerCase();
        if (![config.keySave, config.keyUndo, config.keyRedo].includes(key))
        {
            return;
        }
        event.stopPropagation();
        if (key === config.keySave)
        {
            event.preventDefault();
            event.target.blur();
            if (!this.save.disabled)
            {
                this.Save();
            }
            return;
        }
        if (![DomTag.Input, DomTag.TextArea].includes(event.target.localName))
        {
            event.preventDefault();
            const button = key === config.keyRedo || event.shiftKey ? this.redo : this.undo;
            button.click();
        }
    }

    ShowFiles()
    {
        const area = this.category.value;
        const words = terms(this.search.value);
        const items = names.filter(file => (!area || file.area === area)
            && words.every(word => file.search.includes(word)));
        Paginate(this.files, items, file =>
        {
            const row = Button(file.title, () => this.Open(file), classes.file);
            row.title = file.path;
            row.dataset.file = file.path;
            row.setAttribute(config.pressed, file.path === this.doc?.file);
            row.append(hint(file.area));
            return row;
        }, config.noFiles);
    }

    PrepareActions()
    {
        this.undo = Button(config.undo, () => this.Step(true));
        this.redo = Button(config.redo, () => this.Step(false));
        this.reload = Button(config.reload, () => this.Open(this.file, true));
        this.review = Button(config.review, () => this.Switch(config.review));
        this.save = Button(config.save, () => this.Save(), classes.save);
        this.actions.append(this.reload, this.undo, this.redo, this.review, this.save);
        this.Update();
    }

    get dirty()
    {
        return this.doc?.dirty || this.invalid.size || this.rawDirty || this.typing;
    }

    Update()
    {
        const locked = !this.doc || this.busy;
        const pending = this.invalid.size > 0;
        this.undo.disabled = locked || (!this.doc?.undo.length && !this.rawDirty && !pending && !this.typing);
        this.redo.disabled = locked || !this.doc?.redo.length || pending || this.rawDirty
            || this.typing;
        this.reload.disabled = locked;
        this.review.disabled = locked || !this.dirty || pending;
        this.save.disabled = locked || !this.dirty || pending;
        this.body.inert = Boolean(this.busy);
    }

    Report(message, error = false)
    {
        this.status.textContent = message;
        this.status.title = message;
        this.status.classList.toggle(config.error, error);
        this.Update();
    }

    async Run(work)
    {
        if (this.busy)
        {
            return;
        }
        this.busy = true;
        this.Report(config.busy);
        try
        {
            await work();
        }
        catch (error)
        {
            this.Report(error.message, true);
        }
        finally
        {
            this.busy = false;
            this.Update();
        }
    }

    CanLeave()
    {
        return !this.busy && (!this.dirty || window.confirm(config.discard));
    }

    async Open(file, force = false)
    {
        if (!force && this.doc?.file === file.path)
        {
            this.body.classList.add(classes.active);
            return;
        }
        if (!this.CanLeave())
        {
            return;
        }
        await this.Run(async () =>
        {
            const text = await this.api.ReadFile(file.path);
            this.doc = new SettingsDocument(file.path, text);
            this.file = file;
            this.Reset();
            this.ShowDocument();
            for (const entry of this.files.children)
            {
                entry.setAttribute(config.pressed, entry.dataset.file === file.path);
            }
            this.Report(config.read);
        });
    }

    Reset()
    {
        this.mode = config.fields;
        this.location = [];
        this.filter.value = '';
        this.rawDirty = false;
        this.typing = false;
        this.invalid.clear();
    }

    ShowDocument()
    {
        const file = this.file;
        const back = Button(config.words.choose, () =>
        {
            this.body.classList.remove(classes.active);
            this.search.focus();
        }, classes.mobile);
        const detail = group(classes.title);
        const scope = file.path.startsWith(config.game) ? config.project : config.shared;
        const note = file.path.startsWith(config.sound) ? config.music : file.pipeline;
        detail.append(
            El(DomTag.Strong, '', file.title),
            hint([scope, note].filter(Boolean).join(config.dot)),
        );
        this.bar.replaceChildren(back, detail);
        if (this.doc.wording && this.mode === config.fields)
        {
            this.bar.append(Button(config.newPhrase, () => this.AddPhrase()));
        }
        for (const mode of [config.fields, config.code])
        {
            const button = Button(mode, () => this.Switch(mode));
            button.setAttribute(config.pressed, this.mode === mode);
            this.bar.append(button);
        }
        this.main.replaceChildren(this.bar, hint(file.path), this.trail, this.list);
        if (this.doc.wording)
        {
            this.bar.after(hint(config.wordHelp));
        }
        this.body.classList.add(classes.active);
        this.Draw();
    }

    async Append()
    {
        const doc = this.doc;
        if (this.invalid.size)
        {
            return;
        }
        const path = this.location.map(item => item.path.at(-1));
        const array = Array.isArray(At(doc.data, path));
        const fields = array ? [config.newValue] : [config.newKey, config.newValue];
        const names = doc.columns ?? fields;
        const values = await Modal({
            title: doc.csv ? config.addRow : config.addField,
            text: doc.csv ? config.promptType : config.addHelp,
            fields: names.map(name => [name, '']),
            confirm: config.add,
        });
        if (!values)
        {
            return;
        }
        try
        {
            let value = values[config.newValue];
            if (doc.csv)
            {
                value = names.map(name => values[name]);
                if (!value[0]?.trim())
                {
                    throw new Error(config.missingRow);
                }
            }
            else
            {
                try
                {
                    value = JSON.parse(value);
                }
                catch
                {
                    // Unquoted words are plain text.
                }
            }
            doc.Append(path, values[config.newKey]?.trim(), value);
            this.filter.value = '';
            this.Draw();
            this.Report(config.edited);
        }
        catch (error)
        {
            this.Report(error.message, true);
        }
    }

    AddPhrase()
    {
        const key = window.prompt(config.phraseInput, this.filter.value);
        if (key === null)
        {
            return;
        }
        if (!key.trim() || Object.hasOwn(this.doc.data.overrides, key))
        {
            this.Report(config.invalidName, true);
            return;
        }
        const replacement = window.prompt(config.phraseOutput, key);
        if (replacement !== null)
        {
            try
            {
                this.doc.Set([key], replacement);
                this.filter.value = key;
                this.ShowFields();
                this.Report(config.edited);
            }
            catch (error)
            {
                this.Report(error.message, true);
            }
        }
    }

    CommitRaw()
    {
        if (this.rawDirty)
        {
            this.doc.Replace(this.raw.value);
            this.rawDirty = false;
            this.location = [];
        }
    }

    Switch(mode)
    {
        try
        {
            this.CommitRaw();
            if (this.invalid.size)
            {
                throw new Error(config.blocked);
            }
            this.mode = mode;
            this.ShowDocument();
            this.Report(this.doc.dirty ? config.edited : config.clean);
        }
        catch (error)
        {
            this.Report(error.message, true);
        }
    }

    Step(undo)
    {
        const doc = this.doc;
        if (!this.rawDirty && !this.invalid.size)
        {
            doc.Step(undo ? doc.undo : doc.redo, undo ? doc.redo : doc.undo);
        }
        const mode = this.mode;
        const location = this.location;
        const filter = this.filter.value;
        this.Reset();
        this.filter.value = filter;
        this.location = location;
        this.mode = mode;
        this.Draw();
        this.Report(doc.dirty ? config.edited : config.clean);
    }

    Change(row, node, read)
    {
        this.typing = false;
        try
        {
            this.doc.Set(row.path, read());
            node.classList.remove(config.error);
            this.invalid.delete(node);
            this.Report(this.invalid.size ? config.blocked : config.edited, this.invalid.size > 0);
        }
        catch (error)
        {
            node.classList.add(config.error);
            this.invalid.add(node);
            this.Report(error.message, true);
        }
    }

    ShowFields()
    {
        if (this.invalid.size)
        {
            this.Report(config.blocked, true);
            return;
        }
        const path = this.location.map(item => item.path.at(-1));
        const query = this.filter.value;
        const matches = FilterFields(this.doc.rows, path, query);
        const actions = {
            change: (...args) => this.Change(...args),
            open: row =>
            {
                if (!this.invalid.size)
                {
                    this.location.push(row);
                    this.filter.value = '';
                    this.Draw();
                }
            },
        };
        Paginate(this.list, matches, row => FieldRow(row, query, actions), config.noFields);
    }

    Draw()
    {
        this.trail.replaceChildren();
        this.list.onfocusout = null;
        this.list.oninput = null;
        if (this.mode === config.code)
        {
            this.raw = El(DomTag.TextArea, classes.source);
            this.raw.setAttribute(DomAttr.ariaLabel, config.code);
            this.raw.spellcheck = false;
            this.raw.value = this.doc.text;
            this.raw.oninput = () =>
            {
                this.rawDirty = this.raw.value !== this.doc.text;
                this.Update();
            };
            this.list.replaceChildren(this.raw);
            return;
        }
        if (this.mode === config.review)
        {
            const changes = Differences(this.doc.original, this.doc.data);
            this.trail.append(hint([config.compare, changes.length].join(config.dot)));
            Paginate(this.list, changes, ChangeRow, this.doc.dirty ? config.noChanges : config.clean);
            return;
        }
        const up = Button(config.words.up, () =>
        {
            if (!this.invalid.size)
            {
                this.location.pop();
                this.filter.value = '';
                this.Draw();
            }
        });
        up.disabled = !this.location.length;
        const name = this.location.at(-1)?.title || config.root;
        this.trail.append(up, hint(name), this.filter);
        if (!this.doc.wording && !(this.doc.csv && this.location.length))
        {
            const label = this.doc.csv ? config.addRow : config.add;
            this.trail.append(Button(label, () => this.Append()));
        }
        this.list.onfocusout = () =>
        {
            this.typing = false;
            this.Update();
        };
        this.list.oninput = () =>
        {
            this.typing = true;
            this.Update();
        };
        this.ShowFields();
    }

    async Save()
    {
        await this.Run(async () =>
        {
            this.CommitRaw();
            if (this.invalid.size)
            {
                throw new Error(config.blocked);
            }
            if (!this.doc.dirty)
            {
                this.Report(config.clean);
                return;
            }
            const changes = Differences(this.doc.original, this.doc.data);
            if (changes.some(change => change.next === undefined)
                && !window.confirm(config.deleteWarning))
            {
                this.Report(config.edited);
                return;
            }
            const result = await this.doc.Save(this.api);
            this.typing = false;
            if (this.mode === config.review)
            {
                this.mode = config.fields;
            }
            this.ShowDocument();
            const error = result?.rebuildError;
            const success = result?.rebuilt?.length ? config.rebuilt : config.saved;
            this.Report(error ? [config.rebuildFailed, error].join(config.dot) : success,
                Boolean(error));
        });
    }
}

export function OpenSettingsLibrary()
{
    return CustomModal({
        documentKey: surfaces.ids.library,
        title: config.title,
        text: config.description,
        confirm: config.close,
        cancelLabel: '',
        fill(box)
        {
            const ui = new Library();
            box.classList.add(author.classes.shell, classes.shell);
            box.append(ui.body);
            box.addEventListener(DomEvent.KeyDown, event => ui.Shortcut(event));
            const guard = event =>
            {
                if (ui.dirty || ui.busy)
                {
                    event.preventDefault();
                    event.returnValue = true;
                }
            };
            return {
                actions: ui.actions,
                feedback: ui.status,
                read: () => null,
                focus()
                {
                    window.addEventListener(DomEvent.BeforeUnload, guard);
                    ui.search.focus();
                },
                canClose()
                {
                    if (!ui.CanLeave())
                    {
                        return false;
                    }
                    window.removeEventListener(DomEvent.BeforeUnload, guard);
                    return true;
                },
            };
        },
    });
}
