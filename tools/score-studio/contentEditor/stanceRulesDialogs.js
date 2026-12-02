// The modals of the Stance rules section: edit one stance, confirm a delete, copy weights between
// stances, and save selected stances as a template. Confirmations are modals, never inline.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { UniqueStanceId } from '../../../src/model/stanceList.js';
import {
    Button,
    El,
} from './dom.js';

const DIALOG_TAG = 'dialog';
const CLOSE_EVENT = 'close';
const CHECKBOX_TYPE = 'checkbox';
const NUMBER_TYPE = 'number';
const TEXT_TYPE = 'text';
const LINE_BREAK = '\n';
const NAME_SEPARATOR = ', ';
const LIST_FIELD_TYPE = 'list';
const BOOLEAN_FIELD_TYPE = 'boolean';
const SELECT_FIELD_TYPE = 'select';
const STANCE_LIST_SOURCE = 'stances';
const EMPTY_OPTION = '';

export class StanceRulesDialogs
{
    constructor({
        settings,
        fields,
        model,
        onChange,
    })
    {
        this.settings = settings;
        this.fields = fields;
        this.model = model;
        this.onChange = onChange;
    }

    get text()
    {
        return this.settings.text;
    }

    get classes()
    {
        return this.settings.classes;
    }

    Open(children)
    {
        const dialog = El(
            DIALOG_TAG,
            { className: this.classes.dialog },
            children,
        );
        dialog.addEventListener(CLOSE_EVENT, () => dialog.remove());
        document.body.append(dialog);
        dialog.showModal();
        return dialog;
    }

    Actions(buttons)
    {
        return El('div', { className: this.classes.dialogActions }, buttons);
    }

    Field(label, control)
    {
        return El('label', { className: this.classes.field }, [
            El('span', {
                className: this.classes.fieldLabel,
                text: label,
            }),
            control,
        ]);
    }

    NamesOf(list, ids)
    {
        return list
            .filter(entry => ids.includes(entry.id))
            .map(entry => entry.name || entry.id)
            .join(NAME_SEPARATOR);
    }

    ConfirmDelete(list, ids)
    {
        const body = FillTemplate(this.text.deleteBody, { names: this.NamesOf(list, ids) });
        const dialog = this.Open([
            El('h3', { text: this.text.deleteTitle }),
            El('p', { text: body }),
        ]);
        const confirm = Button(this.text.deleteConfirm, this.classes.button, () =>
        {
            this.model.Remove(ids);
            dialog.close();
            this.onChange();
        });
        const cancel = Button(this.text.cancel, this.classes.button, () => dialog.close());
        dialog.append(this.Actions([
            cancel,
            confirm,
        ]));
    }

    // One choice of source and a ticked list of targets, then apply.
    CopyWeights(list, ids)
    {
        if (ids.length < 2)
        {
            this.Notice(this.text.copyNeedTwo);
            return;
        }
        const chosen = list.filter(entry => ids.includes(entry.id));
        const sourceSelect = El(
            'select',
            { className: this.classes.select },
            chosen.map(entry => El('option', {
                text: entry.name || entry.id,
                attributes: { value: entry.id },
            })),
        );
        const targetBoxes = new Map();
        const targetRows = chosen.map(entry => this.TargetRow(entry, targetBoxes));
        const dialog = this.Open([
            El('h3', { text: this.text.copyTitle }),
            this.Field(this.text.copySource, sourceSelect),
            El('div', { className: this.classes.radioGroup }, targetRows),
        ]);
        const refresh = () => this.SyncTargets(sourceSelect.value, targetBoxes);
        sourceSelect.addEventListener('change', refresh);
        refresh();
        const apply = Button(this.text.copyApply, this.classes.button, () =>
        {
            const targets = [...targetBoxes].filter(([, box]) => box.checked).map(([id]) => id);
            this.model.CopyWeights(sourceSelect.value, targets);
            dialog.close();
            this.onChange();
        });
        const cancel = Button(this.text.cancel, this.classes.button, () => dialog.close());
        dialog.append(this.Actions([
            cancel,
            apply,
        ]));
    }

    TargetRow(entry, targetBoxes)
    {
        const box = El('input', {
            className: this.classes.check,
            attributes: { type: CHECKBOX_TYPE },
        });
        box.checked = true;
        targetBoxes.set(entry.id, box);
        return El('label', { className: this.classes.toggle }, [
            box,
            El('span', { text: entry.name || entry.id }),
        ]);
    }

    // The source cannot be its own target.
    SyncTargets(sourceId, targetBoxes)
    {
        for (const [id, box] of targetBoxes)
        {
            const isSource = id === sourceId;
            box.disabled = isSource;
            box.checked = !isSource;
        }
    }

    Notice(message)
    {
        const dialog = this.Open([El('p', { text: message })]);
        dialog.append(this.Actions([
            Button(this.text.close, this.classes.button, () => dialog.close()),
        ]));
    }

    // Templates are named groups of stances kept in this browser, added back from the toolbar.
    Templates()
    {
        try
        {
            return JSON.parse(localStorage.getItem(this.settings.template.storage)) || {};
        }
        catch
        {
            return {};
        }
    }

    StoreTemplates(templates)
    {
        try
        {
            localStorage.setItem(this.settings.template.storage, JSON.stringify(templates));
        }
        catch
        {
            // Templates are a convenience; the list itself is saved with the game rules.
        }
    }

    TemplateNames()
    {
        return Object.keys(this.Templates());
    }

    SaveTemplate(list, ids)
    {
        const nameInput = El('input', { attributes: { type: TEXT_TYPE } });
        nameInput.value = `${this.settings.template.namePrefix} ${this.TemplateNames().length + 1}`;
        const dialog = this.Open([
            El('h3', { text: this.text.templateTitle }),
            this.Field(this.text.templateName, nameInput),
        ]);
        const save = Button(this.text.templateSave, this.classes.button, () =>
        {
            const templates = this.Templates();
            templates[nameInput.value] = list.filter(entry => ids.includes(entry.id));
            this.StoreTemplates(templates);
            dialog.close();
            this.onChange();
        });
        const cancel = Button(this.text.cancel, this.classes.button, () => dialog.close());
        dialog.append(this.Actions([
            cancel,
            save,
        ]));
    }

    // Adding a template appends copies with fresh ids, so nothing already listed changes.
    AddTemplate(name)
    {
        const entries = this.Templates()[name];
        if (!entries)
        {
            return;
        }
        let list = this.model.List();
        for (const entry of entries)
        {
            const copy = {
                ...structuredClone(entry),
                id: UniqueStanceId(list, entry.id),
            };
            delete copy.maneuver;
            if (copy.kind === 'tag')
            {
                copy.enabled = false;
            }
            list = [...list, copy];
        }
        this.model.SetList(list);
        this.onChange();
    }

    EditStance(id)
    {
        const list = this.model.List();
        const entry = list.find(candidate => candidate.id === id);
        if (!entry)
        {
            return;
        }
        const draft = structuredClone(entry);
        const readers = [];
        const visible = this.fields.fields.filter(field =>
            !field.kinds || field.kinds.includes(entry.kind));
        const rows = visible.map(field => this.FieldRow(
            field,
            draft,
            list,
            readers,
        ));
        const dialog = this.Open([
            El('h3', { text: entry.name || entry.id }),
            ...rows,
            ...this.BonusRows(draft),
        ]);
        const done = Button(this.text.close, this.classes.button, () =>
        {
            readers.forEach(read => read());
            this.model.UpdateEntry(id, draft);
            this.CommitBonuses(draft);
            dialog.close();
            this.onChange();
        });
        const cancel = Button(this.text.cancel, this.classes.button, () => dialog.close());
        dialog.append(this.Actions([
            cancel,
            done,
        ]));
    }

    FieldRow(
        field,
        draft,
        list,
        readers,
    )
    {
        const control = this.FieldControl(
            field,
            draft,
            list,
            readers,
        );
        return this.Field(field.label, control);
    }

    FieldControl(
        field,
        draft,
        list,
        readers,
    )
    {
        const value = draft[field.path];
        if (field.type === BOOLEAN_FIELD_TYPE)
        {
            const box = El('input', {
                className: this.classes.check,
                attributes: { type: CHECKBOX_TYPE },
            });
            box.checked = Boolean(value ?? field.default);
            readers.push(() =>
            {
                draft[field.path] = box.checked;
            });
            return El(
                'label',
                { className: this.classes.toggle },
                [box],
            );
        }
        if (field.type === SELECT_FIELD_TYPE)
        {
            return this.SelectControl(field, draft, readers);
        }
        if (field.type === LIST_FIELD_TYPE && field.from === STANCE_LIST_SOURCE)
        {
            return this.StanceListControl(field, draft, list, readers);
        }
        return this.TextControl(field, draft, readers);
    }

    SelectControl(field, draft, readers)
    {
        const words = field.optionWords || {};
        const blank = field.allowEmpty
            ? [El('option', { attributes: { value: EMPTY_OPTION } })]
            : [];
        const options = field.options.map(option => El('option', {
            text: words[option] ?? option,
            attributes: { value: option },
        }));
        const select = El('select', { className: this.classes.select }, [
            ...blank,
            ...options,
        ]);
        select.value = draft[field.path] ?? EMPTY_OPTION;
        readers.push(() =>
        {
            draft[field.path] = select.value || undefined;
        });
        return select;
    }

    // The stances an entry beats, picked from the other listed stances.
    StanceListControl(field, draft, list, readers)
    {
        const chosen = new Set(draft[field.path] || []);
        const others = list.filter(other => other.kind !== 'tag' && other.id !== draft.id);
        const boxes = others.map(other =>
        {
            const box = El('input', {
                className: this.classes.check,
                attributes: { type: CHECKBOX_TYPE },
            });
            box.checked = chosen.has(other.id);
            return [
                other.id,
                box,
                El('label', { className: this.classes.toggle }, [
                    box,
                    El('span', { text: other.name || other.id }),
                ]),
            ];
        });
        readers.push(() =>
        {
            draft[field.path] = boxes.filter(([, box]) => box.checked).map(([otherId]) => otherId);
        });
        return El('span', { className: this.classes.radioGroup }, boxes.map(([, , row]) => row));
    }

    TextControl(field, draft, readers)
    {
        const isList = field.type === LIST_FIELD_TYPE;
        const input = El(isList ? 'textarea' : 'input', {
            className: this.classes.control,
            attributes: isList
                ? { rows: 2 }
                : { type: TEXT_TYPE },
        });
        const value = draft[field.path];
        input.value = isList
            ? (value || []).join(LINE_BREAK)
            : (value ?? '');
        input.readOnly = Boolean(field.readOnly);
        readers.push(() =>
        {
            draft[field.path] = isList
                ? input.value.split(LINE_BREAK).map(line => line.trim()).filter(Boolean)
                : input.value;
        });
        return input;
    }

    // The bonus numbers behind the stance's bonus row, one number per key.
    BonusRows(draft)
    {
        this.bonusEdits = new Map();
        const row = this.model.BonusRows()[draft.bonusKey];
        const skip = this.fields.bonusesSkipKeys || [];
        if (!row)
        {
            return [El('p', { text: this.text.bonusesNone })];
        }
        const rows = Object.entries(row)
            .filter(([key]) => !skip.includes(key))
            .map(([key, value]) =>
            {
                const input = El('input', {
                    className: this.classes.control,
                    attributes: {
                        type: NUMBER_TYPE,
                        step: 'any',
                    },
                });
                input.value = value;
                this.bonusEdits.set(key, input);
                return this.Field(key, input);
            });
        return [
            El('h4', { text: this.text.bonusesTitle }),
            ...rows,
        ];
    }

    CommitBonuses(draft)
    {
        for (const [key, input] of this.bonusEdits)
        {
            const value = Number(input.value);
            if (Number.isFinite(value) && value !== this.model.BonusRows()[draft.bonusKey]?.[key])
            {
                this.model.SetBonusValue(draft.bonusKey, key, value);
            }
        }
    }
}
