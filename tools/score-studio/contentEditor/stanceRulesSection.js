// The Stance rules section of Game rules: the approved stance list as dense rows, with a
// contextual bar for the selected rows and a modal per stance. Saves through the same store.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import {
    Button,
    El,
} from './dom.js';
import { ContentSection } from './contentSection.js';
import { StanceRulesModel } from './stanceRulesModel.js';
import { StanceRulesDialogs } from './stanceRulesDialogs.js';

const STYLESHEET_REL = 'stylesheet';
const CONFIG_FILE = 'stanceRules.json';
const REPO_ROOT_FROM_HERE = '../../../';
const KIND_TAG = 'tag';
const CHECKBOX_TYPE = 'checkbox';
const REMOVE_MARK = '×';

async function fetchJson(url)
{
    const response = await fetch(url);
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
        if (!this.rulesConfig)
        {
            this.rulesConfig = await fetchJson(new URL(`./${CONFIG_FILE}`, import.meta.url));
            loadStylesheet(this.rulesConfig.stylesheet);
            const fieldsUrl = new URL(
                `${REPO_ROOT_FROM_HERE}${this.rulesConfig.fieldsFile}`,
                import.meta.url,
            );
            this.fields = (await fetchJson(fieldsUrl)).stanceEntry;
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
            onChange: () => this.Render(),
        });
        return super.Load();
    }

    Leave()
    {
        this.pickedIds.clear();
        super.Leave();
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
            'div',
            { className: this.rulesClasses.root },
            [
                this.Toolbar(list),
                this.SelectedBar(list),
                this.ProblemBlock(list),
                this.Rows(list),
            ],
        );
    }

    // Edits in the settings form below can change what reads and predictions name, so this redraws.
    ProblemBlock(list)
    {
        this.problemHost = El('div', {}, this.ProblemLines(list));
        return this.problemHost;
    }

    AfterChange()
    {
        super.AfterChange();
        this.problemHost?.replaceChildren(...this.ProblemLines(this.model.List()));
    }

    ProblemLines(list)
    {
        return this.model.Problems(list).map(problem => El('div', {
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
        return El('div', { className: this.rulesClasses.toolbar }, [
            this.ActionButton(this.words.selectAll, () => this.SelectAll(list)),
            this.ActionButton(this.words.selectNone, () => this.SelectNone()),
            this.ActionButton(this.words.add, () => this.AddStance()),
            this.TemplateSelect(),
            El('span', {
                className: this.rulesClasses.summary,
                text: summary,
            }),
        ]);
    }

    ActionButton(label, onClick)
    {
        return Button(
            label,
            this.rulesClasses.button,
            onClick,
        );
    }

    // The contextual bar shows only while rows are selected.
    SelectedBar(list)
    {
        if (!this.pickedIds.size)
        {
            return El('div');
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
            'div',
            { className: this.rulesClasses.barSelected },
            [
                El('span', { text: count }),
                ...buttons,
            ],
        );
    }

    TemplateSelect()
    {
        const names = this.dialogs.TemplateNames();
        const placeholder = El('option', {
            text: this.words.templatePlaceholder,
            attributes: { value: '' },
        });
        const options = names.map(name => El('option', {
            text: name,
            attributes: { value: name },
        }));
        const select = El('select', {}, [
            placeholder,
            ...options,
        ]);
        select.hidden = !names.length;
        select.title = this.words.template;
        select.addEventListener('change', () => this.dialogs.AddTemplate(select.value));
        return select;
    }

    Rows(list)
    {
        const shown = list;
        return El(
            'div',
            { className: this.rulesClasses.list },
            shown.map(entry => this.Row(entry)),
        );
    }

    Row(entry)
    {
        const isOff = entry.enabled === false;
        const rowClass = isOff
            ? this.rulesClasses.rowOff
            : this.rulesClasses.row;
        const kindWord = entry.kind === KIND_TAG
            ? this.words.kindTag
            : this.words.kindStance;
        const shownName = entry.name || entry.id;
        return El(
            'div',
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
                    FillTemplate(this.words.editTip, { name: shownName }),
                ),
                El('span', {
                    className: this.rulesClasses.meta,
                    text: kindWord,
                }),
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
        const box = El('input', {
            className: this.rulesClasses.check,
            title,
            attributes: { type: CHECKBOX_TYPE },
        });
        box.checked = checked;
        box.addEventListener('change', () => onChange(box.checked));
        return box;
    }

    SetEnabled(id, enabled)
    {
        this.model.SetEnabled([id], enabled);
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
        this.model.Add();
        this.Render();
    }

    Duplicate(ids)
    {
        this.model.Duplicate(ids);
        this.Render();
    }
}
