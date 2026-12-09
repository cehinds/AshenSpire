// Modals for Master tags in Game rules: create or edit any built-in or custom tag with active
// toggle, searchable member tags, searchable combat effects/statuses, and the full card-style
// WHEN/IF/LIMIT/THEN triggers editor.
import names from './domNames.json' with { type: 'json' };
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
import { TagDialogFrame, SplitButton } from './tagDialogFrame.js';
import { TagTitle } from './tagDialogTitle.js';
import { DownloadJson, PickJsonText, ReadTagJson } from './tagJsonFile.js';
import { AutoField } from './autoField.js';
import { CandidateSource, TagTokens } from './autoCandidates.js';
import { CollapsibleBlock } from './collapsibleBlock.js';
import { AutosizeTextarea } from '../studio/workspace/kit/autosize.js';
import { WorkspaceToast } from '../studio/workspace/kit/toast.js';
import { Button, El } from './dom.js';
import {
    DomTag,
    DomEvent,
    InputType,
} from '../studio/kit/dom.js';

const FIELD = names.fieldKeys;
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

    Open(children, className = this.classes.dialog)
    {
        const dialog = El(
            DomTag.Dialog,
            { className },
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

    NewDraft(entry)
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
        return draft;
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
        const draft = this.NewDraft(entry);
        const problem = El(DomTag.Div, { className: this.classes.problem });
        const controls = this.HeaderControls(draft, { isNew, isBuiltIn });
        const sections = this.Sections(draft);
        const title = TagTitle({
            fallback: isNew
                ? this.text.newTitle
                : this.text.editFallback,
            settings: this.settings.title,
        });
        const session = {
            draft,
            controls,
            sections,
            problem,
            title,
            originalId: isNew ? null : entry.id,
        };
        const bodyNodes = [
            this.PairRow(controls),
            this.StackedField(
                this.text.nameLabel,
                controls.nameInput,
                this.AutoTools(FIELD.name, controls, draft),
            ),
            this.StackedField(this.text.idLabel, controls.idInput),
            this.StackedField(
                this.text.blurbLabel,
                controls.blurbInput,
                this.AutoTools(FIELD.blurb, controls, draft),
            ),
            ...sections.nodes,
            problem,
        ];
        const saveButton = Button(this.text.save, this.classes.primaryButton, null);
        const frame = TagDialogFrame({
            classes: this.classes,
            headNodes: [
                title.node,
                controls.activeBox,
            ],
            bodyNodes,
            footNodes: [],
        });
        const dialog = this.Open(frame, this.classes.tagDialog);
        const foot = frame[frame.length - 1];
        saveButton.addEventListener(DomEvent.Click, () => this.SaveEditedTag({
            dialog,
            session,
            existingIds,
            onSave,
            saveButton,
        }));
        foot.append(
            Button(this.text.cancel, this.classes.button, () => dialog.close()),
            SplitButton({
                main: saveButton,
                caretGlyph: this.text.saveMoreGlyph,
                caretTip: this.text.saveMore,
                classes: this.classes,
                entries: () => this.SaveMenuEntries(session),
            }),
        );
        this.WireFileDrop(dialog, session);
        this.TrackChanges(dialog, session);
    }

    // The title follows the Name, and a mark shows while the form differs from what was saved.
    TrackChanges(dialog, session)
    {
        const { title, controls } = session;
        let baseline = JSON.stringify(this.Snapshot(session));
        const sync = () =>
        {
            title.SetName(controls.nameInput.value);
            title.SetDirty(JSON.stringify(this.Snapshot(session)) !== baseline);
        };
        session.MarkSaved = () =>
        {
            baseline = JSON.stringify(this.Snapshot(session));
            sync();
            title.FlashSaved();
        };
        for (const eventName of this.settings.title.watchEvents)
        {
            dialog.addEventListener(eventName, () => setTimeout(sync));
        }
        new MutationObserver(sync).observe(dialog, this.settings.title.observe);
        sync();
    }

    // The tag as the form shows it now, with nothing checked.
    Snapshot({ draft, controls })
    {
        this.CommitFields(draft, controls);
        return this.PayloadOf(draft);
    }

    SaveMenuEntries(session)
    {
        return [
            {
                label: this.text.saveAsJson,
                tip: this.text.saveAsJsonTip,
                run: () => this.SaveAsJson(session),
            },
            {
                label: this.text.loadJson,
                tip: this.text.loadJsonTip,
                run: async () =>
                {
                    const text = await PickJsonText(this.settings.json);
                    if (text !== null)
                    {
                        this.LoadJsonText(text, session);
                    }
                },
            },
        ];
    }

    SaveAsJson(session)
    {
        const tag = this.Snapshot(session);
        const { json } = this.settings;
        const stem = String(tag.id || json.fallbackStem)
            .replace(new RegExp(json.unsafeChars, names.regexFlags), json.stemJoin);
        DownloadJson(stem + json.extension, tag, json);
    }

    // A bad file shows its reason and changes nothing; a good one fills every field and section.
    LoadJsonText(text, session)
    {
        const { problem } = session;
        const result = ReadTagJson(text, this.settings.json.rules, this.text);
        problem.textContent = result.error ?? '';
        if (result.error)
        {
            return;
        }
        this.ApplyTag(result.tag, session);
        WorkspaceToast(
            FillTemplate(this.text.jsonLoaded, { name: result.tag.name || result.tag.id }),
            null,
        );
    }

    WireFileDrop(dialog, session)
    {
        const { dropActive } = this.classes;
        dialog.addEventListener(DomEvent.DragOver, (event) =>
        {
            event.preventDefault();
            dialog.classList.add(dropActive);
        });
        dialog.addEventListener(DomEvent.DragLeave, () => dialog.classList.remove(dropActive));
        dialog.addEventListener(DomEvent.Drop, async (event) =>
        {
            event.preventDefault();
            dialog.classList.remove(dropActive);
            const file = event.dataTransfer?.files?.[0];
            if (file)
            {
                this.LoadJsonText(await file.text(), session);
            }
        });
    }

    // Writes a tag's values into every field, so each one's history keeps what it held before.
    ApplyTag(tag, { draft, controls, sections })
    {
        const setText = (input, value) =>
        {
            input.value = value ?? '';
            input.dispatchEvent(new Event(DomEvent.Input, { bubbles: true }));
            input.dispatchEvent(new Event(DomEvent.Change, { bubbles: true }));
        };
        setText(controls.nameInput, tag.name);
        setText(controls.idInput, tag.id);
        setText(controls.blurbInput, tag.blurb);
        controls.iconSelect.value = tag.icon ?? '';
        controls.activeBox.SetChecked(tag.enabled !== false);
        draft.relatedTags = [...(tag.members ?? [])];
        draft.effects = structuredClone(tag.effects ?? []);
        draft.triggers = structuredClone(tag.triggers ?? []);
        sections.refresh();
    }

    // What onSave receives: a deep copy of the draft with the editor-only list folded back into
    // `members`, so edits made after Save (the dialog stays open) never reach the stored tag.
    PayloadOf(draft)
    {
        const payload = structuredClone(draft);
        payload.members = [...(draft.relatedTags ?? [])];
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
        session,
        existingIds,
        onSave,
        saveButton,
    })
    {
        const { draft, controls, problem } = session;
        const { busyClass, successClass, successMs } = this.settings.save;
        problem.textContent = '';
        const error = this.ValidateAndCommit({
            draft,
            controls,
            existingIds,
            originalId: session.originalId,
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
        session.originalId = payload.id;
        session.MarkSaved?.();
        this.ShowSaveState(saveButton, this.text.saved, successClass);
        await new Promise((resolve) => setTimeout(resolve, successMs));
        this.ShowSaveState(saveButton, this.text.save, '');
        if (this.settings.save.closeOnSave)
        {
            dialog.close();
        }
        this.onChange();
        WorkspaceToast(FillTemplate(this.text.savedToast, { name: payload.name }), null);
        this.onSaved?.(payload);
    }

    // A box that starts one line tall, wraps long text and grows up to the configured rows.
    WrapArea(fieldKey, placeholder, value, rows, singleLine = false)
    {
        const area = El(DomTag.TextArea, {
            className: [this.classes.control, this.classes.wrapArea].join(names.classJoin),
            attributes: {
                placeholder,
                rows: String(rows.min),
                [names.fieldAttribute]: fieldKey,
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
                if (event.key === names.enterKey)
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
        const isName = kind === FIELD.name;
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
                type: InputType.text,
                placeholder,
                [names.fieldAttribute]: fieldKey,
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
                attributes: { [names.fieldAttribute]: FIELD.prefix },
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
            FIELD.name,
            this.text.namePlaceholder,
            draft.name,
            this.settings.auto.nameRows,
            true,
        );
        const idInput = this.TextInput(
            FIELD.id,
            this.text.idPlaceholder,
            draft.id,
            { readOnly: isBuiltIn },
        );
        const blurbInput = this.WrapArea(
            FIELD.blurb,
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
                ? prefix + slug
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

    CommitFields(draft, controls)
    {
        const id = controls.idInput.value.trim();
        draft.id = id;
        draft.name = controls.nameInput.value.trim() || id;
        draft.blurb = controls.blurbInput.value.trim();
        draft.icon = controls.iconSelect.value;
        draft.enabled = controls.activeBox.checked;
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
        this.CommitFields(draft, controls);
        return null;
    }

    // The row badge as a switch: red INACTIVE when off, green ACTIVE when on.
    ActiveSwitch(isActive)
    {
        const button = El(DomTag.Button, {
            attributes: {
                type: names.buttonType,
                role: names.switchRole,
                [names.fieldAttribute]: names.enabledField,
            },
            title: [this.text.activeLabel, this.text.activeHint].join(names.titleJoin),
        });
        const show = (checked) =>
        {
            button.checked = checked;
            button.setAttribute(names.ariaChecked, String(checked));
            button.className = checked
                ? this.classes.switchOn
                : this.classes.switchOff;
            button.textContent = checked
                ? this.text.badgeActive
                : this.text.badgeInactive;
        };
        button.addEventListener(DomEvent.Click, () => show(!button.checked));
        button.SetChecked = show;
        show(isActive);
        return button;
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
        return {
            refresh: parts.refresh,
            node: this.Block({
                title: this.text.membersTitle,
                tooltip: this.text.membersTip,
                getCount: () => draft.relatedTags.length,
                parts,
            }),
        };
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
        return {
            refresh: parts.refresh,
            node: this.Block({
                title: this.text.effectsTitle,
                tooltip: this.text.effectsTip,
                getCount: () => draft.effects.length,
                parts,
            }),
        };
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
        return {
            refresh: render,
            node: this.Block({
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
            }),
        };
    }

    // The three foldable sections with one refresh that redraws them from the draft.
    Sections(draft)
    {
        const parts = [
            this.MembersBlock(draft),
            this.EffectsBlock(draft),
            this.TriggersBlock(draft),
        ];
        return {
            nodes: parts.map((part) => part.node),
            refresh: () => parts.forEach((part) => part.refresh()),
        };
    }
}
