// The modals of the Stance rules section: create/edit a stance or tag (with live kind
// switching, searchable pickers, and card-constructor triggers), confirm deletes, copy
// weights, save local templates, and save/delete named stance ruleset presets.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { UniqueStanceId } from '../../../src/model/stanceList.js';
import {
    OffFeatureKinds,
    SkippedWithOffFeature,
} from '../studio/features/offFeatureFilter.js';
import {
    BonusRowPicker,
    CombatEffectsEditor,
    RelatedTagsEditor,
    StanceTriggersEditor,
} from './stanceEntryEditors.js';
import {
    Button,
    El,
} from './dom.js';
import {
    DomTag,
    DomEvent,
    InputType,
} from '../studio/kit/dom.js';

const LINE_BREAK = '\n';
const NAME_SEPARATOR = ', ';
const LIST_FIELD_TYPE = 'list';
const BOOLEAN_FIELD_TYPE = 'boolean';
const SELECT_FIELD_TYPE = 'select';
const BONUS_ROW_FIELD_TYPE = 'bonusRow';
const TAG_CHIPS_FIELD_TYPE = 'tagChips';
const COMBAT_EFFECTS_FIELD_TYPE = 'combatEffects';
const TRIGGERS_FIELD_TYPE = 'triggers';
const STANCE_LIST_SOURCE = 'stances';
const EMPTY_OPTION = '';
const KIND_PATH = 'kind';
const ID_PATH = 'id';
const NAME_PATH = 'name';
const MANEUVER_PATH = 'maneuver';
const KIND_TAG = 'tag';
const NON_ALNUM = /[^a-zA-Z0-9]+/g;

function slugOf(name)
{
    const words = String(name || '').trim().split(NON_ALNUM).filter(Boolean);
    if (!words.length)
    {
        return '';
    }
    return words
        .map((word, index) => index === 0
            ? word.toLowerCase()
            : `${word[0].toUpperCase()}${word.slice(1).toLowerCase()}`)
        .join('');
}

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
            DomTag.Dialog,
            { className: this.classes.dialog },
            children,
        );
        dialog.addEventListener(DomEvent.Close, () => dialog.remove());
        document.body.append(dialog);
        dialog.showModal();
        return dialog;
    }

    Actions(buttons)
    {
        return El(DomTag.Div, { className: this.classes.dialogActions }, buttons);
    }

    Field(label, control, hint = '')
    {
        return El(DomTag.Label, { className: this.classes.field, title: hint }, [
            El(DomTag.Span, {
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
            El(DomTag.Heading3, { text: this.text.deleteTitle }),
            El(DomTag.Paragraph, { text: body }),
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

    SavePreset()
    {
        const presets = this.model.Presets();
        const activeId = this.model.ActivePresetId();
        const defaultName = activeId
            ? presets[activeId]?.name || activeId
            : FillTemplate(this.text.presetDefaultName, {
                count: Object.keys(presets).length + 1,
            });
        const nameInput = El(DomTag.Input, {
            className: this.classes.control,
            attributes: {
                type: InputType.text,
                placeholder: this.text.presetNamePlaceholder,
            },
        });
        nameInput.value = defaultName;
        const problem = El(DomTag.Div, { className: this.classes.problem });
        const dialog = this.Open([
            El(DomTag.Heading3, { text: this.text.presetTitle }),
            this.Field(this.text.presetName, nameInput),
            problem,
        ]);
        const save = Button(this.text.presetSave, this.classes.primaryButton, () =>
        {
            const name = nameInput.value.trim();
            if (!name)
            {
                problem.textContent = this.text.presetNeedName;
                return;
            }
            const overwriteId = activeId && presets[activeId]?.name === name
                ? activeId
                : '';
            this.model.SavePreset(name, overwriteId);
            dialog.close();
            this.onChange();
        });
        const cancel = Button(this.text.cancel, this.classes.button, () => dialog.close());
        dialog.append(this.Actions([
            cancel,
            save,
        ]));
    }

    ConfirmDeletePreset(presetId, presetName)
    {
        const body = FillTemplate(this.text.presetDeleteBody, { name: presetName });
        const dialog = this.Open([
            El(DomTag.Heading3, { text: this.text.presetDeleteTitle }),
            El(DomTag.Paragraph, { text: body }),
        ]);
        const confirm = Button(this.text.deleteConfirm, this.classes.button, () =>
        {
            this.model.DeletePreset(presetId);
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
            DomTag.Select,
            { className: this.classes.select },
            chosen.map(entry => El(DomTag.Option, {
                text: entry.name || entry.id,
                attributes: { value: entry.id },
            })),
        );
        const targetBoxes = new Map();
        const targetRows = chosen.map(entry => this.TargetRow(entry, targetBoxes));
        const dialog = this.Open([
            El(DomTag.Heading3, { text: this.text.copyTitle }),
            this.Field(this.text.copySource, sourceSelect),
            El(DomTag.Div, { className: this.classes.radioGroup }, targetRows),
        ]);
        const refresh = () => this.SyncTargets(sourceSelect.value, targetBoxes);
        sourceSelect.addEventListener(DomEvent.Change, refresh);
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
        const box = El(DomTag.Input, {
            className: this.classes.check,
            attributes: { type: InputType.checkbox },
        });
        box.checked = true;
        targetBoxes.set(entry.id, box);
        return El(DomTag.Label, { className: this.classes.toggle }, [
            box,
            El(DomTag.Span, { text: entry.name || entry.id }),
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
        const dialog = this.Open([El(DomTag.Paragraph, { text: message })]);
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
        const nameInput = El(DomTag.Input, {
            className: this.classes.control,
            attributes: { type: InputType.text },
        });
        nameInput.value = `${this.settings.template.namePrefix} ${this.TemplateNames().length + 1}`;
        const dialog = this.Open([
            El(DomTag.Heading3, { text: this.text.templateTitle }),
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
            if (copy.kind === KIND_TAG)
            {
                copy.enabled = false;
            }
            list = [...list, copy];
        }
        this.model.SetList(list);
        this.onChange();
    }

    CreateEntry(kind)
    {
        const list = this.model.List();
        const isTag = kind === KIND_TAG;
        const base = structuredClone(isTag
            ? this.settings.newTagEntry
            : this.settings.newEntry);
        const id = UniqueStanceId(list, base.idPrefix);
        delete base.idPrefix;
        const draft = {
            ...base,
            id,
            name: isTag
                ? this.text.newTagName
                : this.text.newName,
            ...(isTag ? { maneuver: id } : {}),
        };
        this.OpenEntryModal(draft, {
            list,
            isNew: true,
            originalId: null,
        });
    }

    EditStance(id)
    {
        const list = this.model.List();
        const entry = list.find(candidate => candidate.id === id);
        if (!entry)
        {
            return;
        }
        this.OpenEntryModal(structuredClone(entry), {
            list,
            isNew: false,
            originalId: id,
        });
    }

    OpenEntryModal(
        draft,
        {
            list,
            isNew,
            originalId,
        },
    )
    {
        const baseReaders = [];
        let kindReaders = [];
        const kindHost = El(DomTag.Div, { className: this.classes.kindHost });
        const bonusesHost = El(DomTag.Div, { className: this.classes.bonusesHost });
        const problem = El(DomTag.Div, { className: this.classes.problem });
        const controlsByPath = new Map();
        const refreshKindFields = () =>
        {
            kindReaders = [];
            const kindFields = this.fields.fields.filter(field =>
                Array.isArray(field.kinds) && field.kinds.includes(draft.kind));
            const nodes = kindFields.map(field => this.FieldNode(
                field,
                draft,
                list,
                kindReaders,
                refreshKindFields,
                refreshBonuses,
                controlsByPath,
            ));
            kindHost.replaceChildren(...nodes);
        };
        const refreshBonuses = () =>
        {
            bonusesHost.replaceChildren(...this.BonusRows(draft));
        };
        const sharedFields = this.fields.fields.filter(field => !field.kinds);
        const headerNodes = [];
        const tailNodes = [];
        const specialTypes = new Set([
            TAG_CHIPS_FIELD_TYPE,
            COMBAT_EFFECTS_FIELD_TYPE,
            TRIGGERS_FIELD_TYPE,
        ]);
        for (const field of sharedFields)
        {
            const node = this.FieldNode(
                field,
                draft,
                list,
                baseReaders,
                refreshKindFields,
                refreshBonuses,
                controlsByPath,
            );
            if (specialTypes.has(field.type))
            {
                tailNodes.push(node);
            }
            else
            {
                headerNodes.push(node);
            }
        }
        if (isNew)
        {
            this.WireAutoSlug(controlsByPath, draft, list);
        }
        refreshKindFields();
        refreshBonuses();
        const heading = isNew
            ? this.text.newModalTitle
            : (draft.name || draft.id);
        const dialog = this.Open([
            El(DomTag.Heading3, { text: heading }),
            ...headerNodes,
            kindHost,
            bonusesHost,
            ...tailNodes,
            problem,
        ]);
        const done = Button(this.text.close, this.classes.primaryButton, () =>
        {
            baseReaders.forEach(read => read());
            kindReaders.forEach(read => read());
            const error = this.ValidateEntry(draft, list, originalId);
            if (error)
            {
                problem.textContent = error;
                return;
            }
            this.CleanEntry(draft);
            if (isNew)
            {
                this.model.AddEntry(draft);
            }
            else
            {
                this.model.UpdateEntry(originalId, draft);
            }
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

    WireAutoSlug(controlsByPath, draft, list)
    {
        const nameInput = controlsByPath.get(NAME_PATH);
        const idInput = controlsByPath.get(ID_PATH);
        if (!nameInput || !idInput)
        {
            return;
        }
        let idTouched = false;
        idInput.addEventListener(DomEvent.Input, () =>
        {
            idTouched = true;
        });
        nameInput.addEventListener(DomEvent.Input, () =>
        {
            if (idTouched)
            {
                return;
            }
            const slug = slugOf(nameInput.value);
            if (!slug)
            {
                return;
            }
            const nextId = UniqueStanceId(list, slug);
            idInput.value = nextId;
            draft.id = nextId;
            const maneuverInput = controlsByPath.get(MANEUVER_PATH);
            if (draft.kind === KIND_TAG && maneuverInput && !maneuverInput.dataset.touched)
            {
                maneuverInput.value = nextId;
                draft.maneuver = nextId;
            }
        });
    }

    ValidateEntry(draft, list, originalId)
    {
        const id = String(draft.id || '').trim();
        draft.id = id;
        if (!id)
        {
            return this.text.errorEmptyId;
        }
        const pattern = new RegExp(this.fields.idPattern || '^[a-z][a-zA-Z0-9]*$');
        if (!pattern.test(id))
        {
            return FillTemplate(this.text.errorBadId, { id });
        }
        const duplicate = list.some(entry => entry.id === id && entry.id !== originalId);
        if (duplicate)
        {
            return FillTemplate(this.text.errorDuplicateId, { id });
        }
        return null;
    }

    CleanEntry(draft)
    {
        if (draft.kind === KIND_TAG)
        {
            delete draft.neutral;
            delete draft.beats;
            draft.maneuver = String(draft.maneuver || draft.id).trim();
        }
        else
        {
            delete draft.maneuver;
            draft.neutral = Boolean(draft.neutral);
            draft.beats = Array.isArray(draft.beats)
                ? draft.beats
                : [];
        }
        if (!draft.bonusKey)
        {
            delete draft.bonusKey;
        }
        if (!draft.icon)
        {
            delete draft.icon;
        }
        if (!draft.triggers?.length)
        {
            delete draft.triggers;
        }
    }

    FieldNode(
        field,
        draft,
        list,
        readers,
        onKindChange,
        onBonusChange,
        controlsByPath,
    )
    {
        if (field.type === TAG_CHIPS_FIELD_TYPE)
        {
            return RelatedTagsEditor({
                draft,
                label: field.label,
                text: this.text,
                classes: this.classes,
                editor: this.settings.editor,
            });
        }
        if (field.type === COMBAT_EFFECTS_FIELD_TYPE)
        {
            return CombatEffectsEditor({
                draft,
                label: field.label,
                text: this.text,
                classes: this.classes,
                editor: this.settings.editor,
            });
        }
        if (field.type === TRIGGERS_FIELD_TYPE)
        {
            return StanceTriggersEditor({
                draft,
                text: this.text,
                classes: this.classes,
            });
        }
        const control = this.FieldControl(
            field,
            draft,
            list,
            readers,
            onKindChange,
            onBonusChange,
            controlsByPath,
        );
        return this.Field(field.label, control, field.hint || '');
    }

    FieldControl(
        field,
        draft,
        list,
        readers,
        onKindChange,
        onBonusChange,
        controlsByPath,
    )
    {
        const value = draft[field.path];
        if (field.type === BONUS_ROW_FIELD_TYPE)
        {
            return BonusRowPicker({
                draft,
                model: this.model,
                fields: this.fields,
                text: this.text,
                classes: this.classes,
                onBonusChange,
            });
        }
        if (field.type === BOOLEAN_FIELD_TYPE)
        {
            const box = El(DomTag.Input, {
                className: this.classes.check,
                attributes: { type: InputType.checkbox },
            });
            box.checked = Boolean(value ?? field.default);
            readers.push(() =>
            {
                draft[field.path] = box.checked;
            });
            return El(
                DomTag.Label,
                { className: this.classes.toggle },
                [box],
            );
        }
        if (field.type === SELECT_FIELD_TYPE)
        {
            return this.SelectControl(field, draft, readers, onKindChange);
        }
        if (field.type === LIST_FIELD_TYPE && field.from === STANCE_LIST_SOURCE)
        {
            return this.StanceListControl(field, draft, list, readers);
        }
        return this.TextControl(field, draft, readers, controlsByPath);
    }

    SelectControl(field, draft, readers, onKindChange)
    {
        const words = field.optionWords || {};
        const blank = field.allowEmpty
            ? [El(DomTag.Option, { attributes: { value: EMPTY_OPTION } })]
            : [];
        const options = field.options.map(option => El(DomTag.Option, {
            text: words[option] ?? option,
            attributes: { value: option },
        }));
        const select = El(DomTag.Select, { className: this.classes.select }, [
            ...blank,
            ...options,
        ]);
        select.value = draft[field.path] ?? EMPTY_OPTION;
        if (field.path === KIND_PATH)
        {
            select.addEventListener(DomEvent.Change, () =>
            {
                draft.kind = select.value;
                if (draft.kind === KIND_TAG && !draft.maneuver)
                {
                    draft.maneuver = draft.id || '';
                }
                onKindChange();
            });
        }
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
        const others = list.filter(other => other.kind !== KIND_TAG && other.id !== draft.id);
        const boxes = others.map(other =>
        {
            const box = El(DomTag.Input, {
                className: this.classes.check,
                attributes: { type: InputType.checkbox },
            });
            box.checked = chosen.has(other.id);
            return [
                other.id,
                box,
                El(DomTag.Label, { className: this.classes.toggle }, [
                    box,
                    El(DomTag.Span, { text: other.name || other.id }),
                ]),
            ];
        });
        readers.push(() =>
        {
            draft[field.path] = boxes.filter(([, box]) => box.checked).map(([otherId]) => otherId);
        });
        return El(
            DomTag.Span,
            {
                className: this.classes.radioGroup,
            },
            boxes.map(([, , row]) => row),
        );
    }

    TextControl(field, draft, readers, controlsByPath)
    {
        const isList = field.type === LIST_FIELD_TYPE;
        const input = El(isList ? 'textarea' : 'input', {
            className: this.classes.control,
            attributes: isList
                ? { rows: 2 }
                : { type: InputType.text },
        });
        const value = draft[field.path];
        input.value = isList
            ? (value || []).join(LINE_BREAK)
            : (value ?? '');
        input.readOnly = Boolean(field.readOnly);
        if (field.path === MANEUVER_PATH)
        {
            input.placeholder = this.text.maneuverHint;
            input.addEventListener(DomEvent.Input, () =>
            {
                input.dataset.touched = 'true';
            });
        }
        controlsByPath.set(field.path, input);
        readers.push(() =>
        {
            draft[field.path] = isList
                ? input.value.split(LINE_BREAK).map(line => line.trim()).filter(Boolean)
                : input.value.trim();
        });
        return input;
    }

    // The bonus numbers behind the stance's bonus row, one number per key.
    BonusRows(draft)
    {
        this.bonusEdits = new Map();
        const skip = SkippedWithOffFeature(
            OffFeatureKinds.stanceBonusKeys,
            this.fields.bonusesSkipKeys,
        );
        const row = this.model.BonusRows()[draft.bonusKey];
        const shownEntries = Object.entries(row ?? {})
            .filter(([key]) => !skip.includes(key));
        if (shownEntries.length === 0)
        {
            return [El(DomTag.Paragraph, {
                className: this.classes.empty,
                text: row
                    ? this.text.bonusesNoNumbers
                    : this.text.bonusesNone,
            })];
        }
        const rows = shownEntries.map(([key, value]) =>
        {
            const input = El(DomTag.Input, {
                className: this.classes.control,
                attributes: {
                    type: InputType.number,
                    step: 'any',
                },
            });
            input.value = value;
            this.bonusEdits.set(key, input);
            return this.Field(key, input);
        });
        return [
            El(
                DomTag.Heading4,
                {
                    className: this.classes.sectionTitle,
                    text: this.text.bonusesTitle,
                },
            ),
            ...rows,
        ];
    }

    CommitBonuses(draft)
    {
        if (!draft.bonusKey)
        {
            return;
        }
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
