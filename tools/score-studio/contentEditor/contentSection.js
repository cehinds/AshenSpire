// One configured section: its entry list on the left and the selected entry's form on the right.
import { RenderCardLimits } from './cardLimitsBadge.js';
import { ChargeEntryFields } from './chargedCostField.js';
import { LoadEntries } from './contentEntries.js';
import { ValueOrDefault } from './defaultFrom.js';
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { CreateElement } from './dom.js';
import { EntryList } from './entryList.js';
import { CodeMenuEntries, IconButton } from './entryHead.js';
import { BindMenu } from '../studio/workspace/kit/menu.js';
import {
    CloneJson,
    EnsuredEntryValue,
    FieldShown,
    SetFieldWithMirrors,
} from './fieldPaths.js';
import { RenderField } from './fieldRenderers.js';
import {
    ApplyPriceRules,
    FieldForCard,
    FormulaPriceControl,
    IgnoresEmpty,
    MarkGradedLine,
    RefreshFormulaPrices,
    RefusesEdit,
    ShownValueForCard,
} from './formulaPrice.js';
import { AskVisibleFields } from './fieldChooser.js';
import { FieldVisibility } from './fieldVisibility.js';
import { AdvancedGroup, SplitAdvanced } from './formKit/advancedGroup.js';
import { DecorateFieldSource, FieldSource } from './formKit/fieldSource.js';
import { ApplyControlSizes } from './formKit/controlSizes.js';
import { LoadFieldChecks, RunFieldChecks } from './formKit/fieldChecks.js';
import { ProblemSlots } from './formKit/fieldProblems.js';
import { WithLockedKeys, WithoutLockedKeys } from './lockedKeys.js';
import { FeaturePanels } from './mechanics/featurePanels.js';
import { RenderOptionListEditor } from './optionListEditor.js';
import { SectionActionRows } from './sectionActions.js';
import { Modal } from '../studio/workspace/kit/modal.js';
import { SectionTemplates } from './sectionTemplates.js';
import { SuggestionLists } from './suggestionLists.js';
import { UsersSummary } from './whereUsedPanel.js';
import { DomTag, InputType } from '../studio/kit/dom.js';

const JSON_ACCEPT = '.json,application/json';
const NON_FILE_CHARS = /[^a-zA-Z0-9_-]+/g;
const SCOPE_JOIN = '|';
const FOCUSABLE_CONTROLS = 'input, select, textarea';
const OBJECT_TYPE = 'object';
const ENTRY_PATTERN_START = '.{';

// A section's card pricing rules, or undefined for a section that prices nothing.
function sectionPricing(section)
{
    return section.config?.formulaPricing;
}

// The note for `path`, or for its entries: a map's note is keyed `<path>.{name}` (balanceNotes.js).
function noteForPath(notes, path)
{
    if (Object.hasOwn(notes, path))
    {
        return notes[path];
    }
    const entriesKey = Object.keys(notes)
        .find((key) => key.startsWith(`${path}${ENTRY_PATTERN_START}`));
    return entriesKey === undefined
        ? undefined
        : notes[entriesKey];
}

// A field without its own hint shows the entry's note for its path, so the words live once.
function withNoteHint(field, entryValue, noteKey)
{
    const notes = entryValue?.[noteKey];
    const hasNotes = notes !== null && typeof notes === OBJECT_TYPE;
    const note = hasNotes
        ? noteForPath(notes, field.path)
        : undefined;
    if (field.hint || !note)
    {
        return field;
    }
    return {
        ...field,
        hint: note,
    };
}

export class ContentSection
{
    // `config` is one resolved section; `panes` holds list, form, scroller and suggestions.
    // `problems` is the editor's FieldProblems; `sections` lets option sources name a section.
    constructor({
        config,
        fieldSets,
        store,
        panes,
        ui,
        renderers,
        templateSource,
        problems,
        sections,
        whereUsed,
        setStatus,
        visibility = new FieldVisibility(null),
    })
    {
        this.visibility = visibility;
        this.whereUsed = whereUsed;
        this.setStatus = setStatus;
        this.config = config;
        this.fieldSets = fieldSets;
        this.store = store;
        this.panes = panes;
        this.ui = ui;
        this.classes = ui.classes;
        this.renderers = renderers;
        this.problems = problems;
        this.sections = sections;
        this.kit = ui.formKit;
        this.slots = new ProblemSlots(this.kit);
        this.formScope = null;
        this.formOwner = null;
        this.entries = [];
        this.selected = null;
        this.showJson = false;
        this.suggestions = new SuggestionLists({
            host: panes.suggestions,
            store,
            prefix: ui.suggestListPrefix,
            sectionId: config.id,
            sections,
        });
        this.list = new EntryList({
            host: panes.list,
            section: config,
            ui,
            onSelect: (entry) => this.Select(entry),
            headerHost: panes.headerHost,
        });
        this.panels = config.featurePanels
            ? new FeaturePanels(this)
            : null;
        this.templates = new SectionTemplates({
            config,
            store,
            ui,
            renderers,
            templateSource,
            host: panes.newBar,
            setStatus,
            hooks: {
                entriesOf: () => this.entries,
                onCreated: (key) => this.ShowCreated(key),
                onOverridden: () => this.RenderForm(),
                partChoices: (section) => this.suggestions.Items({ section }, {}),
            },
        });
    }

    get filterText()
    {
        return this.list.filterText;
    }

    /** Loads the section's files (again, after a revert) and draws it. */
    Open()
    {
        return this.panes.latestLoad.Run(() => this.Load(), (entries) => this.Show(entries));
    }

    async Load()
    {
        const loaded = await LoadEntries(this.config, this.fieldSets, this.store);
        const entries = await ChargeEntryFields(loaded, this.store);
        await this.templates.Load(entries);
        await this.suggestions.LoadFor(entries.flatMap((entry) => entry.fields));
        await this.panels?.Load();
        await LoadFieldChecks(this.config.fieldChecks, this.CheckContext());
        return entries;
    }

    /** Draws loaded entries into the shared panes; only the newest load gets here. */
    Show(entries)
    {
        const selectedKey = this.selected?.key;
        this.entries = entries;
        this.problems.ResetChecks(`${this.config.id}${SCOPE_JOIN}`);
        entries.forEach((entry) => this.RunChecks(entry));
        const previous = entries.find((entry) => entry.key === selectedKey);
        this.selected = previous || entries[0] || null;
        this.list.Render(entries, this.selected);
        this.templates.ShowPicker();
        this.RenderForm();
    }

    // Opens the New row at once, as a menu or gallery button does for this section.
    OpenNew()
    {
        if (this.templates.templates)
        {
            this.templates.picker.Open();
        }
    }

    // Reloads the entries so a new one shows, then selects it by its list key.
    async ShowCreated(key)
    {
        this.selected = { key };
        await this.Open();
        this.list.Reveal(this.selected);
    }

    Filter(text)
    {
        this.list.Filter(text, this.entries, this.selected);
        if (this.selected)
        {
            this.list.AttachForm(this.selected, this.panes.formRow);
        }
    }

    // Selects the entry with `key`; false when this section has none.
    SelectKey(key)
    {
        const entry = this.entries.find((candidate) => candidate.key === key);
        if (!entry)
        {
            return false;
        }
        this.Select(entry);
        this.list.Reveal(entry);
        return true;
    }

    // Refused while saved files still name the entry; otherwise removed until Save writes it.
    async Delete(entry)
    {
        if (this.deleting)
        {
            return;
        }
        this.deleting = true;
        try
        {
            await this.DeleteUnused(entry);
        }
        finally
        {
            this.deleting = false;
        }
    }

    async DeleteUnused(entry)
    {
        const { text } = this.whereUsed;
        const uses = await this.store.api.WhereUsed(entry.UsageId(), entry);
        const words = {
            name: entry.Label(),
            users: UsersSummary(uses, this.whereUsed),
        };
        if (uses.length > 0)
        {
            this.setStatus(FillTemplate(text.deleteRefused, words), true);
            return;
        }
        entry.Remove();
        this.selected = null;
        await this.Open();
        this.setStatus(FillTemplate(text.deleted, words));
    }

    Select(entry)
    {
        this.selected = entry;
        this.list.MarkSelected(entry);
        this.RenderForm();
    }

    // The problems of one entry, named apart from every other section's and file's entries.
    ScopeOf(entry)
    {
        const scopeKey = [
            this.config.id,
            entry.file,
            entry.key,
        ].join(SCOPE_JOIN);
        const scope = this.problems.Scope(scopeKey);
        scope.SetHidden(this.visibility.EffectivelyHidden(this.config.id));
        return scope;
    }

    // What every field check of this section sees, besides the entry it checks.
    CheckContext()
    {
        return {
            kit: this.kit,
            sectionId: this.config.id,
            section: this.config,
            sections: this.sections,
            store: this.store,
        };
    }

    RunChecks(entry)
    {
        const context = {
            ...this.CheckContext(),
            entryKey: entry.key,
        };
        RunFieldChecks({
            names: this.config.fieldChecks,
            entryValue: entry.Read(),
            scope: this.ScopeOf(entry),
            context,
        });
    }

    // Marks the drawn form's fields with the selected entry's problems.
    ShowProblems()
    {
        if (this.selected)
        {
            this.slots.Show(this.ScopeOf(this.selected));
        }
    }

    // Drops the drawn form's field problems, stored ones too; the next form reports its own.
    Leave()
    {
        const scope = this.formScope;
        const owner = this.formOwner;
        this.formScope = null;
        this.formOwner = null;
        owner?.abort();
        scope?.ResetFields();
    }

    FieldContext(onChange, path)
    {
        const entryValue = () => this.selected.Read();
        return {
            onChange,
            path,
            refresh: () => this.RenderForm(),
            listId: (source) => this.suggestions.ListId(source, entryValue()),
            options: (source) => this.suggestions.Options(source, entryValue()),
            items: (source) => this.suggestions.Items(source, entryValue()),
            entryValue,
            root: (file) => this.store.Root(file),
            kit: this.kit,
            problems: this.ScopeOf(this.selected),
            slots: this.slots,
            setStatus: (text, isError) => this.setStatus?.(text, isError),
        };
    }

    ApplyField(field, value)
    {
        const entry = this.selected;
        if (!field.path)
        {
            entry.Write(value);
            this.AfterChange();
            return;
        }
        if (IgnoresEmpty(field, value) || RefusesEdit(field))
        {
            return;
        }
        const entryValue = EnsuredEntryValue(entry);
        SetFieldWithMirrors(entryValue, field, value);
        const redraw = ApplyPriceRules(field, entryValue, value, sectionPricing(this));
        // A joined record lives in several files; each one it reaches is marked changed.
        (entry.ChangedFiles?.() ?? [entry.file]).forEach((file) => this.store.MarkChanged(file));
        if (!redraw)
        {
            this.AfterChange();
            return;
        }
        this.RenderForm();
        this.FocusField(field.path);
    }

    // After a redraw mid-typing, the edited field keeps the keyboard.
    FocusField(path)
    {
        const index = (this.shownPaths || []).indexOf(path);
        const control = this.formBody?.children[index]?.querySelector(FOCUSABLE_CONTROLS);
        control?.focus();
    }

    ApplyJson(edited)
    {
        const entry = this.selected;
        entry.Write(WithLockedKeys(entry.Read(), edited, entry.lockedKeys));
        this.AfterChange();
    }

    AfterChange()
    {
        RefreshFormulaPrices(this.priceControls || [], this.selected.Read(), sectionPricing(this));
        this.RunChecks(this.selected);
        this.ShowProblems();
        this.list.Update(this.selected);
        if (this.limitsHost)
        {
            RenderCardLimits(this.limitsHost, this.selected.View(), this.ui);
        }
        this.panels?.Update();
    }

    ToggleJson()
    {
        this.showJson = !this.showJson;
        this.RenderForm();
    }

    LoadJsonInput(entry)
    {
        const {
            loadedJson,
            loadJsonError,
        } = this.ui.text;
        const fileInput = CreateElement(DomTag.Input, {
            attributes: {
                type: InputType.file,
                accept: JSON_ACCEPT,
                hidden: '',
            },
            on: {
                change: async () =>
                {
                    const file = fileInput.files?.[0];
                    fileInput.value = '';
                    if (!file)
                    {
                        return;
                    }
                    try
                    {
                        const parsed = JSON.parse(await file.text());
                        this.ApplyJson(parsed);
                        this.RenderForm();
                        this.setStatus?.(FillTemplate(loadedJson, {
                            file: file.name,
                            name: entry.Label(),
                        }));
                    }
                    catch (error)
                    {
                        this.setStatus?.(
                            FillTemplate(loadJsonError, { error: error.message }),
                            true,
                        );
                    }
                },
            },
        });
        this.loadJsonInput = fileInput;
        return fileInput;
    }

    ExportFileName(entry)
    {
        const { separator, extension } = this.ui.exportJsonFile;
        const parts = [
            this.config.id,
            entry.key,
        ]
            .filter(Boolean)
            .map(part => String(part).replace(NON_FILE_CHARS, separator).replace(/^-|-$/g, ''))
            .filter(Boolean);
        return `${parts.join(separator) || this.config.id}${extension}`;
    }

    ExportJson(entry = this.selected)
    {
        if (!entry)
        {
            return;
        }
        const payload = CloneJson(WithoutLockedKeys(entry.Read(), entry.lockedKeys));
        const text = `${JSON.stringify(payload, null, this.ui.sizes.jsonIndent)}\n`;
        const fileName = this.ExportFileName(entry);
        const blob = new Blob([text], { type: this.ui.exportJsonFile.mime });
        const url = URL.createObjectURL(blob);
        const link = CreateElement(DomTag.Anchor, {
            attributes: {
                href: url,
                download: fileName,
            },
        });
        document.body.append(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        this.setStatus?.(FillTemplate(this.ui.text.exportedJson, { file: fileName }));
    }

    ImportJson()
    {
        this.loadJsonInput?.click();
    }

    // What a section action's handler receives: the entry, its section and the open store.
    ActionContext(entry)
    {
        const owner = this.formOwner;
        return {
            entry,
            section: this.config,
            store: this.store,
            setStatus: (text, isError) => this.setStatus?.(text, isError),
            reload: () => this.Open(),
            signal: owner?.signal,
            ui: this.ui,
            renderers: this.renderers,
            showCreated: (key) =>
            {
                if (!owner || owner.signal.aborted || this.formOwner !== owner)
                {
                    return;
                }
                return this.ShowCreated(key);
            },
        };
    }

    /** The rows of the ⋮ menu of the entry's header; a section with none shows no ⋮. */
    MoreMenuEntries()
    {
        return [];
    }

    // The section's own rows, then the toolbar buttons its header took in (Check, Changes).
    AllMoreEntries(entry)
    {
        const hosted = this.list.isHosting
            ? this.panes.headerHost.MenuEntries()
            : [];
        return [
            ...this.EntryMenuEntries(entry),
            ...this.ChooseFieldsEntries(entry),
            ...this.MoreMenuEntries(entry),
            ...hosted,
        ];
    }

    // A section with fields lets the project choose which of them its form shows.
    ChooseFieldsEntries(entry)
    {
        const fields = entry?.fields ?? this.config.fields ?? [];
        if (!fields.length)
        {
            return [];
        }
        return [
            {
                label: this.ui.text.chooseFields,
                run: () => this.ChooseFields(fields),
            },
        ];
    }

    async ChooseFields(fields)
    {
        const kept = await AskVisibleFields({
            ui: this.ui,
            title: this.config.label || this.config.id,
            fields,
            hidden: this.visibility.Hidden(this.config.id),
        });
        if (!kept)
        {
            return;
        }
        this.visibility.Save(this.config.id, kept);
        this.RenderForm();
    }

    // The one ⋮ menu: its rows come from formKit.entryMenu in the editor's config.
    EntryMenuEntries(entry)
    {
        const rows = {
            loadJson: (item) => [this.EntryMenuRow(item, () => this.loadJsonInput?.click())],
            exportJson: (item) => [this.EntryMenuRow(item, () => this.ExportJson(entry))],
            code: () => this.CodeRows(entry),
            sectionActions: () => this.SectionActionRows(entry),
            delete: (item) => this.DeleteRows(item, entry),
        };
        return this.ui.formKit.entryMenu.items.flatMap((item) => rows[item.action](item));
    }

    EntryMenuRow(item, run)
    {
        const label = this.ui.text[item.text];
        return {
            icon: this.ui.glyphs[item.glyph],
            label,
            tip: this.ui.text[item.tip] ?? label,
            run,
        };
    }

    CodeRows(entry)
    {
        return CodeMenuEntries({
            ui: this.ui,
            config: this.config,
            entry,
            isJsonShown: this.showJson,
            onToggleJson: () => this.ToggleJson(),
            setStatus: (text, isError) => this.setStatus?.(text, isError),
        });
    }

    SectionActionRows(entry)
    {
        return SectionActionRows(this.config.actions, this.ActionContext(entry));
    }

    DeleteRows(item, entry)
    {
        if (!entry.Remove)
        {
            return [];
        }
        return [this.EntryMenuRow(item, () => this.ConfirmDelete(entry))];
    }

    async ConfirmDelete(entry)
    {
        const { text } = this.ui;
        const confirmed = await Modal({
            title: FillTemplate(text.deleteConfirmTitle, { name: entry.Label() }),
            text: text.deleteConfirmText,
            confirm: text.deleteConfirm,
            danger: true,
        });
        if (!confirmed)
        {
            return;
        }
        this.Delete(entry).catch((error) => this.setStatus(error.message, true));
    }

    MoreButton(entry)
    {
        if (!this.AllMoreEntries(entry).length)
        {
            return null;
        }
        const button = IconButton(
            this.classes.moreButton,
            this.ui.text.moreMark,
            this.ui.text.more,
        );
        BindMenu(button, () => this.AllMoreEntries(entry));
        return button;
    }

    // The icons sit in the open entry's accordion header, right of its title.
    HeaderIcons(entry)
    {
        this.LoadJsonInput(entry);
        return [this.MoreButton(entry)].filter(Boolean);
    }

    FormHead(entry)
    {
        this.limitsHost = this.config.cardLimits
            ? CreateElement(DomTag.Div, { className: this.classes.limitsHost })
            : null;
        const icons = this.HeaderIcons(entry);
        const slot = this.list.ActionsSlot(entry);
        this.list.SetActions(entry, icons);
        const rest = [
            ...this.templates.HeadLines(entry),
            this.limitsHost,
        ].filter(Boolean);
        const inRow = slot
            ? rest
            : [...rest, ...icons];
        if (!inRow.length)
        {
            return null;
        }
        return CreateElement(
            DomTag.Div,
            { className: this.classes.formHead },
            inRow,
        );
    }

    FormFields(entry)
    {
        if (this.showJson)
        {
            const visible = CloneJson(WithoutLockedKeys(entry.Read(), entry.lockedKeys));
            const jsonPath = this.ui.jsonField.path;
            const context = this.FieldContext((edited) => this.ApplyJson(edited), jsonPath);
            return [RenderField(this.renderers, this.ui, this.ui.jsonField, visible, context)];
        }
        this.priceControls = [];
        const hidden = this.visibility.EffectivelyHidden(this.config.id);
        const shown = entry.fields
            .filter((field) => !hidden.has(field.path))
            .filter((field) => FieldShown(field, entry.Read()));
        this.shownPaths = shown.map((field) => field.path);
        const { ordinary, advanced } = SplitAdvanced(shown);
        const lineOf = (configured) =>
        {
            const noted = withNoteHint(configured, entry.Read(), this.ui.noteKey);
            const field = FieldForCard(noted, entry.Read(), sectionPricing(this));
            const context = this.FieldContext((value) => this.ApplyField(field, value), field.path);
            const ownValue = ShownValueForCard(field, entry.Read(), sectionPricing(this));
            const value = ValueOrDefault(field, ownValue, this.store);
            const line = this.templates.FieldLine(entry, field, context)
                ?? RenderField(this.renderers, this.ui, field, value, context);
            this.KeepPriceControl(field, line);
            MarkGradedLine(field, line, sectionPricing(this));
            this.DecorateSource(entry, field, line, ownValue);
            return line;
        };
        const group = AdvancedGroup(this.ui, advanced.map(lineOf));
        return [...ordinary.map(lineOf), group].filter(Boolean);
    }

    // The source tag, the override dot and Reset to inherited, for sections that know a source.
    DecorateSource(entry, field, line, own)
    {
        const source = FieldSource(this.ui, this.config.id, entry.key, field.path);
        DecorateFieldSource(this.ui, line, source, {
            own,
            reset: () =>
            {
                this.ApplyField(field, undefined);
                this.RenderForm();
            },
        });
    }

    // A formula price follows every other edit to the card, so its control is refreshed later.
    KeepPriceControl(field, line)
    {
        const control = FormulaPriceControl(field, line);
        if (control)
        {
            this.priceControls.push(control);
        }
    }

    // The on/off list editor for a section whose rows carry a flag, drawn in the bar under the
    // toolbar so it shows with every row folded.
    ShowOptionList()
    {
        if (!this.config.optionList)
        {
            return;
        }

        this.panes.optionBar.replaceChildren(RenderOptionListEditor({
            store: this.store,
            file: this.config.file,
            kind: this.config.optionList,
            onChange: () => this.Open(),
        }));
    }

    RenderForm()
    {
        const entry = this.selected;
        this.Leave();
        this.panes.whereUsed.Show(entry);
        if (!entry)
        {
            this.ShowOptionList();
            this.panes.form.replaceChildren();
            this.list.AttachForm(null, this.panes.formRow);
            return;
        }
        const scrollTop = this.panes.scroller.scrollTop;
        this.formOwner = new AbortController();
        this.formScope = this.ScopeOf(entry);
        this.formScope.ResetFields();
        this.slots = new ProblemSlots(this.kit);
        this.formBody = CreateElement(
            DomTag.Div,
            { className: this.classes.formBody },
            this.FormFields(entry),
        );
        ApplyControlSizes(this.formBody, this.ui);
        const parts = [
            this.FormHead(entry),
            this.formBody,
            this.panels?.Render(),
        ];
        this.ShowOptionList();
        this.panes.form.replaceChildren(...parts.filter(Boolean));
        this.list.AttachForm(entry, this.panes.formRow);
        this.panes.scroller.scrollTop = scrollTop;
        this.AfterChange();
    }
}
