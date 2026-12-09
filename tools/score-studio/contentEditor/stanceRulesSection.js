// The Stance rules section of Game rules: the approved stance list as dense rows, with a
// contextual bar for the selected rows and a modal per stance. Saves through the same store.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { ApplyStudioStanceOverrides } from '../studio/studioCore.js';
import {
    Button,
    El,
} from './dom.js';
import { ContentSection } from './contentSection.js';
import { StanceRulesModel } from './stanceRulesModel.js';
import { StanceRulesDialogs } from './stanceRulesDialogs.js';
import {
    DomTag,
    DomEvent,
    InputType,
} from '../studio/kit/dom.js';

const STYLESHEET_REL = 'stylesheet';
const CONFIG_FILE = 'stanceRules.json';
const REPO_ROOT_FROM_HERE = '../../../';
const KIND_TAG = 'tag';
const REMOVE_MARK = '×';

async function fetchJson(fileName)
{
    const response = await fetch(new URL(fileName, import.meta.url));
    return response.json();
}

function loadStylesheet(fileName)
{
    document.head.append(El('link', {
        attributes: {
            rel: STYLESHEET_REL,
            href: String(new URL(`./${fileName}`, import.meta.url)),
        },
    }));
}

export class StanceRulesSection extends ContentSection
{
    constructor(options)
    {
        super(options);
        this.section = options.config;
        this.pickedIds = new Set();
        this.rulesConfig = null;
    }

    async Load()
    {
        this.pickedIds.clear();
        if (!this.rulesConfig)
        {
            this.rulesConfig = await fetchJson(`./${CONFIG_FILE}`);
            loadStylesheet(this.rulesConfig.stylesheet);
            const fieldsFile = `${REPO_ROOT_FROM_HERE}${this.rulesConfig.fieldsFile}`;
            this.fields = (await fetchJson(fieldsFile)).stanceEntry;
            this.model = new StanceRulesModel(
                this.store,
                this.rulesConfig,
                this.section.file,
            );
        }
        await this.model.Load();
        this.dialogs = new StanceRulesDialogs({
            settings: this.rulesConfig,
            fields: this.fields,
            model: this.model,
            onChange: () =>
            {
                this.NotifyChanged();
                this.Render();
            },
        });
        this.SyncRuntime();
        return super.Load();
    }

    SyncRuntime()
    {
        if (this.model)
        {
            ApplyStudioStanceOverrides(
                this.model.List(),
                this.model.Settings(),
            );
        }
    }

    NotifyChanged()
    {
        this.SyncRuntime();
        if (globalThis.window?.dispatchEvent && this.rulesConfig?.eventName)
        {
            window.dispatchEvent(new Event(this.rulesConfig.eventName));
        }
    }

    ApplyJson(edited)
    {
        super.ApplyJson(edited);
        this.NotifyChanged();
    }

    get words()
    {
        return this.rulesConfig.text;
    }

    get rulesClasses()
    {
        return this.rulesConfig.classes;
    }

    // The settings form under the list redraws with it, so both read the same bundle.
    Render()
    {
        this.RenderForm();
    }

    FormFields(entry)
    {
        if (this.showJson)
        {
            return super.FormFields(entry);
        }
        return [
            this.ListBlock(),
            ...super.FormFields(entry),
        ];
    }

    ListBlock()
    {
        const list = this.model.List();
        const stillListed = [...this.pickedIds].filter(id => list.some(row => row.id === id));
        this.pickedIds = new Set(stillListed);
        return El(
            DomTag.Div,
            { className: this.rulesClasses.root },
            [
                this.PresetBar(),
                this.Toolbar(list),
                this.SelectedBar(list),
                this.ProblemBlock(list),
                this.Rows(list),
            ],
        );
    }

    PresetBar()
    {
        const presets = this.model.Presets();
        const activeId = this.model.ActivePresetId();
        const { builtInPrefix, builtIns } = this.rulesConfig.preset;
        const placeholder = El(DomTag.Option, {
            text: this.words.presetCustomPlaceholder,
            attributes: { value: '' },
        });
        const customOptions = Object.entries(presets).map(([id, preset]) => El(DomTag.Option, {
            text: preset.name || id,
            attributes: { value: id },
        }));
        const builtInOptions = builtIns.map(item => El(DomTag.Option, {
            text: item.label,
            attributes: { value: `${builtInPrefix}${item.id}` },
        }));
        const select = El(DomTag.Select, { className: this.rulesClasses.select }, [
            placeholder,
            ...customOptions,
            ...builtInOptions,
        ]);
        select.value = activeId;
        select.addEventListener(DomEvent.Change, () => this.PickPreset(select.value));
        const buttons = [
            this.ActionButton(
                this.words.savePreset,
                () => this.dialogs.SavePreset(),
                this.words.savePresetTitle,
            ),
        ];
        if (activeId)
        {
            buttons.push(this.ActionButton(
                this.words.deletePreset,
                () => this.dialogs.ConfirmDeletePreset(activeId, presets[activeId]?.name || activeId),
            ));
        }
        return El(DomTag.Div, { className: this.rulesClasses.presetBar }, [
            select,
            ...buttons,
        ]);
    }

    PickPreset(value)
    {
        if (!value)
        {
            return;
        }
        const { builtInPrefix } = this.rulesConfig.preset;
        if (value.startsWith(builtInPrefix))
        {
            this.model.ApplyBuiltIn(value.slice(builtInPrefix.length));
        }
        else
        {
            this.model.ApplyPreset(value);
        }
        this.NotifyChanged();
        this.Render();
    }

    // Edits in the settings form below can change what reads and predictions name, so this redraws.
    ProblemBlock(list)
    {
        this.problemHost = El(DomTag.Div, {}, this.ProblemLines(list));
        return this.problemHost;
    }

    AfterChange()
    {
        super.AfterChange();
        this.NotifyChanged();
        this.problemHost?.replaceChildren(...this.ProblemLines(this.model.List()));
    }

    ProblemLines(list)
    {
        return this.model.Problems(list).map(problem => El(DomTag.Div, {
            className: this.rulesClasses.problem,
            text: FillTemplate(this.words.problems[problem.code], {
                id: problem.id ?? '',
                stance: problem.stance ?? '',
            }),
        }));
    }

    Toolbar(list)
    {
        const enabled = list.filter(entry => entry.enabled !== false).length;
        const summary = FillTemplate(
            this.words.summary,
            {
                enabled,
                total: list.length,
            },
        );
        return El(DomTag.Div, { className: this.rulesClasses.toolbar }, [
            this.ActionButton(this.words.add, () => this.AddStance(), this.words.addTitle),
            this.ActionButton(this.words.addTag, () => this.AddTag(), this.words.addTagTitle),
            this.TemplateSelect(),
            El(DomTag.Span, {
                className: this.rulesClasses.summary,
                text: summary,
            }),
        ]);
    }

    ActionButton(label, onClick, title = '')
    {
        return Button(
            label,
            this.rulesClasses.button,
            onClick,
            title,
        );
    }

    MoreMenuEntries()
    {
        return [
            {
                label: this.words.selectAll,
                run: () => this.SelectAll(this.model.List()),
            },
            {
                label: this.words.selectNone,
                run: () => this.SelectNone(),
            },
        ];
    }

    // The contextual bar shows only while rows are selected.
    SelectedBar(list)
    {
        if (!this.pickedIds.size)
        {
            return El(DomTag.Div);
        }
        const ids = [...this.pickedIds];
        const count = FillTemplate(this.words.selected, { count: ids.length });
        const buttons = [
            this.ActionButton(this.words.delete, () => this.dialogs.ConfirmDelete(list, ids)),
            this.ActionButton(this.words.duplicate, () => this.Duplicate(ids)),
            this.ActionButton(this.words.saveTemplate, () => this.dialogs.SaveTemplate(list, ids)),
            this.ActionButton(this.words.copyWeights, () => this.dialogs.CopyWeights(list, ids)),
        ];
        return El(
            DomTag.Div,
            { className: this.rulesClasses.barSelected },
            [
                El(DomTag.Span, { text: count }),
                ...buttons,
            ],
        );
    }

    TemplateSelect()
    {
        const names = this.dialogs.TemplateNames();
        const placeholder = El(DomTag.Option, {
            text: this.words.templatePlaceholder,
            attributes: { value: '' },
        });
        const options = names.map(name => El(DomTag.Option, {
            text: name,
            attributes: { value: name },
        }));
        const select = El(DomTag.Select, { className: this.rulesClasses.select }, [
            placeholder,
            ...options,
        ]);
        select.hidden = !names.length;
        select.title = this.words.template;
        select.addEventListener(DomEvent.Change, () => this.dialogs.AddTemplate(select.value));
        return select;
    }

    Rows(list)
    {
        const shown = list;
        return El(
            DomTag.Div,
            { className: this.rulesClasses.list },
            shown.map(entry => this.Row(entry)),
        );
    }

    RowMeta(entry)
    {
        const parts = [
            entry.kind === KIND_TAG
                ? this.words.kindTag
                : this.words.kindStance,
        ];
        const effectCount = (entry.effects || []).length;
        const triggerCount = (entry.triggers || []).length;
        if (effectCount)
        {
            parts.push(FillTemplate(this.words.rowEffects, { count: effectCount }));
        }
        if (triggerCount)
        {
            parts.push(FillTemplate(this.words.rowTriggers, { count: triggerCount }));
        }
        return parts.join(this.words.rowMetaSeparator);
    }

    Row(entry)
    {
        const isOff = entry.enabled === false;
        const rowClass = isOff
            ? this.rulesClasses.rowOff
            : this.rulesClasses.row;
        const shownName = entry.name || entry.id;
        const editTip = FillTemplate(this.words.editTip, { name: shownName });
        return El(
            DomTag.Div,
            { className: rowClass },
            [
                this.Check(
                    this.pickedIds.has(entry.id),
                    this.words.selectTip,
                    checked => this.Select(entry.id, checked),
                ),
                this.Check(
                    !isOff,
                    this.words.enabledTip,
                    checked => this.SetEnabled(entry.id, checked),
                ),
                Button(
                    shownName,
                    this.rulesClasses.name,
                    () => this.dialogs.EditStance(entry.id),
                    editTip,
                ),
                El(DomTag.Span, {
                    className: this.rulesClasses.meta,
                    text: this.RowMeta(entry),
                }),
                Button(
                    this.words.editGlyph,
                    this.rulesClasses.edit,
                    () => this.dialogs.EditStance(entry.id),
                    editTip,
                ),
                Button(
                    REMOVE_MARK,
                    this.rulesClasses.remove,
                    () => this.dialogs.ConfirmDelete(this.model.List(), [entry.id]),
                    this.words.remove,
                ),
            ],
        );
    }

    Check(checked, title, onChange)
    {
        const box = El(DomTag.Input, {
            className: this.rulesClasses.check,
            title,
            attributes: { type: InputType.checkbox },
        });
        box.checked = checked;
        box.addEventListener(DomEvent.Change, () => onChange(box.checked));
        return box;
    }

    SetEnabled(id, enabled)
    {
        this.model.SetEnabled([id], enabled);
        this.NotifyChanged();
        this.Render();
    }

    Select(id, checked)
    {
        if (checked)
        {
            this.pickedIds.add(id);
        }
        else
        {
            this.pickedIds.delete(id);
        }
        this.Render();
    }

    SelectAll(list)
    {
        this.pickedIds = new Set(list.map(entry => entry.id));
        this.Render();
    }

    SelectNone()
    {
        this.pickedIds.clear();
        this.Render();
    }

    AddStance()
    {
        this.dialogs.CreateEntry('stance');
    }

    AddTag()
    {
        this.dialogs.CreateEntry(KIND_TAG);
    }

    Duplicate(ids)
    {
        this.model.Duplicate(ids);
        this.NotifyChanged();
        this.Render();
    }
}
