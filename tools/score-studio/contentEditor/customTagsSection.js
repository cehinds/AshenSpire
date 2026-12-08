// The Custom tags section of Game rules: list, add, edit modal (member chips + effects)
// and confirm delete. Edits update SetActiveCustomTags immediately for picker, CP and Sandbox.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { SetActiveCustomTags } from '../../../src/model/customTags.js';
import { ContentSection } from './contentSection.js';
import { CustomTagsDialogs } from './customTagsDialogs.js';
import { Button, El } from './dom.js';

const STYLESHEET_REL = 'stylesheet';
const CONFIG_FILE = 'customTags.json';
const REMOVE_MARK = '×';

async function fetchJson(fileName)
{
    const response = await fetch(new URL(fileName, import.meta.url));
    return response.json();
}

function loadStylesheet(fileName)
{
    const href = String(new URL(`./${fileName}`, import.meta.url));
    if (document.head.querySelector(`link[href="${href}"]`))
    {
        return;
    }
    document.head.append(El('link', {
        attributes: {
            rel: STYLESHEET_REL,
            href,
        },
    }));
}

export class CustomTagsSection extends ContentSection
{
    constructor(options)
    {
        super(options);
        this.section = options.config;
        this.tagsConfig = null;
    }

    async Load()
    {
        if (!this.tagsConfig)
        {
            this.tagsConfig = await fetchJson(`./${CONFIG_FILE}`);
            loadStylesheet(this.tagsConfig.stylesheet);
        }
        const loaded = await super.Load();
        this.dialogs = new CustomTagsDialogs({
            settings: this.tagsConfig,
            onChange: () => this.NotifyChanged(),
        });
        this.SyncRuntime();
        return loaded;
    }

    get words()
    {
        return this.tagsConfig.text;
    }

    get tagClasses()
    {
        return this.tagsConfig.classes;
    }

    Data()
    {
        const data = this.store.Root(this.section.file) || { tags: [] };
        data.tags = Array.isArray(data.tags) ? data.tags : [];
        return data;
    }

    SyncRuntime()
    {
        SetActiveCustomTags(this.Data());
    }

    NotifyChanged()
    {
        const data = this.Data();
        this.store.MarkChanged(this.section.file);
        SetActiveCustomTags(data);
        window.dispatchEvent(new Event(this.tagsConfig.eventName));
        this.RenderForm();
    }

    ApplyJson(edited)
    {
        super.ApplyJson(edited);
        this.SyncRuntime();
        window.dispatchEvent(new Event(this.tagsConfig.eventName));
    }

    FormFields(entry)
    {
        if (this.showJson)
        {
            return super.FormFields(entry);
        }
        return [this.ListBlock()];
    }

    ListBlock()
    {
        const tags = this.Data().tags;
        return El('div', { className: this.tagClasses.root }, [
            this.Toolbar(tags),
            this.Rows(tags),
        ]);
    }

    Toolbar(tags)
    {
        const add = Button(this.words.add, this.tagClasses.button, () => this.OpenAdd(tags));
        const summary = El('span', {
            className: this.tagClasses.summary,
            text: FillTemplate(this.words.summary, { count: tags.length }),
        });
        return El('div', { className: this.tagClasses.toolbar }, [
            add,
            summary,
        ]);
    }

    Rows(tags)
    {
        if (!tags.length)
        {
            return El('p', {
                className: this.tagClasses.empty,
                text: this.words.empty,
            });
        }
        return El(
            'div',
            { className: this.tagClasses.list },
            tags.map((tag, index) => this.Row(
                tags,
                tag,
                index,
            )),
        );
    }

    Row(
        tags,
        tag,
        index,
    )
    {
        const shownName = tag.name || tag.id;
        const meta = FillTemplate(this.words.rowMeta, {
            members: (tag.members || []).length,
            effects: (tag.effects || []).length,
        });
        const editTip = FillTemplate(this.words.editTip, { name: shownName });
        return El('div', { className: this.tagClasses.row }, [
            Button(
                shownName,
                this.tagClasses.name,
                () => this.OpenEdit(
                    tags,
                    tag,
                    index,
                ),
                editTip,
            ),
            El('span', { className: this.tagClasses.meta, text: meta }),
            Button(
                this.words.editGlyph,
                this.tagClasses.edit,
                () => this.OpenEdit(
                    tags,
                    tag,
                    index,
                ),
                editTip,
            ),
            Button(
                REMOVE_MARK,
                this.tagClasses.remove,
                () => this.dialogs.ConfirmDelete(tag, () =>
                {
                    tags.splice(index, 1);
                }),
                this.words.remove,
            ),
        ]);
    }

    OpenAdd(tags)
    {
        const blank = {
            id: '',
            name: '',
            icon: '',
            members: [],
            effects: [],
        };
        const existingIds = new Set(tags.map(tag => tag.id));
        this.dialogs.EditTag(blank, {
            isNew: true,
            existingIds,
            onSave: created => tags.push(created),
        });
    }

    OpenEdit(
        tags,
        tag,
        index,
    )
    {
        const existingIds = new Set(tags.map(entry => entry.id));
        this.dialogs.EditTag(tag, {
            isNew: false,
            existingIds,
            onSave: updated =>
            {
                tags[index] = updated;
            },
        });
    }
}
