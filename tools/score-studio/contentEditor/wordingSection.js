// The Wording section of the Game content tab: every uiStrings row, grouped by key, edited in
// place and saved through the same store, save queue and check as every other section.
import { ParseCsvTable } from './csvText.js';
import { El } from './dom.js';
import { WordingForm } from './wordingForm.js';
import { WordingList } from './wordingList.js';
import { WordingTable } from './wordingModel.js';

const STYLESHEET_REL = 'stylesheet';

async function fetchConfig(fileName)
{
    const response = await fetch(new URL(`./${fileName}`, import.meta.url));
    return response.json();
}

function loadStylesheet(fileName)
{
    const href = String(new URL(`./${fileName}`, import.meta.url));
    document.head.append(El('link', {
        attributes: {
            rel: STYLESHEET_REL,
            href,
        },
    }));
}

export class WordingSection
{
    // Takes the same options as ContentSection; `config.config` names wording.json.
    constructor({
        config,
        store,
        panes,
        ui,
    })
    {
        this.section = config;
        this.store = store;
        this.panes = panes;
        this.ui = ui;
        this.selectedId = null;
        this.list = null;
        this.wording = null;
    }

    get filterText()
    {
        return this.list?.filterText ?? '';
    }

    Open()
    {
        return this.panes.latestLoad.Run(() => this.Load(), (loaded) => this.Show(loaded));
    }

    async LoadConfig()
    {
        if (this.wording)
        {
            return;
        }
        this.wording = await fetchConfig(this.section.config);
        loadStylesheet(this.wording.stylesheet);
        this.list = new WordingList({
            host: this.panes.list,
            ui: this.ui,
            config: this.wording,
            onSelect: (id) => this.Select(id),
        });
    }

    async Load()
    {
        await this.LoadConfig();
        const [value, usage] = await Promise.all([
            this.store.Load(this.section.file),
            this.ReadUsage(),
        ]);
        return {
            value,
            ...usage,
        };
    }

    async ReadUsage()
    {
        try
        {
            return { usage: await this.store.api.ReadStringUsage() };
        }
        catch (error)
        {
            return { usageError: error.message };
        }
    }

    Show({
        value,
        usage,
        usageError,
    })
    {
        this.table = new WordingTable(value, this.wording);
        this.usage = usage ?? null;
        this.usageError = usageError ?? '';
        this.flagged = this.FlaggedIds();
        const ids = this.table.Ids();
        const firstFlagged = this.flagged.values().next().value;
        this.selectedId = ids.includes(this.selectedId)
            ? this.selectedId
            : firstFlagged ?? ids[0];
        this.list.Reveal(this.table, this.selectedId);
        this.RenderList();
        this.RenderForm();
    }

    FlaggedIds()
    {
        const hasFlags = (id) => this.table.Flags(id, this.usage).length > 0;
        return new Set(this.table.Ids().filter(hasFlags));
    }

    // The table as last read from or saved to disk, to tell edited cells from loaded ones.
    BaseTable()
    {
        const savedText = this.store.File(this.section.file).text;
        if (savedText !== this.baseText)
        {
            this.baseText = savedText;
            this.base = new WordingTable(ParseCsvTable(savedText), this.wording);
        }
        return this.base;
    }

    EditedIds()
    {
        const base = this.BaseTable();
        const forms = this.wording.forms.map((form) => form.column);
        return new Set(
            this.table.Ids().filter((id) =>
            {
                return forms.some((form) => this.table.Cell(id, form) !== base.Cell(id, form));
            }),
        );
    }

    RenderList()
    {
        this.list.Render({
            table: this.table,
            flagged: this.flagged,
            edited: this.EditedIds(),
            selectedId: this.selectedId,
        });
    }

    Filter(text)
    {
        this.list?.Filter(text);
    }

    // The editor's section hooks: wording has no field checks, so there is nothing to show or drop.
    ShowProblems()
    {
    }

    Leave()
    {
    }

    Select(id)
    {
        this.selectedId = id;
        this.RenderList();
        this.RenderForm();
    }

    // Opens one row by id, as the editor does for a where-used link; an unknown id changes nothing.
    SelectKey(id)
    {
        if (this.table?.Ids().includes(id))
        {
            this.list.Reveal(this.table, id);
            this.Select(id);
        }
    }

    RenderForm()
    {
        // Rows have no where-used index, so the panel another section filled is hidden here.
        this.panes.whereUsed?.Show(null);
        if (!this.selectedId)
        {
            this.panes.form.replaceChildren();
            return;
        }
        this.form = new WordingForm({
            config: this.wording,
            ui: this.ui,
            view: {
                table: this.table,
                base: this.BaseTable(),
                id: this.selectedId,
                usage: this.usage,
                usageError: this.usageError,
            },
            onEdit: (form, text) => this.Edit(form, text),
        });
        this.panes.form.replaceChildren(...this.form.Elements());
        this.panes.scroller.scrollTop = 0;
    }

    Edit(form, text)
    {
        this.table.SetCell(
            this.selectedId,
            form,
            text,
        );
        this.store.MarkChanged(this.section.file);
        this.flagged = this.FlaggedIds();
        this.form.Refresh();
        this.RenderList();
    }
}
