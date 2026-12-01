// Modals for Custom tags in Game rules: edit a composite tag (member tag chips + effects)
// and confirm deletion. Every word and class comes from customTags.json.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { COMBAT_OPCODES } from '../../../src/model/schemas.js';
import editTable from '../studio/cardInspectorEdits.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { Capitalise, studioRegistries } from '../studio/studioCore.js';
import { Button, El } from './dom.js';

const REMOVE_MARK = '×';
const APPLY_STATUS_OP = 'applyStatus';
const EFFECT_TEXT_PREFIX = 'editorDock.addFeature.effects.';
const SELF_TARGET = 'self';
const ENEMY_TARGET = 'enemy';
const NON_ALNUM = /[^a-zA-Z0-9]+/g;
const newFeature = editTable.newFeature;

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
            : Capitalise(word.toLowerCase()))
        .join('');
}

function effectLabel(op)
{
    const key = `${EFFECT_TEXT_PREFIX}${op}`;
    const label = StudioText(key);
    return label !== key
        ? label
        : Capitalise(op);
}

function defaultEffectFor(op)
{
    const target = newFeature.selfTargetOps.includes(op)
        ? SELF_TARGET
        : ENEMY_TARGET;
    return {
        op,
        target,
        amount: newFeature.effectAmounts[op] ?? newFeature.defaultEffectAmount,
        ...(newFeature.effectExtras[op] || {}),
    };
}

function registeredTagOptions()
{
    return (studioRegistries.tags || [])
        .map(tag => [
            tag.id,
            `${tag.label || tag.id} (${tag.id})`,
        ])
        .sort(([first], [second]) => first.localeCompare(second));
}

function combatOpOptions()
{
    return COMBAT_OPCODES
        .filter(op => op !== APPLY_STATUS_OP)
        .map(op => [
            op,
            effectLabel(op),
        ]);
}

export class CustomTagsDialogs
{
    constructor({ settings, onChange })
    {
        this.settings = settings;
        this.text = settings.text;
        this.classes = settings.classes;
        this.onChange = onChange;
    }

    Open(children)
    {
        const dialog = El('dialog', { className: this.classes.dialog }, children);
        dialog.addEventListener('close', () => dialog.remove());
        document.body.append(dialog);
        dialog.showModal();
        return dialog;
    }

    Field(label, control)
    {
        return El('label', { className: this.classes.field }, [
            El('span', { className: this.classes.fieldLabel, text: label }),
            control,
        ]);
    }

    Actions(buttons)
    {
        return El('div', { className: this.classes.dialogActions }, buttons);
    }

    ConfirmDelete(tag, onConfirm)
    {
        const body = FillTemplate(this.text.deleteBody, {
            name: tag.name || tag.id,
            id: tag.id,
        });
        const dialog = this.Open([
            El('h3', { text: this.text.deleteTitle }),
            El('p', { text: body }),
        ]);
        const cancel = Button(this.text.cancel, this.classes.button, () => dialog.close());
        const confirm = Button(this.text.deleteConfirm, this.classes.primaryButton, () =>
        {
            dialog.close();
            onConfirm();
            this.onChange();
        });
        dialog.append(this.Actions([
            cancel,
            confirm,
        ]));
    }

    EditTag(entry, { isNew, existingIds, onSave })
    {
        const draft = structuredClone(entry);
        draft.members = Array.isArray(draft.members) ? draft.members : [];
        draft.effects = Array.isArray(draft.effects) ? draft.effects : [];
        const problem = El('div', { className: this.classes.problem });
        const { nameInput, idInput, iconSelect } = this.HeaderControls(draft, isNew);
        const membersBlock = this.MembersEditor(draft);
        const effectsBlock = this.EffectsEditor(draft);
        const title = isNew
            ? this.text.newTitle
            : FillTemplate(this.text.editTitle, { name: entry.name || entry.id });
        const dialog = this.Open([
            El('h3', { text: title }),
            this.Field(this.text.nameLabel, nameInput),
            this.Field(this.text.idLabel, idInput),
            this.Field(this.text.iconLabel, iconSelect),
            membersBlock,
            effectsBlock,
            problem,
        ]);
        const cancel = Button(this.text.cancel, this.classes.button, () => dialog.close());
        const save = Button(this.text.save, this.classes.primaryButton, () =>
        {
            const error = this.ValidateAndCommit({
                draft,
                nameInput,
                idInput,
                iconSelect,
                existingIds,
                originalId: isNew ? null : entry.id,
            });
            if (error)
            {
                problem.textContent = error;
                return;
            }
            dialog.close();
            onSave(draft);
            this.onChange();
        });
        dialog.append(this.Actions([
            cancel,
            save,
        ]));
    }

    HeaderControls(draft, isNew)
    {
        let idTouched = !isNew;
        const nameInput = El('input', {
            className: this.classes.control,
            attributes: {
                type: 'text',
                placeholder: this.text.namePlaceholder,
                'data-ct-field': 'name',
            },
        });
        nameInput.value = draft.name || '';
        const idInput = El('input', {
            className: this.classes.control,
            attributes: {
                type: 'text',
                placeholder: this.text.idPlaceholder,
                'data-ct-field': 'id',
            },
        });
        idInput.value = draft.id || '';
        nameInput.addEventListener('input', () =>
        {
            if (!idTouched)
            {
                const slug = slugOf(nameInput.value);
                idInput.value = slug
                    ? `${this.settings.idPrefix}${slug}`
                    : '';
            }
        });
        idInput.addEventListener('input', () =>
        {
            idTouched = true;
        });
        const iconSelect = this.IconSelect(draft.icon || '');
        return {
            nameInput,
            idInput,
            iconSelect,
        };
    }

    IconSelect(current)
    {
        const options = this.settings.icons.map(icon => El('option', {
            text: icon || this.text.iconNone,
            attributes: { value: icon },
        }));
        const select = El('select', { className: this.classes.select }, options);
        select.value = current;
        return select;
    }

    ValidateAndCommit({
        draft,
        nameInput,
        idInput,
        iconSelect,
        existingIds,
        originalId,
    })
    {
        const id = idInput.value.trim();
        if (!id)
        {
            return this.text.errorEmptyId;
        }
        if (id !== originalId && existingIds.has(id))
        {
            return FillTemplate(this.text.errorDuplicateId, { id });
        }
        draft.id = id;
        draft.name = nameInput.value.trim() || id;
        draft.icon = iconSelect.value;
        return null;
    }

    MembersEditor(draft)
    {
        const chipsHost = El('div', { className: this.classes.chips });
        const renderChips = () =>
        {
            if (!draft.members.length)
            {
                chipsHost.replaceChildren(El('span', {
                    className: this.classes.empty,
                    text: this.text.membersEmpty,
                }));
                return;
            }
            chipsHost.replaceChildren(...draft.members.map(tagId => El(
                'span',
                { className: this.classes.chip },
                [
                    El('span', { text: tagId }),
                    Button(REMOVE_MARK, this.classes.chipRemove, () =>
                    {
                        draft.members = draft.members.filter(id => id !== tagId);
                        renderChips();
                    }),
                ],
            )));
        };
        const select = this.SelectWithPlaceholder(
            this.text.membersPlaceholder,
            registeredTagOptions(),
            'data-ct-member-select',
        );
        const addButton = Button(this.text.membersAdd, this.classes.button, () =>
        {
            const tagId = select.value;
            if (tagId && !draft.members.includes(tagId))
            {
                draft.members.push(tagId);
                select.value = '';
                renderChips();
            }
        });
        addButton.dataset.ctAddMember = 'true';
        renderChips();
        return El('div', {}, [
            El('h4', { className: this.classes.sectionTitle, text: this.text.membersTitle }),
            chipsHost,
            El('div', { className: this.classes.addRow }, [
                select,
                addButton,
            ]),
        ]);
    }

    EffectsEditor(draft)
    {
        const listHost = El('div', { className: this.classes.effectsList });
        const renderEffects = () =>
        {
            if (!draft.effects.length)
            {
                listHost.replaceChildren(El('span', {
                    className: this.classes.empty,
                    text: this.text.effectsEmpty,
                }));
                return;
            }
            listHost.replaceChildren(...draft.effects.map((effect, index) =>
                this.EffectRow(draft, effect, index, renderEffects)));
        };
        const select = this.SelectWithPlaceholder(
            this.text.effectsPlaceholder,
            combatOpOptions(),
            'data-ct-effect-select',
        );
        const addButton = Button(this.text.effectsAdd, this.classes.button, () =>
        {
            const op = select.value;
            if (op)
            {
                draft.effects.push(defaultEffectFor(op));
                select.value = '';
                renderEffects();
            }
        });
        addButton.dataset.ctAddEffect = 'true';
        renderEffects();
        return El('div', {}, [
            El('h4', { className: this.classes.sectionTitle, text: this.text.effectsTitle }),
            listHost,
            El('div', { className: this.classes.addRow }, [
                select,
                addButton,
            ]),
        ]);
    }

    EffectRow(
        draft,
        effect,
        index,
        onRender,
    )
    {
        const amountInput = El('input', {
            className: this.classes.effectAmount,
            attributes: {
                type: 'number',
                step: '1',
                'data-ct-eff-amount': String(index),
            },
        });
        amountInput.value = String(effect.amount ?? 1);
        amountInput.addEventListener('change', () =>
        {
            const num = Number(amountInput.value);
            if (Number.isFinite(num))
            {
                effect.amount = num;
            }
        });
        const targetSelect = El(
            'select',
            { className: this.classes.select },
            this.settings.targets.map(target => El('option', {
                text: target,
                attributes: { value: target },
            })),
        );
        targetSelect.value = effect.target || ENEMY_TARGET;
        targetSelect.addEventListener('change', () =>
        {
            effect.target = targetSelect.value;
        });
        const remove = Button(REMOVE_MARK, this.classes.remove, () =>
        {
            draft.effects.splice(index, 1);
            onRender();
        });
        return El('div', { className: this.classes.effectRow }, [
            El('span', { className: this.classes.effectOp, text: effectLabel(effect.op) }),
            amountInput,
            targetSelect,
            remove,
        ]);
    }

    SelectWithPlaceholder(placeholder, options, dataAttr)
    {
        const nodes = [
            El('option', { text: placeholder, attributes: { value: '' } }),
            ...options.map(([value, label]) => El('option', {
                text: label,
                attributes: { value },
            })),
        ];
        return El('select', {
            className: this.classes.select,
            attributes: { [dataAttr]: 'true' },
        }, nodes);
    }
}
