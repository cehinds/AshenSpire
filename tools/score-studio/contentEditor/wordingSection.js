// A Wording section of the Game content tab: every row of its file or folder of files, grouped by
// key, edited in place and saved through the same store, save queue and check as other sections.
import { LoadExtendedConfig } from './contentConfig.js';
import { El } from './dom.js';
import { WordingForm } from './wordingForm.js';
import { WordingList } from './wordingList.js';
import { WordingTable } from './wordingModel.js';

const STYLESHEET_REL = 'stylesheet';
const FOLDER_SEPARATOR = '/';
const NO_COLUMNS = [];

// One table of every file's rows; the row arrays are shared, so an edit reaches its own file.
function joinTables(tables)
{
    return {
        columns: tables[0]?.columns ?? NO_COLUMNS,
        rows: tables.flatMap((table) => table.rows),
    };
}

function sameTexts(first, second)
{
    const sameLength = first?.length === second.length;
    return sameLength && first.every((text, index) => text === second[index]);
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
    // Takes the same options as ContentSection; `config.config` names wording.json or a variant.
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
        this.wording = await LoadExtendedConfig(this.section.config);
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
        this.files = await this.SourceFiles();
        const codec = this.wording.codec;
        const [tables, usage] = await Promise.all([
            Promise.all(this.files.map((file) => this.store.Load(file, codec))),
            this.ReadUsage(),
        ]);
        this.MapRowFiles(tables);
        return {
            value: joinTables(tables),
            ...usage,
        };
    }

    // The section's one file, or every file in its folder.
    async SourceFiles()
    {
        const { file, folder } = this.section;
        if (file)
        {
            return [file];
        }
        const names = await this.store.api.ListFolder(folder);
        return names.map((name) => `${folder}${FOLDER_SEPARATOR}${name}`);
    }

    // Which file holds each row id, so an edit marks that file changed.
    MapRowFiles(tables)
    {
        this.fileOf = new Map();
        tables.forEach((table, index) =>
        {
            const idColumn = table.columns.indexOf(this.wording.columns.id);
            for (const cells of table.rows)
            {
                this.fileOf.set(cells[idColumn], this.files[index]);
            }
        });
    }

    // A config with `usage: false` has no code scan to read.
    async ReadUsage()
    {
        if (this.wording.usage === false)
        {
            return {};
        }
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
        const opened = this.files.map((file) => this.store.File(file, this.wording.codec));
        const savedTexts = opened.map((file) => file.text);
        if (!sameTexts(this.baseTexts, savedTexts))
        {
            this.baseTexts = savedTexts;
            const tables = opened.map((file) => file.codec.Parse(file.text));
            this.base = new WordingTable(joinTables(tables), this.wording);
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
        this.store.MarkChanged(this.fileOf.get(this.selectedId), this.wording.codec);
        this.flagged = this.FlaggedIds();
        this.form.Refresh();
        this.RenderList();
    }
}
