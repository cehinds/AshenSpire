// The Master tags section of Game rules: shows every active and inactive tag in the game
// (built-in, stance, status, effect, and custom) with search, domain/status filters, bulk
// activation toggles, and dynamic editing of members, effects, and WHEN/IF/THEN triggers.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { SetActiveCustomTags } from '../../../src/model/customTags.js';
import { MasterTagCatalog } from '../studio/activeTags.js';
import { ContentSection } from './contentSection.js';
import { CustomTagsDialogs } from './customTagsDialogs.js';
import { Button, El } from './dom.js';
import { IconButton } from './entryHead.js';
import {
    DomTag,
    DomEvent,
    InputType,
} from '../studio/kit/dom.js';

const STYLESHEET_REL = 'stylesheet';
const CONFIG_FILE = 'customTags.json';
const REMOVE_MARK = '×';
const ALL_VALUE = 'all';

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

function uniqueSorted(values)
{
    return [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export class CustomTagsSection extends ContentSection
{
    constructor(options)
    {
        super(options);
        this.section = options.config;
        this.tagsConfig = null;
        this.searchText = '';
        this.statusFilter = ALL_VALUE;
        this.domainFilter = ALL_VALUE;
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
        this.statusFilter = ALL_VALUE;
        this.domainFilter = ALL_VALUE;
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
            this.statusFilter = ALL_VALUE;
            this.domainFilter = ALL_VALUE;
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

    FilteredCatalog(catalog)
    {
        const query = this.searchText.trim().toLowerCase();
        return catalog.filter(entry =>
        {
            if (this.statusFilter === 'active' && !entry.active)
            {
                return false;
            }
            if (this.statusFilter === 'inactive' && entry.active)
            {
                return false;
            }
            if (this.statusFilter === 'customized' && !entry.isCustom && !entry.hasOverride)
            {
                return false;
            }
            if (this.statusFilter === 'triggers' && !(entry.triggers || []).length)
            {
                return false;
            }
            if (this.domainFilter !== ALL_VALUE && entry.domain !== this.domainFilter)
            {
                return false;
            }
            if (!query)
            {
                return true;
            }
            return [entry.id, entry.name, entry.domain, entry.blurb]
                .some(value => String(value || '').toLowerCase().includes(query));
        });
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
        const catalog = this.Catalog();
        const shown = this.FilteredCatalog(catalog);
        const visibleIds = new Set(shown.map(entry => entry.id));
        this.pickedIds = new Set([...this.pickedIds].filter(id => visibleIds.has(id)));
        return El(DomTag.Div, { className: this.tagClasses.root }, [
            this.FilterBar(catalog),
            this.SelectedBar(),
            this.Rows(shown),
        ]);
    }

    // The counts are the status select's hover text; its options already show each count.
    SummaryText(catalog)
    {
        const activeCount = catalog.filter(entry => entry.active).length;
        const customCount = catalog.filter(entry => entry.isCustom || entry.hasOverride).length;
        return FillTemplate(this.words.summary, {
            active: activeCount,
            inactive: catalog.length - activeCount,
            custom: customCount,
        });
    }

    AddButton(catalog)
    {
        return IconButton(
            this.tagClasses.primaryIconButton,
            this.words.addGlyph,
            this.words.add,
            () => this.OpenAdd(catalog),
        );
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
            this.StatusSelect(catalog),
            this.DomainSelect(catalog),
            this.AddButton(catalog),
        ]);
    }

    StatusSelect(catalog)
    {
        const counts = {
            all: catalog.length,
            active: catalog.filter(entry => entry.active).length,
            inactive: catalog.filter(entry => !entry.active).length,
            customized: catalog.filter(entry => entry.isCustom || entry.hasOverride).length,
            triggers: catalog.filter(entry => (entry.triggers || []).length > 0).length,
        };
        const labelKeys = {
            all: 'statusAll',
            active: 'statusActive',
            inactive: 'statusInactive',
            customized: 'statusCustomized',
            triggers: 'statusTriggers',
        };
        const select = El(
            DomTag.Select,
            {
                className: this.tagClasses.select,
                attributes: { 'data-ct-status-filter': 'true' },
            },
            (this.tagsConfig.statusFilters || [ALL_VALUE]).map(id => El(DomTag.Option, {
                text: FillTemplate(this.words[labelKeys[id]], { count: counts[id] ?? 0 }),
                attributes: { value: id },
            })),
        );
        select.title = this.SummaryText(catalog);
        select.value = this.statusFilter;
        select.addEventListener(DomEvent.Change, () =>
        {
            this.statusFilter = select.value;
            this.RenderForm();
        });
        return select;
    }

    DomainSelect(catalog)
    {
        const domains = uniqueSorted(catalog.map(entry => entry.domain));
        const options = [
            El(DomTag.Option, {
                text: FillTemplate(this.words.allDomains, { count: catalog.length }),
                attributes: { value: ALL_VALUE },
            }),
            ...domains.map(domain =>
            {
                const count = catalog.filter(entry => entry.domain === domain).length;
                return El(DomTag.Option, {
                    text: `${domain} (${count})`,
                    attributes: { value: domain },
                });
            }),
        ];
        const select = El(
            DomTag.Select,
            {
                className: this.tagClasses.select,
                attributes: { 'data-ct-domain-filter': 'true' },
            },
            options,
        );
        select.value = this.domainFilter;
        select.addEventListener(DomEvent.Change, () =>
        {
            this.domainFilter = select.value;
            this.RenderForm();
        });
        return select;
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

    Rows(catalog)
    {
        if (!catalog.length)
        {
            return El(DomTag.Paragraph, {
                className: this.tagClasses.empty,
                text: this.words.empty,
            });
        }
        return El(
            DomTag.Div,
            { className: this.tagClasses.list },
            catalog.map(entry => this.Row(entry, catalog)),
        );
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

    Row(entry, catalog)
    {
        const shownName = entry.glyph
            ? `${entry.glyph} ${entry.name}`
            : entry.name;
        const editTip = FillTemplate(this.words.editTip, { name: entry.name });
        const rowClass = entry.active
            ? this.tagClasses.row
            : this.tagClasses.rowOff;
        const badges = [
            El(DomTag.Span, { className: this.tagClasses.domainPill, text: entry.domain }),
        ];
        if (!entry.active)
        {
            badges.push(El(DomTag.Span, {
                className: this.tagClasses.badgeOff,
                text: this.words.badgeInactive,
            }));
        }
        if (entry.isCustom)
        {
            badges.push(El(DomTag.Span, {
                className: this.tagClasses.badgeAccent,
                text: this.words.badgeCustom,
            }));
        }
        else if (entry.hasOverride)
        {
            badges.push(El(DomTag.Span, {
                className: this.tagClasses.badgeAccent,
                text: this.words.badgeEdited,
            }));
        }
        if (entry.managedByStance)
        {
            badges.push(El(DomTag.Span, {
                className: this.tagClasses.badge,
                text: this.words.badgeStance,
            }));
        }
        const cells = [
            this.CheckBox(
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
            ),
            this.CheckBox(
                entry.active,
                this.words.enabledTip,
                'data-ct-active',
                checked => this.SetTagsActive([entry.id], checked),
            ),
            Button(
                shownName,
                this.tagClasses.name,
                () => this.OpenEdit(entry, catalog),
                editTip,
            ),
            El(DomTag.Span, { className: this.tagClasses.idPill, text: entry.id }),
            ...badges,
            El(DomTag.Span, { className: this.tagClasses.meta, text: this.RowMeta(entry) }),
            Button(
                this.words.editGlyph,
                this.tagClasses.edit,
                () => this.OpenEdit(entry, catalog),
                editTip,
            ),
        ];
        if (entry.isCustom)
        {
            cells.push(Button(
                REMOVE_MARK,
                this.tagClasses.remove,
                () => this.dialogs.ConfirmDelete(entry, () => this.RemoveTagOverride(entry.id)),
                this.words.remove,
            ));
        }
        else if (entry.hasOverride)
        {
            cells.push(Button(
                this.words.resetGlyph,
                this.tagClasses.remove,
                () => this.dialogs.ConfirmReset(entry, () => this.RemoveTagOverride(entry.id)),
                this.words.reset,
            ));
        }
        return El(DomTag.Div, {
            className: rowClass,
            attributes: { 'data-ct-tag-id': entry.id },
        }, cells);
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
