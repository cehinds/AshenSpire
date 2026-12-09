// Modals for Master tags in Game rules: create or edit any built-in or custom tag with active
// toggle, searchable member tags, searchable combat effects/statuses, and the full card-style
// WHEN/IF/LIMIT/THEN triggers editor.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { Capitalise } from '../studio/studioCore.js';
import { TagChoices } from '../studio/workspace/inspector/triggerTagChoices.js';
import {
    TriggerRowNodes,
    TriggersAddAction,
    TriggersTemplatesButton,
} from '../studio/workspace/inspector/triggersEditor.js';
import {
    CombatEffectsEditor,
    RelatedTagsEditor,
} from './stanceEntryEditors.js';
import { ExpandingAddButton } from '../studio/workspace/kit/expandAddButton.js';
import { AutoField } from './autoField.js';
import { CandidateSource, TagTokens } from './autoCandidates.js';
import { CollapsibleBlock } from './collapsibleBlock.js';
import { AutosizeTextarea } from '../studio/workspace/kit/autosize.js';
import { WorkspaceToast } from '../studio/workspace/kit/toast.js';
import { Button, El } from './dom.js';
import {
    DomTag,
    DomEvent,
} from '../studio/kit/dom.js';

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
            : Capitalise(word.toLowerCase()))
        .join('');
}

export class CustomTagsDialogs
{
    constructor({
        settings,
        onChange,
        onSaved,
    })
    {
        this.settings = settings;
        this.text = settings.text;
        this.classes = settings.classes;
        this.editor = settings.editor;
        this.onChange = onChange;
        this.onSaved = onSaved;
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

    Field(label, control, hint = '')
    {
        return El(
            DomTag.Label,
            {
                className: this.classes.field,
                title: hint,
            },
            [
                El(DomTag.Span, { className: this.classes.fieldLabel, text: label }),
                control,
            ],
        );
    }

    Actions(buttons)
    {
        return El(
            DomTag.Div,
            { className: this.classes.dialogActions },
            buttons,
        );
    }

    ConfirmDelete(tag, onConfirm)
    {
        const body = FillTemplate(this.text.deleteBody, {
            name: tag.name || tag.id,
            id: tag.id,
        });
        this.OpenConfirm({
            title: this.text.deleteTitle,
            body,
            confirmLabel: this.text.deleteConfirm,
            onConfirm,
        });
    }

    ConfirmReset(tag, onConfirm)
    {
        const body = FillTemplate(this.text.resetBody, {
            name: tag.name || tag.id,
            id: tag.id,
        });
        this.OpenConfirm({
            title: this.text.resetTitle,
            body,
            confirmLabel: this.text.resetConfirm,
            onConfirm,
        });
    }

    OpenConfirm({
        title,
        body,
        confirmLabel,
        onConfirm,
    })
    {
        const dialog = this.Open([
            El(DomTag.Heading3, { text: title }),
            El(DomTag.Paragraph, { text: body }),
        ]);
        const cancel = Button(
            this.text.cancel,
            this.classes.button,
            () => dialog.close(),
        );
        const confirm = Button(
            confirmLabel,
            this.classes.primaryButton,
            () =>
            {
                dialog.close();
                onConfirm();
                this.onChange();
            },
        );
        dialog.append(this.Actions([
            cancel,
            confirm,
        ]));
    }

    EditTag(
        entry,
        {
            isNew,
            isBuiltIn = false,
            existingIds,
            onSave,
        },
    )
    {
        const draft = structuredClone(entry);
        draft.enabled = draft.enabled !== false;
        draft.members = Array.isArray(draft.members)
            ? draft.members
            : [];
        draft.relatedTags = [...draft.members];
        draft.effects = Array.isArray(draft.effects)
            ? draft.effects
            : [];
        draft.triggers = Array.isArray(draft.triggers)
            ? draft.triggers
            : [];
        const problem = El(DomTag.Div, { className: this.classes.problem });
        const controls = this.HeaderControls(draft, { isNew, isBuiltIn });
        const title = isNew
            ? this.text.newTitle
            : FillTemplate(this.text.editTitle, { name: entry.name || entry.id });
        const headerFields = [
            this.TitleRow(title, controls),
            this.PairRow(controls),
            this.StackedField(this.text.nameLabel, controls.nameInput, this.AutoTools('name', controls, draft)),
            this.StackedField(this.text.idLabel, controls.idInput),
            this.StackedField(this.text.blurbLabel, controls.blurbInput, this.AutoTools('blurb', controls, draft)),
            this.MembersBlock(draft),
            this.EffectsBlock(draft),
            this.TriggersBlock(draft),
            problem,
        ];
        const dialog = this.Open(headerFields);
        const saveButton = Button(
            this.text.save,
            this.classes.primaryButton,
            () => this.SaveEditedTag({
                dialog,
                draft,
                controls,
                existingIds,
                originalId: isNew ? null : entry.id,
                problem,
                onSave,
                saveButton,
            }),
        );
        dialog.append(this.Actions([
            Button(
                this.text.cancel,
                this.classes.button,
                () => dialog.close(),
            ),
            saveButton,
        ]));
    }

    // What onSave receives: the draft with the editor-only list folded back into `members`.
    PayloadOf(draft)
    {
        const payload = {
            ...draft,
            members: [...(draft.relatedTags ?? [])],
        };
        delete payload.relatedTags;
        for (const key of this.settings.save.dropWhenEmpty)
        {
            if (!payload[key]?.length)
            {
                delete payload[key];
            }
        }
        return payload;
    }

    ShowSaveState(button, label, stateClass)
    {
        const { busyClass, successClass } = this.settings.save;
        button.textContent = label;
        button.disabled = stateClass === busyClass;
        button.classList.toggle(busyClass, stateClass === busyClass);
        button.classList.toggle(successClass, stateClass === successClass);
    }

    async SaveEditedTag({
        dialog,
        draft,
        controls,
        existingIds,
        originalId,
        problem,
        onSave,
        saveButton,
    })
    {
        const { busyClass, successClass, successMs } = this.settings.save;
        problem.textContent = '';
        const error = this.ValidateAndCommit({
            draft,
            controls,
            existingIds,
            originalId,
        });
        if (error)
        {
            problem.textContent = error;
            return;
        }
        const payload = this.PayloadOf(draft);
        this.ShowSaveState(saveButton, this.text.saving, busyClass);
        try
        {
            onSave(payload);
        }
        catch (failure)
        {
            this.ShowSaveState(saveButton, this.text.save, '');
            problem.textContent = FillTemplate(this.text.saveFailed, { reason: failure.message });
            return;
        }
        this.ShowSaveState(saveButton, this.text.saved, successClass);
        await new Promise((resolve) => setTimeout(resolve, successMs));
        dialog.close();
        this.onChange();
        WorkspaceToast(FillTemplate(this.text.savedToast, { name: payload.name }), null);
        this.onSaved?.(payload);
    }

    // A box that starts one line tall, wraps long text and grows up to the configured rows.
    WrapArea(fieldKey, placeholder, value, rows, singleLine = false)
    {
        const area = El(DomTag.TextArea, {
            className: `${this.classes.control} ${this.classes.wrapArea}`,
            attributes: {
                placeholder,
                rows: String(rows.min),
                'data-ct-field': fieldKey,
            },
        });
        area.value = value || '';
        AutosizeTextarea(area, {
            minRows: rows.min,
            maxRows: rows.max,
        });
        if (singleLine)
        {
            area.addEventListener(DomEvent.KeyDown, (event) =>
            {
                if (event.key === 'Enter')
                {
                    event.preventDefault();
                }
            });
        }
        return area;
    }

    // A caption line (label left, tools right) over a full-width field.
    StackedField(label, control, tools = null)
    {
        return El(
            DomTag.Div,
            { className: this.classes.stackField },
            [
                El(DomTag.Div, { className: this.classes.stackHead }, [
                    El(DomTag.Span, {
                        className: this.classes.pairCaption,
                        text: label,
                    }),
                    tools,
                ]),
                control,
            ],
        );
    }

    // The Auto button and history arrows; Auto reads the draft as it is now.
    AutoTools(kind, controls, draft)
    {
        const { auto } = this.settings;
        const isName = kind === 'name';
        const source = new CandidateSource({
            templates: isName
                ? auto.nameTemplates
                : auto.blurbTemplates,
            maxTries: auto.maxTries,
            tokensAt: (roll) => TagTokens({
                draft,
                category: controls.prefixSelect?.value ?? this.settings.idPrefix,
                settings: auto,
                roll,
                seedId: draft.id || controls.idInput.value,
            }),
        });
        const control = isName
            ? controls.nameInput
            : controls.blurbInput;
        const tip = isName
            ? this.text.autoNameTip
            : this.text.autoBlurbTip;
        return AutoField({
            control,
            next: () => source.Next(),
            settings: {
                classes: auto.classes,
                glyphs: auto.glyphs,
                words: {
                    auto: tip,
                    back: this.text.historyBack,
                    forward: this.text.historyForward,
                },
            },
        });
    }

    TextInput(
        fieldKey,
        placeholder,
        value,
        { readOnly = false } = {},
    )
    {
        const input = El(DomTag.Input, {
            className: this.classes.control,
            attributes: {
                type: 'text',
                placeholder,
                'data-ct-field': fieldKey,
            },
        });
        input.value = value || '';
        input.readOnly = readOnly;
        return input;
    }

    PrefixSelect()
    {
        const prefixes = this.settings.idPrefixes || [];
        const options = prefixes.map(entry => El(DomTag.Option, {
            text: entry.label,
            attributes: { value: entry.value },
        }));
        const select = El(
            DomTag.Select,
            {
                className: this.classes.select,
                attributes: { 'data-ct-field': 'prefix' },
            },
            options,
        );
        select.value = this.settings.idPrefix;
        return select;
    }

    HeaderControls(draft, { isNew, isBuiltIn })
    {
        let idTouched = !isNew;
        const activeBox = this.ActiveSwitch(draft.enabled !== false);
        const prefixSelect = isNew
            ? this.PrefixSelect()
            : null;
        const nameInput = this.WrapArea(
            'name',
            this.text.namePlaceholder,
            draft.name,
            this.settings.auto.nameRows,
            true,
        );
        const idInput = this.TextInput(
            'id',
            this.text.idPlaceholder,
            draft.id,
            { readOnly: isBuiltIn },
        );
        const blurbInput = this.WrapArea(
            'blurb',
            this.text.blurbPlaceholder,
            draft.blurb,
            this.settings.auto.blurbRows,
        );
        const updateSlug = () =>
        {
            if (idTouched)
            {
                return;
            }
            const slug = slugOf(nameInput.value);
            const prefix = prefixSelect
                ? prefixSelect.value
                : this.settings.idPrefix;
            idInput.value = slug
                ? `${prefix}${slug}`
                : '';
        };
        nameInput.addEventListener(DomEvent.Input, updateSlug);
        prefixSelect?.addEventListener(DomEvent.Change, updateSlug);
        idInput.addEventListener(DomEvent.Input, () =>
        {
            idTouched = true;
        });
        return {
            activeBox,
            prefixSelect,
            nameInput,
            idInput,
            blurbInput,
            iconSelect: this.IconSelect(draft.icon || ''),
        };
    }

    IconSelect(current)
    {
        const options = this.settings.icons.map(icon => El(DomTag.Option, {
            text: icon || this.text.iconNone,
            attributes: { value: icon },
        }));
        const select = El(
            DomTag.Select,
            { className: this.classes.select },
            options,
        );
        select.value = current;
        return select;
    }

    ValidateAndCommit({
        draft,
        controls,
        existingIds,
        originalId,
    })
    {
        const id = controls.idInput.value.trim();
        if (!id)
        {
            return this.text.errorEmptyId;
        }
        if (id !== originalId && existingIds.has(id))
        {
            return FillTemplate(this.text.errorDuplicateId, { id });
        }
        draft.id = id;
        draft.name = controls.nameInput.value.trim() || id;
        draft.blurb = controls.blurbInput.value.trim();
        draft.icon = controls.iconSelect.value;
        draft.enabled = controls.activeBox.checked;
        return null;
    }

    // The row badge as a switch: red INACTIVE when off, green ACTIVE when on.
    ActiveSwitch(isActive)
    {
        const button = El(DomTag.Button, {
            attributes: {
                type: 'button',
                role: 'switch',
                'data-ct-field': 'enabled',
            },
            title: `${this.text.activeLabel}. ${this.text.activeHint}`,
        });
        const show = (checked) =>
        {
            button.checked = checked;
            button.setAttribute('aria-checked', String(checked));
            button.className = checked
                ? this.classes.switchOn
                : this.classes.switchOff;
            button.textContent = checked
                ? this.text.badgeActive
                : this.text.badgeInactive;
        };
        button.addEventListener(DomEvent.Click, () => show(!button.checked));
        show(isActive);
        return button;
    }

    // The title on the left, the Active switch on the right of the same line.
    TitleRow(title, controls)
    {
        return El(
            DomTag.Div,
            { className: this.classes.dialogHead },
            [
                El(DomTag.Heading3, { text: title }),
                controls.activeBox,
            ],
        );
    }

    PairField(label, control)
    {
        return El(
            DomTag.Label,
            {
                className: this.classes.pairField,
                title: label,
            },
            [
                El(DomTag.Span, {
                    className: this.classes.pairCaption,
                    text: label,
                }),
                control,
            ],
        );
    }

    // Category prefix and Icon side by side; an existing tag has no prefix to pick.
    PairRow(controls)
    {
        const fields = [
            controls.prefixSelect && this.PairField(this.text.prefixLabel, controls.prefixSelect),
            this.PairField(this.text.iconLabel, controls.iconSelect),
        ];
        return El(
            DomTag.Div,
            { className: this.classes.pairRow },
            fields.filter(Boolean),
        );
    }

    Block({
        title,
        tooltip,
        getCount,
        parts,
    })
    {
        return CollapsibleBlock({
            title,
            tooltip,
            getCount,
            actions: parts.actions,
            body: parts.body,
            settings: this.settings.block,
        });
    }

    // The editors leave out their own empty-state lines; the header count says it.
    BareText()
    {
        return {
            ...this.text,
            relatedTagsEmpty: '',
            effectsEmpty: '',
        };
    }

    MembersBlock(draft)
    {
        const parts = RelatedTagsEditor({
            draft,
            label: this.text.membersTitle,
            text: this.BareText(),
            classes: this.classes,
            editor: this.editor,
            bare: true,
        });
        return this.Block({
            title: this.text.membersTitle,
            tooltip: this.text.membersTip,
            getCount: () => draft.relatedTags.length,
            parts,
        });
    }

    EffectsBlock(draft)
    {
        const parts = CombatEffectsEditor({
            draft,
            label: this.text.effectsTitle,
            text: this.BareText(),
            classes: this.classes,
            editor: this.editor,
            bare: true,
        });
        return this.Block({
            title: this.text.effectsTitle,
            tooltip: this.text.effectsTip,
            getCount: () => draft.effects.length,
            parts,
        });
    }

    TriggersAdd(binding)
    {
        const { tip, run } = TriggersAddAction(binding);
        return ExpandingAddButton({
            glyph: this.text.addGlyph,
            word: this.text.addWord,
            tip,
            onClick: run,
        });
    }

    // The same WHEN/IF/LIMIT/THEN Triggers editor a card's Triggers section draws; its Add and
    // Templates buttons sit in the block header.
    TriggersBlock(draft)
    {
        const host = El(DomTag.Div, { className: this.classes.triggersList });
        const binding = {
            record: draft,
            edit: (change) =>
            {
                change(draft);
                render();
            },
            announce: () => undefined,
            tagChoices: TagChoices,
        };
        const render = () =>
        {
            host.replaceChildren(...TriggerRowNodes(binding, { footer: false }));
        };
        render();
        return this.Block({
            title: this.text.triggersTitle,
            tooltip: this.text.triggersTip,
            getCount: () => (draft.triggers ?? []).length,
            parts: {
                actions: [
                    this.TriggersAdd(binding),
                    TriggersTemplatesButton(binding),
                ],
                body: [host],
            },
        });
    }
}
