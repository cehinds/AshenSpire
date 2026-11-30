// The Stance rules section of Game rules: the approved stance list as dense rows, with a
// contextual bar for the selected rows and a modal per stance. Saves through the same store.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import {
    Button,
    El,
} from './dom.js';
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

export class StanceRulesSection
{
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
        this.selected = new Set();
        this.settings = null;
        this.filterText = '';
    }

    Open()
    {
        return this.panes.latestLoad.Run(() => this.Load(), () => this.Render());
    }

    async Load()
    {
        if (!this.settings)
        {
            this.settings = await fetchJson(new URL(`./${CONFIG_FILE}`, import.meta.url));
            loadStylesheet(this.settings.stylesheet);
            const fieldsUrl = new URL(
                `${REPO_ROOT_FROM_HERE}${this.settings.fieldsFile}`,
                import.meta.url,
            );
            this.fields = (await fetchJson(fieldsUrl)).stanceEntry;
            this.model = new StanceRulesModel(
                this.store,
                this.settings,
                this.section.file,
            );
        }
        await this.model.Load();
        this.dialogs = new StanceRulesDialogs({
            settings: this.settings,
            fields: this.fields,
            model: this.model,
            onChange: () => this.Render(),
        });
    }

    Filter(text)
    {
        this.filterText = text;
        this.Render();
    }

    ShowProblems()
    {
        this.Render();
    }

    Leave()
    {
        this.selected.clear();
    }

    SelectKey()
    {
        return false;
    }

    get text()
    {
        return this.settings.text;
    }

    get classes()
    {
        return this.settings.classes;
    }

    Render()
    {
        if (!this.model)
        {
            return;
        }
        const list = this.model.List();
        const stillListed = [...this.selected].filter(id => list.some(row => row.id === id));
        this.selected = new Set(stillListed);
        this.panes.list.replaceChildren();
        this.panes.whereUsed?.Show(null);
        this.panes.form.replaceChildren(El(
            'div',
            { className: this.classes.root },
            [
                this.Toolbar(list),
                this.SelectedBar(list),
                ...this.ProblemLines(list),
                this.Rows(list),
            ],
        ));
    }

    ProblemLines(list)
    {
        return this.model.Problems(list).map(problem => El('div', {
            className: this.classes.problem,
            text: FillTemplate(this.text.problems[problem.code], { id: problem.id ?? '' }),
        }));
    }

    Toolbar(list)
    {
        const enabled = list.filter(entry => entry.enabled !== false).length;
        const summary = FillTemplate(
            this.text.summary,
            {
                enabled,
                total: list.length,
            },
        );
        return El('div', { className: this.classes.toolbar }, [
            this.ActionButton(this.text.selectAll, () => this.SelectAll(list)),
            this.ActionButton(this.text.selectNone, () => this.SelectNone()),
            this.ActionButton(this.text.add, () => this.AddStance()),
            this.TemplateSelect(),
            El('span', {
                className: this.classes.summary,
                text: summary,
            }),
        ]);
    }

    ActionButton(label, onClick)
    {
        return Button(
            label,
            this.classes.button,
            onClick,
        );
    }

    // The contextual bar shows only while rows are selected.
    SelectedBar(list)
    {
        if (!this.selected.size)
        {
            return El('div');
        }
        const ids = [...this.selected];
        const count = FillTemplate(this.text.selected, { count: ids.length });
        const buttons = [
            this.ActionButton(this.text.delete, () => this.dialogs.ConfirmDelete(list, ids)),
            this.ActionButton(this.text.duplicate, () => this.Duplicate(ids)),
            this.ActionButton(this.text.saveTemplate, () => this.dialogs.SaveTemplate(list, ids)),
            this.ActionButton(this.text.copyWeights, () => this.dialogs.CopyWeights(list, ids)),
        ];
        return El(
            'div',
            { className: this.classes.barSelected },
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
            text: this.text.templatePlaceholder,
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
        select.title = this.text.template;
        select.addEventListener('change', () => this.dialogs.AddTemplate(select.value));
        return select;
    }

    Rows(list)
    {
        const wanted = this.filterText.trim().toLowerCase();
        const shown = list.filter(entry =>
            `${entry.id} ${entry.name}`.toLowerCase().includes(wanted));
        return El(
            'div',
            { className: this.classes.list },
            shown.map(entry => this.Row(entry)),
        );
    }

    Row(entry)
    {
        const isOff = entry.enabled === false;
        const rowClass = isOff
            ? this.classes.rowOff
            : this.classes.row;
        const kindWord = entry.kind === KIND_TAG
            ? this.text.kindTag
            : this.text.kindStance;
        const shownName = entry.name || entry.id;
        return El(
            'div',
            { className: rowClass },
            [
                this.Check(
                    this.selected.has(entry.id),
                    this.text.selectTip,
                    checked => this.Select(entry.id, checked),
                ),
                this.Check(
                    !isOff,
                    this.text.enabledTip,
                    checked => this.SetEnabled(entry.id, checked),
                ),
                Button(
                    shownName,
                    this.classes.name,
                    () => this.dialogs.EditStance(entry.id),
                    FillTemplate(this.text.editTip, { name: shownName }),
                ),
                El('span', {
                    className: this.classes.meta,
                    text: kindWord,
                }),
                Button(
                    REMOVE_MARK,
                    this.classes.remove,
                    () => this.dialogs.ConfirmDelete(this.model.List(), [entry.id]),
                    this.text.remove,
                ),
            ],
        );
    }

    Check(checked, title, onChange)
    {
        const box = El('input', {
            className: this.classes.check,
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
            this.selected.add(id);
        }
        else
        {
            this.selected.delete(id);
        }
        this.Render();
    }

    SelectAll(list)
    {
        this.selected = new Set(list.map(entry => entry.id));
        this.Render();
    }

    SelectNone()
    {
        this.selected.clear();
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
