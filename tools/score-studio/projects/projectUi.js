// The project dialogs (New, Load, Unsaved) and the project label in the title bar.
// Confirmations are modals; the session decides, this file only asks and shows.
import uiTable from './projectUi.json' with { type: 'json' };
import bootTable from '../studio/boot.json' with { type: 'json' };
import {
    ProjectMaxBytes,
    ProjectTemplate,
} from './projectFormat.js';
import { SwitchChoice } from './projectSession.js';
import {
    CloseDialogOf,
    DialogClasses,
    DialogEvents,
    DialogInputTypes,
    DialogSelectors,
    DialogTags,
    DialogValues,
    Render,
    RenderActions,
    RenderButton,
    RenderDialog,
    RenderHeading,
    RenderNameField,
    RenderNote,
    RenderRadioChoice,
    ShowDialog,
} from '../dialogKit.js';
import { StudioText } from '../studioText.js';

const { ids, fields } = uiTable;
const choiceChoices = Object.freeze({
    [DialogValues.save]: SwitchChoice.Save,
    [DialogValues.discard]: SwitchChoice.Discard,
});

function text(key, tokens)
{
    return StudioText(`projects.${key}`, tokens);
}

function renderNameField(initialName = '')
{
    return RenderNameField({
        name: fields.name,
        label: text('newDialog.nameLabel'),
        placeholder: text('newDialog.namePlaceholder'),
        value: initialName,
    });
}

function renderTemplates()
{
    const legend = Render({
        tag: DialogTags.legend,
        textContent: text('newDialog.templateLegend'),
    });
    return Render({
        tag: DialogTags.fieldset,
        className: DialogClasses.templates,
    }, [
        legend,
        RenderRadioChoice({
            name: fields.template,
            value: ProjectTemplate.game,
            label: text('newDialog.templateGame'),
            checked: true,
        }),
        RenderRadioChoice({
            name: fields.template,
            value: ProjectTemplate.empty,
            label: text('newDialog.templateEmpty'),
        }),
    ]);
}

function renderSaveAsDialog(initialName)
{
    return RenderDialog([
        RenderHeading(text('saveAsDialog.heading')),
        renderNameField(initialName),
        RenderActions([
            RenderButton({
                label: text('newDialog.cancel'),
                value: DialogValues.cancel,
                validates: false,
            }),
            RenderButton({
                label: text('saveAsDialog.save'),
                value: DialogValues.create,
                primary: true,
            }),
        ]),
    ]);
}

function renderNewDialog()
{
    return RenderDialog([
        RenderHeading(text('newDialog.heading')),
        renderNameField(),
        renderTemplates(),
        RenderActions([
            RenderButton({
                label: text('newDialog.cancel'),
                value: DialogValues.cancel,
                validates: false,
            }),
            RenderButton({
                label: text('newDialog.create'),
                value: DialogValues.create,
                primary: true,
            }),
        ]),
    ]);
}

function rowHover(summary)
{
    const saved = summary.savedAt
        ? text('loadDialog.savedAt', { time: new Date(summary.savedAt).toLocaleString() })
        : text('loadDialog.neverSaved');
    return text('loadDialog.rowTitle', {
        edited: summary.edited,
        removed: summary.removed,
        decks: summary.decks,
        saved,
    });
}

function renderRow(summary, isCurrent)
{
    const name = Render({
        tag: DialogTags.span,
        className: DialogClasses.rowName,
        textContent: summary.name,
    });
    const meta = Render({
        tag: DialogTags.span,
        className: DialogClasses.rowMeta,
        textContent: isCurrent
            ? text('loadDialog.current')
            : '',
    });
    const row = Render({
        tag: DialogTags.button,
        type: DialogInputTypes.button,
        className: isCurrent
            ? `${DialogClasses.row} ${DialogClasses.rowCurrent}`
            : DialogClasses.row,
        title: rowHover(summary),
    }, [
        name,
        meta,
    ]);
    row.dataset[uiTable.dataKey] = summary.id;
    return row;
}

function renderRows(summaries, currentId)
{
    const list = Render({
        tag: DialogTags.div,
        className: DialogClasses.list,
    });
    if (!summaries.length)
    {
        list.textContent = text('loadDialog.empty');
        return list;
    }
    list.append(...summaries.map((summary) => renderRow(summary, summary.id === currentId)));
    return list;
}

function renderUnsavedDialog(name)
{
    return RenderDialog([
        RenderHeading(text('unsavedDialog.heading', { name })),
        RenderNote(text('unsavedDialog.note')),
        RenderActions([
            RenderButton({
                label: text('unsavedDialog.cancel'),
                value: DialogValues.cancel,
            }),
            RenderButton({
                label: text('unsavedDialog.discardAndSwitch'),
                value: DialogValues.discard,
            }),
            RenderButton({
                label: text('unsavedDialog.saveAndSwitch'),
                value: DialogValues.save,
                primary: true,
            }),
        ]),
    ]);
}

function renderNoticeDialog(message)
{
    return RenderDialog([
        RenderHeading(text('noticeDialog.heading')),
        RenderNote(message),
        RenderActions([
            RenderButton({
                label: text('noticeDialog.ok'),
                value: DialogValues.ok,
                primary: true,
            }),
        ]),
    ]);
}

export class ProjectUi
{
    #session;
    #toast;
    #isLocalServer;
    #refreshTimer = null;

    constructor({ session, toast, isLocalServer })
    {
        this.#session = session;
        this.#toast = toast;
        this.#isLocalServer = isLocalServer;
    }

    /** The question before a switch drops unsaved changes: Save, Discard or Cancel. */
    async ConfirmSwitch(name)
    {
        const { value } = await ShowDialog(renderUnsavedDialog(name));
        return choiceChoices[value] ?? SwitchChoice.Cancel;
    }

    /** A modal that tells the owner something went wrong; resolves when it is closed. */
    async Notify(message)
    {
        await ShowDialog(renderNoticeDialog(message));
    }

    async OpenNew()
    {
        const { value, formData } = await ShowDialog(renderNewDialog());
        if (value !== DialogValues.create)
        {
            return;
        }
        await this.#session.CreateProject({
            name: formData.get(fields.name),
            template: formData.get(fields.template),
        });
    }

    async OpenSaveAs()
    {
        const copyName = text('saveAsDialog.copyName', { name: this.#session.Name });
        const { value, formData } = await ShowDialog(renderSaveAsDialog(copyName));
        if (value !== DialogValues.create)
        {
            return;
        }
        await this.#session.SaveAs(formData.get(fields.name));
    }

    async OpenLoad()
    {
        let summaries = [];
        try
        {
            summaries = await this.#session.List();
        }
        catch (error)
        {
            this.#toast(text('toast.storageFailed', { message: error.message }));
            return;
        }
        const dialog = this.#renderLoadDialog(summaries);
        await ShowDialog(dialog);
    }

    ExportProject()
    {
        this.#session.Export();
    }

    ExportToGame()
    {
        return this.#session.ExportToGame();
    }

    /** Repaints the title-bar label soon; a burst of edits repaints once. */
    refresh()
    {
        clearTimeout(this.#refreshTimer);
        this.#refreshTimer = setTimeout(() => this.paintNow(), uiTable.refreshDelayMs);
    }

    paintNow()
    {
        const label = document.getElementById(ids.label);
        if (!label)
        {
            return;
        }
        const unsaved = this.#session.HasUnsaved();
        const name = this.#session.Name;
        const note = this.#session.IsDefault()
            ? text('label.gameNote')
            : text('label.otherNote');
        const state = unsaved
            ? text('label.unsaved', { name })
            : text('label.saved', { name });
        label.textContent = text('label.text', { name }) + (unsaved
            ? text('label.unsavedMark')
            : '');
        label.title = `${state} ${note}`;
        label.classList.toggle(DialogClasses.labelDirty, unsaved);
        this.#paintGameWriteButtons();
        const exportItem = document.getElementById(ids.exportToGameItem);
        if (exportItem)
        {
            exportItem.hidden = this.#session.IsDefault();
        }
    }

    // Buttons that write the game's files make no sense inside another project.
    #paintGameWriteButtons()
    {
        const hides = !this.#session.IsDefault() || !this.#isLocalServer;
        const selectors = bootTable.gameWriteButtonIds.map((id) => `#${id}`);
        selectors.push(bootTable.webMode.hiddenSectionSelector);
        for (const selector of selectors)
        {
            document.querySelector(selector)?.classList.toggle(uiTable.hiddenClass, hides);
        }
    }

    #renderLoadDialog(summaries)
    {
        const list = renderRows(summaries, this.#session.Id);
        list.addEventListener(DialogEvents.click, (event) => this.#onRowClick(event));
        const importInput = Render({
            tag: DialogTags.input,
            type: DialogInputTypes.file,
            accept: uiTable.importAccept,
            hidden: true,
        });
        importInput.addEventListener(DialogEvents.change, () => this.#onImport(importInput));
        const importButton = RenderButton({
            label: text('loadDialog.importButton'),
            value: '',
        });
        importButton.type = DialogInputTypes.button;
        importButton.addEventListener(DialogEvents.click, () => importInput.click());
        return RenderDialog([
            RenderHeading(text('loadDialog.heading')),
            list,
            importInput,
            RenderActions([
                importButton,
                RenderButton({
                    label: text('loadDialog.close'),
                    value: DialogValues.cancel,
                }),
            ]),
        ]);
    }

    #onRowClick(event)
    {
        const row = event.target.closest(DialogSelectors.row);
        const id = row?.dataset[uiTable.dataKey];
        if (!id)
        {
            return;
        }
        CloseDialogOf(row);
        if (id !== this.#session.Id)
        {
            this.#session.OpenProject(id);
        }
    }

    async #onImport(input)
    {
        const file = input.files?.[0];
        if (!file)
        {
            return;
        }
        CloseDialogOf(input);
        if (file.size > ProjectMaxBytes)
        {
            await this.Notify(text('toast.importFailed', { message: text('error.tooLarge') }));
            return;
        }
        let rawText = '';
        try
        {
            rawText = await file.text();
        }
        catch (error)
        {
            this.#toast(text('toast.importFailed', { message: error.message }));
            return;
        }
        await this.#session.ImportProject(rawText);
    }
}
