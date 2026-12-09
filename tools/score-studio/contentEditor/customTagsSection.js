// The Master tags section of Game rules: shows every active and inactive tag in the game
// (built-in, stance, status, effect, and custom) with search, domain/status filters, bulk
// activation toggles, and dynamic editing of members, effects, and WHEN/IF/THEN triggers.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { SetActiveCustomTags } from '../../../src/model/customTags.js';
import { MasterTagCatalog } from '../studio/activeTags.js';
import { ContentSection } from './contentSection.js';
import { CustomTagsDialogs } from './customTagsDialogs.js';
import { ColumnGrid } from '../studio/workspace/kit/columnGrid.js';
import { Button, El } from './dom.js';
import { ExpandingAddButton } from '../studio/workspace/kit/expandAddButton.js';
import {
    DomTag,
    DomEvent,
    InputType,
} from '../studio/kit/dom.js';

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
        this.searchText = '';
        this.pickedIds = new Set();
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
            onSaved: (tag) => this.RevealSavedTag(tag.id),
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
        const data = this.store.Root(this.section.file) || { tags: [], disabledTags: [] };
        data.tags = Array.isArray(data.tags)
            ? data.tags
            : [];
        data.disabledTags = Array.isArray(data.disabledTags)
            ? data.disabledTags
            : [];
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
        if (globalThis.window?.dispatchEvent)
        {
            window.dispatchEvent(new Event(this.tagsConfig.eventName));
        }
        this.RenderForm();
    }

    ApplyJson(edited)
    {
        super.ApplyJson(edited);
        this.SyncRuntime();
        if (globalThis.window?.dispatchEvent)
        {
            window.dispatchEvent(new Event(this.tagsConfig.eventName));
        }
    }

    SetTagsActive(ids, active)
    {
        const data = this.Data();
        const disabled = new Set(data.disabledTags);
        const byId = new Map(data.tags.map(entry => [entry.id, entry]));
        for (const id of ids)
        {
            if (active)
            {
                disabled.delete(id);
            }
            else
            {
                disabled.add(id);
            }
            const override = byId.get(id);
            if (override)
            {
                override.enabled = active;
            }
        }
        data.disabledTags = [...disabled].sort((a, b) => a.localeCompare(b));
        this.NotifyChanged();
    }

    UpsertTagEntry(updated, { isBuiltIn })
    {
        const data = this.Data();
        const disabled = new Set(data.disabledTags);
        if (updated.enabled === false)
        {
            disabled.add(updated.id);
        }
        else
        {
            disabled.delete(updated.id);
        }
        data.disabledTags = [...disabled].sort((a, b) => a.localeCompare(b));
        const index = data.tags.findIndex(entry => entry.id === updated.id);
        const clean = { ...updated };
        if (isBuiltIn && clean.enabled !== false)
        {
            delete clean.enabled;
        }
        if (index >= 0)
        {
            data.tags[index] = clean;
        }
        else
        {
            data.tags.push(clean);
        }
    }

    RemoveTagOverride(tagId)
    {
        const data = this.Data();
        data.tags = data.tags.filter(entry => entry.id !== tagId);
        this.pickedIds.delete(tagId);
    }

    Catalog()
    {
        return MasterTagCatalog(this.Data());
    }

    // A tag id is not an entry key: open the one entry with that tag as the only row shown.
    SelectKey(key)
    {
        if (super.SelectKey(key))
        {
            return true;
        }
        const tagId = String(key);
        const [masterEntry] = this.entries;
        if (!masterEntry || !this.Catalog().some(entry => entry.id === tagId))
        {
            return false;
        }
        this.searchText = tagId;
        this.Grid().ClearAllFilters();
        super.SelectKey(masterEntry.key);
        this.RenderForm();
        this.FlashTagRow(tagId);
        return true;
    }

    // The saved tag's row scrolls into view and flashes; a filter that hides it is cleared.
    RevealSavedTag(tagId)
    {
        const { rowSelector } = this.tagsConfig.reveal;
        const hidden = !this.panes?.form?.querySelector(FillTemplate(rowSelector, { id: tagId }));
        if (hidden)
        {
            this.searchText = tagId;
            this.Grid().ClearAllFilters();
            this.RenderForm();
        }
        this.FlashTagRow(tagId);
    }

    FlashTagRow(tagId)
    {
        const { rowSelector, flashClass, flashMs, scroll } = this.tagsConfig.reveal;
        const row = this.panes?.form?.querySelector(FillTemplate(rowSelector, { id: tagId }));
        if (!row)
        {
            return;
        }
        row.scrollIntoView?.(scroll);
        row.classList.add(flashClass);
        setTimeout(() => row.classList.remove(flashClass), flashMs);
    }

    // The search box narrows the list; the column filters in the grid header narrow it further.
    FilteredCatalog(catalog)
    {
        const query = this.searchText.trim().toLowerCase();
        if (!query)
        {
            return catalog;
        }
        return catalog.filter(entry => [entry.id, entry.name, entry.domain, entry.blurb]
            .some(value => String(value || '').toLowerCase().includes(query)));
    }

    FormFields(entry)
    {
        if (this.showJson)
        {
            return super.FormFields(entry);
        }
        return [this.ListBlock()];
    }

    Grid()
    {
        if (!this.grid)
        {
            const { columns, dropOrder, id, maxHeight } = this.tagsConfig.grid;
            this.grid = new ColumnGrid({
                id,
                columns,
                dropOrder,
                maxHeight,
                valueOf: (entry, key) => this.CellValue(entry, key),
                onRowsChange: rows => this.SyncSelection(rows),
            });
        }
        return this.grid;
    }

    // A column filter hides rows without a full render: drop their ticks and redraw the bulk bar.
    SyncSelection(rows)
    {
        const visibleIds = new Set(rows.map(entry => entry.id));
        this.pickedIds = new Set([...this.pickedIds].filter(id => visibleIds.has(id)));
        const freshBar = this.SelectedBar();
        this.selectedBar?.replaceWith(freshBar);
        this.selectedBar = freshBar;
        const selectAll = this.panes?.form?.querySelector('[data-ct-select-all]');
        if (selectAll)
        {
            selectAll.checked = rows.length > 0 && rows.every(entry => this.pickedIds.has(entry.id));
        }
    }

    ListBlock()
    {
        const catalog = this.Catalog();
        const shown = this.FilteredCatalog(catalog);
        const grid = this.Grid();
        const visibleIds = new Set(grid.Rows(shown).map(entry => entry.id));
        this.pickedIds = new Set([...this.pickedIds].filter(id => visibleIds.has(id)));
        const table = grid.Table({
            rows: shown,
            renderCell: (entry, key) => this.RenderCell(entry, key, catalog),
            headerCell: key => this.HeaderCell(key),
            rowClass: entry => entry.active
                ? this.tagClasses.row
                : this.tagClasses.rowOff,
            rowData: entry => ({ 'data-ct-tag-id': entry.id }),
            empty: El(DomTag.Paragraph, {
                className: this.tagClasses.empty,
                text: this.words.empty,
            }),
        });
        this.selectedBar = this.SelectedBar();
        return El(DomTag.Div, { className: this.tagClasses.root }, [
            this.FilterBar(catalog),
            this.selectedBar,
            table,
        ]);
    }

    // The type is the id up to its first separator; the id column shows the rest.
    SplitId(id)
    {
        const at = [...this.tagsConfig.grid.idSeparators]
            .map(mark => id.indexOf(mark))
            .filter(index => index > 0)
            .sort((first, second) => first - second)[0];
        if (at === undefined)
        {
            return {
                type: '',
                rest: id,
            };
        }
        return {
            type: id.slice(0, at),
            rest: id.slice(at + 1),
        };
    }

    StatusValues(entry)
    {
        const names = this.words.statusValues;
        return [
            entry.active
                ? names.active
                : names.inactive,
            entry.isCustom && names.custom,
            !entry.isCustom && entry.hasOverride && names.edited,
            entry.managedByStance && names.stance,
            entry.triggers.length > 0 && names.triggers,
        ].filter(Boolean);
    }

    CellValue(entry, key)
    {
        const values = {
            active: () => this.StatusValues(entry)[0],
            name: () => entry.name,
            type: () => this.SplitId(entry.id).type || this.words.noType,
            id: () => this.SplitId(entry.id).rest,
            domain: () => entry.domain,
            status: () => this.StatusValues(entry),
            meta: () => this.RowMeta(entry),
        };
        return values[key]?.() ?? '';
    }

    // Ticks every row the filters show, or clears the ticks.
    HeaderCell(key)
    {
        if (key !== this.tagsConfig.grid.selectKey)
        {
            return null;
        }
        const rows = () => this.Grid().visibleRows ?? [];
        const allPicked = rows().length > 0 && rows().every(entry => this.pickedIds.has(entry.id));
        return this.CheckBox(allPicked, this.words.selectAll, 'data-ct-select-all', checked =>
        {
            this.pickedIds = checked
                ? new Set(rows().map(entry => entry.id))
                : new Set();
            this.RenderForm();
        });
    }

    AddButton(catalog)
    {
        return ExpandingAddButton({
            glyph: this.words.addGlyph,
            word: this.words.addWord,
            tip: this.words.add,
            onClick: () => this.OpenAdd(catalog),
            extraClass: this.tagClasses.addExpanding,
        });
    }

    MoreMenuEntries()
    {
        const shown = this.FilteredCatalog(this.Catalog());
        return [
            {
                label: this.words.selectAll,
                run: () =>
                {
                    this.pickedIds = new Set(shown.map(entry => entry.id));
                    this.RenderForm();
                },
            },
            {
                label: this.words.selectNone,
                run: () =>
                {
                    this.pickedIds.clear();
                    this.RenderForm();
                },
            },
            ...this.Grid().ColumnMenuEntries(),
        ];
    }

    FilterBar(catalog)
    {
        const search = El(DomTag.Input, {
            className: this.tagClasses.searchInput,
            attributes: {
                type: 'search',
                placeholder: this.words.searchPlaceholder,
                'data-ct-search': 'true',
            },
        });
        search.value = this.searchText;
        search.addEventListener(DomEvent.Input, () =>
        {
            this.searchText = search.value;
            this.RenderForm();
            const refreshed = this.panes?.form?.querySelector('[data-ct-search]');
            if (refreshed)
            {
                refreshed.focus();
                refreshed.setSelectionRange(refreshed.value.length, refreshed.value.length);
            }
        });
        return El(DomTag.Div, { className: this.tagClasses.filterBar }, [
            search,
            this.AddButton(catalog),
        ]);
    }

    SelectedBar()
    {
        if (!this.pickedIds.size)
        {
            return El(DomTag.Div);
        }
        const ids = [...this.pickedIds];
        return El(DomTag.Div, { className: this.tagClasses.barSelected }, [
            El(DomTag.Span, { text: FillTemplate(this.words.selected, { count: ids.length }) }),
            Button(this.words.activateSelected, this.tagClasses.button, () =>
            {
                this.SetTagsActive(ids, true);
            }),
            Button(this.words.deactivateSelected, this.tagClasses.button, () =>
            {
                this.SetTagsActive(ids, false);
            }),
        ]);
    }

    RowMeta(entry)
    {
        const parts = [];
        if (entry.members.length)
        {
            parts.push(FillTemplate(this.words.rowMembers, { count: entry.members.length }));
        }
        if (entry.effects.length)
        {
            parts.push(FillTemplate(this.words.rowEffects, { count: entry.effects.length }));
        }
        if (entry.triggers.length)
        {
            parts.push(FillTemplate(this.words.rowTriggers, { count: entry.triggers.length }));
        }
        return parts.join(this.words.rowMetaSeparator);
    }

    CheckBox(checked, title, attr, onChange)
    {
        const box = El(DomTag.Input, {
            className: this.tagClasses.check,
            title,
            attributes: {
                type: InputType.checkbox,
                [attr]: 'true',
            },
        });
        box.checked = checked;
        box.addEventListener(DomEvent.Change, () => onChange(box.checked));
        return box;
    }

    StatusBadges(entry)
    {
        const badges = [];
        const add = (className, text) => badges.push(El(DomTag.Span, {
            className,
            text,
        }));
        if (!entry.active)
        {
            add(this.tagClasses.badgeOff, this.words.badgeInactive);
        }
        if (entry.isCustom)
        {
            add(this.tagClasses.badgeAccent, this.words.badgeCustom);
        }
        else if (entry.hasOverride)
        {
            add(this.tagClasses.badgeAccent, this.words.badgeEdited);
        }
        if (entry.managedByStance)
        {
            add(this.tagClasses.badge, this.words.badgeStance);
        }
        return El(DomTag.Span, {
            className: this.tagClasses.badges,
            title: this.StatusValues(entry).join(this.words.rowMetaSeparator),
        }, badges);
    }

    ActionButtons(entry, catalog)
    {
        const editTip = FillTemplate(this.words.editTip, { name: entry.name });
        const buttons = [Button(
            this.words.editGlyph,
            this.tagClasses.edit,
            () => this.OpenEdit(entry, catalog),
            editTip,
        )];
        if (entry.isCustom)
        {
            buttons.push(Button(
                REMOVE_MARK,
                this.tagClasses.remove,
                () => this.dialogs.ConfirmDelete(entry, () => this.RemoveTagOverride(entry.id)),
                this.words.remove,
            ));
        }
        else if (entry.hasOverride)
        {
            buttons.push(Button(
                this.words.resetGlyph,
                this.tagClasses.remove,
                () => this.dialogs.ConfirmReset(entry, () => this.RemoveTagOverride(entry.id)),
                this.words.reset,
            ));
        }
        return El(DomTag.Span, { className: this.tagClasses.actions }, buttons);
    }

    TextCell(className, text)
    {
        return El(DomTag.Span, {
            className,
            text,
            title: text,
        });
    }

    NameCell(entry, catalog)
    {
        const shownName = entry.glyph
            ? `${entry.glyph} ${entry.name}`
            : entry.name;
        const editTip = FillTemplate(this.words.editTip, { name: entry.name });
        return Button(
            shownName,
            this.tagClasses.name,
            () => this.OpenEdit(entry, catalog),
            `${editTip}\n${entry.id}`,
        );
    }

    PickCell(entry)
    {
        return this.CheckBox(
            this.pickedIds.has(entry.id),
            this.words.selectTip,
            'data-ct-select',
            checked =>
            {
                if (checked)
                {
                    this.pickedIds.add(entry.id);
                }
                else
                {
                    this.pickedIds.delete(entry.id);
                }
                this.RenderForm();
            },
        );
    }

    RenderCell(entry, key, catalog)
    {
        const split = this.SplitId(entry.id);
        const cells = {
            select: () => this.PickCell(entry),
            active: () => this.CheckBox(
                entry.active,
                this.words.enabledTip,
                'data-ct-active',
                checked => this.SetTagsActive([entry.id], checked),
            ),
            name: () => this.NameCell(entry, catalog),
            type: () => this.TextCell(this.tagClasses.typeText, split.type || this.words.noType),
            id: () => this.TextCell(this.tagClasses.idPill, split.rest),
            domain: () => El(DomTag.Span, {
                className: this.tagClasses.domainPill,
                text: entry.domain,
                title: entry.domain,
            }),
            status: () => this.StatusBadges(entry),
            meta: () => El(DomTag.Span, {
                className: this.tagClasses.meta,
                text: this.RowMeta(entry),
            }),
            actions: () => this.ActionButtons(entry, catalog),
        };
        return cells[key]?.();
    }

    OpenAdd(catalog)
    {
        const blank = {
            id: '',
            name: '',
            blurb: '',
            icon: '',
            enabled: true,
            members: [],
            effects: [],
            triggers: [],
        };
        const existingIds = new Set(catalog.map(tag => tag.id));
        this.dialogs.EditTag(blank, {
            isNew: true,
            isBuiltIn: false,
            existingIds,
            onSave: created => this.UpsertTagEntry(created, { isBuiltIn: false }),
        });
    }

    OpenEdit(entry, catalog)
    {
        const existing = this.Data().tags.find(tag => tag.id === entry.id);
        const editable = existing
            ? {
                ...existing,
                enabled: entry.active,
            }
            : {
                id: entry.id,
                name: entry.name,
                blurb: entry.blurb || '',
                icon: entry.icon || '',
                enabled: entry.active,
                members: [...entry.members],
                effects: structuredClone(entry.effects),
                triggers: structuredClone(entry.triggers),
            };
        const existingIds = new Set(catalog.map(tag => tag.id));
        this.dialogs.EditTag(editable, {
            isNew: false,
            isBuiltIn: !entry.isCustom,
            existingIds,
            onSave: updated => this.UpsertTagEntry(updated, { isBuiltIn: !entry.isCustom }),
        });
    }
}
