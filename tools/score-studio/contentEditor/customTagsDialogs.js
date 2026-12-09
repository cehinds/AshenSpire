// Modals for Master tags in Game rules: create or edit any built-in or custom tag with active
// toggle, searchable member tags, searchable combat effects/statuses, and the full card-style
// WHEN/IF/LIMIT/THEN triggers editor.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { Capitalise } from '../studio/studioCore.js';
import { TagChoices } from '../studio/workspace/inspector/triggerTagChoices.js';
import {
    TriggerRowNodes,
    TriggersAddLink,
} from '../studio/workspace/inspector/triggersEditor.js';
import {
    CombatEffectsEditor,
    RelatedTagsEditor,
} from './stanceEntryEditors.js';
import { Button, El } from './dom.js';
import {
    DomTag,
    DomEvent,
    InputType,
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
    constructor({ settings, onChange })
    {
        this.settings = settings;
        this.text = settings.text;
        this.classes = settings.classes;
        this.editor = settings.editor;
        this.onChange = onChange;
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
            El(DomTag.Heading3, { text: title }),
            this.Field(this.text.activeLabel, controls.activeBox, this.text.activeHint),
        ];
        if (controls.prefixSelect)
        {
            headerFields.push(this.Field(this.text.prefixLabel, controls.prefixSelect));
        }
        headerFields.push(
            this.Field(this.text.nameLabel, controls.nameInput),
            this.Field(this.text.idLabel, controls.idInput),
            this.Field(this.text.blurbLabel, controls.blurbInput),
            this.Field(this.text.iconLabel, controls.iconSelect),
            RelatedTagsEditor({
                draft,
                label: this.text.membersTitle,
                text: this.text,
                classes: this.classes,
                editor: this.editor,
            }),
            CombatEffectsEditor({
                draft,
                label: this.text.effectsTitle,
                text: this.text,
                classes: this.classes,
                editor: this.editor,
            }),
            this.TriggersEditor(draft),
            problem,
        );
        const dialog = this.Open(headerFields);
        const onConfirm = () => this.SaveEditedTag({
            dialog,
            draft,
            controls,
            existingIds,
            originalId: isNew ? null : entry.id,
            problem,
            onSave,
        });
        dialog.append(this.Actions([
            Button(
                this.text.cancel,
                this.classes.button,
                () => dialog.close(),
            ),
            Button(
                this.text.save,
                this.classes.primaryButton,
                onConfirm,
            ),
        ]));
    }

    SaveEditedTag({
        dialog,
        draft,
        controls,
        existingIds,
        originalId,
        problem,
        onSave,
    })
    {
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
        draft.members = Array.isArray(draft.relatedTags)
            ? [...draft.relatedTags]
            : [];
        delete draft.relatedTags;
        const triggerList = draft.triggers ?? [];
        if (!triggerList.length)
        {
            delete draft.triggers;
        }
        if (!draft.blurb)
        {
            delete draft.blurb;
        }
        dialog.close();
        onSave(draft);
        this.onChange();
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
        const activeBox = El(DomTag.Input, {
            className: this.classes.check,
            attributes: {
                type: InputType.checkbox,
                'data-ct-field': 'enabled',
            },
        });
        activeBox.checked = draft.enabled !== false;
        const prefixSelect = isNew
            ? this.PrefixSelect()
            : null;
        const nameInput = this.TextInput(
            'name',
            this.text.namePlaceholder,
            draft.name,
        );
        const idInput = this.TextInput(
            'id',
            this.text.idPlaceholder,
            draft.id,
            { readOnly: isBuiltIn },
        );
        const blurbInput = this.TextInput(
            'blurb',
            this.text.blurbPlaceholder,
            draft.blurb,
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

    // The same WHEN/IF/LIMIT/THEN Triggers editor a card's Triggers section draws.
    TriggersEditor(draft)
    {
        const host = El(DomTag.Div, { className: this.classes.triggersList });
        const render = () =>
        {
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
            host.replaceChildren(TriggersAddLink(binding), ...TriggerRowNodes(binding));
        };
        render();
        return El(
            DomTag.Div,
            {},
            [
                El(
                    DomTag.Heading4,
                    {
                        className: this.classes.sectionTitle,
                        text: this.text.triggersTitle,
                    },
                ),
                host,
            ],
        );
    }
}
