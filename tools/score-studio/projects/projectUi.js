// The project dialogs (New, Load, Unsaved) and the project label in the title bar.
// Confirmations are modals; the session decides, this file only asks and shows.
import uiTable from './projectUi.json' with { type: 'json' };
import bootTable from '../studio/boot.json' with { type: 'json' };
import changeListUi from '../contentEditor/changeListUi.json' with { type: 'json' };
import { ChangeList } from '../contentEditor/changeList.js';
import {
    CloseMenus,
    MenuItemButton,
} from '../studio/menus.js';
import { ProjectMaxBytes } from './projectFormat.js';
import { DefaultStartOption } from './startOptions/startOptions.js';
import { SwitchChoice } from './projectSession.js';
import {
    CloseDialogOf,
    DialogClasses,
    DialogSelectors,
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
import {
    DomEvent,
    DomTag,
    InputType,
} from '../studio/kit/dom.js';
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

function renderStartOption(option, checkedOption)
{
    return RenderRadioChoice({
        name: fields.template,
        value: option.id,
        label: option.label,
        hint: option.hint,
        checked: option === checkedOption,
    });
}

function renderTemplates(options, checkedId = '')
{
    const legend = Render({
        tag: DomTag.Legend,
        textContent: text('newDialog.templateLegend'),
    });
    const checkedOption = options.find(option => option.id === checkedId)
        ?? DefaultStartOption(options);
    return Render({
        tag: DomTag.FieldSet,
        className: DialogClasses.templates,
    }, [
        legend,
        ...options.map(option => renderStartOption(option, checkedOption)),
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

function renderLoadOptionButton(onLoad)
{
    const button = RenderButton({
        label: text('newDialog.loadStartOption'),
        value: '',
        validates: false,
    });
    button.type = InputType.button;
    button.addEventListener(DomEvent.Click, onLoad);
    return button;
}

function renderNewDialog(options, onLoad)
{
    return RenderDialog([
        RenderHeading(text('newDialog.heading')),
        renderNameField(),
        renderTemplates(options),
        renderLoadOptionButton(onLoad),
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
        tag: DomTag.Span,
        className: DialogClasses.rowName,
        textContent: summary.name,
    });
    const meta = Render({
        tag: DomTag.Span,
        className: DialogClasses.rowMeta,
        textContent: isCurrent
            ? text('loadDialog.current')
            : '',
    });
    const row = Render({
        tag: DomTag.Button,
        type: InputType.button,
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
        tag: DomTag.Div,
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

function renderRenameDialog(initialName)
{
    return RenderDialog([
        RenderHeading(text('renameDialog.heading')),
        renderNameField(initialName),
        RenderActions([
            RenderButton({
                label: text('newDialog.cancel'),
                value: DialogValues.cancel,
                validates: false,
            }),
            RenderButton({
                label: text('renameDialog.save'),
                value: DialogValues.create,
                primary: true,
            }),
        ]),
    ]);
}

function renderConfirmDialog({
    heading,
    note,
    confirmLabel,
})
{
    return RenderDialog([
        RenderHeading(heading),
        RenderNote(note),
        RenderActions([
            RenderButton({
                label: text('newDialog.cancel'),
                value: DialogValues.cancel,
                validates: false,
            }),
            RenderButton({
                label: confirmLabel,
                value: DialogValues.ok,
                primary: true,
            }),
        ]),
    ]);
}

function ensureChangesStylesheet()
{
    const href = new URL(uiTable.changesStylesheet, document.baseURI).href;
    const exists = [...document.querySelectorAll(uiTable.stylesheetSelector)]
        .some(link => link.href === href);
    if (exists)
    {
        return;
    }
    const link = document.createElement(uiTable.stylesheetTag);
    link.rel = uiTable.stylesheetRel;
    link.href = href;
    document.head.append(link);
}

export class ProjectUi
{
    #session;
    #toast;
    #isLocalServer;
    #computeChanges;
    #startOptions;
    #startOptionUi;
    #refreshTimer = null;

    constructor({
        session,
        toast,
        isLocalServer,
        computeChanges = null,
        startOptions,
        startOptionUi,
    })
    {
        this.#session = session;
        this.#toast = toast;
        this.#isLocalServer = isLocalServer;
        this.#computeChanges = computeChanges;
        this.#startOptions = startOptions;
        this.#startOptionUi = startOptionUi;
        document.getElementById(ids.fileMenuButton)?.addEventListener(
            DomEvent.Click,
            () => this.RefreshRecentMenu(),
        );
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
        const dialog = renderNewDialog(
            this.#startOptions(),
            () => this.#loadIntoNewDialog(dialog),
        );
        const { value, formData } = await ShowDialog(dialog);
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

    async OpenRename()
    {
        if (this.#session.IsDefault())
        {
            await this.Notify(text('error.cannotRenameDefault'));
            return;
        }
        const { value, formData } = await ShowDialog(renderRenameDialog(this.#session.Name));
        if (value !== DialogValues.create)
        {
            return;
        }
        const renamed = await this.#session.RenameProject(formData.get(fields.name));
        if (renamed)
        {
            this.paintNow();
        }
    }

    async OpenDelete()
    {
        if (this.#session.IsDefault())
        {
            await this.Notify(text('error.cannotDeleteDefault'));
            return;
        }
        const { value } = await ShowDialog(renderConfirmDialog({
            heading: text('deleteDialog.heading', { name: this.#session.Name }),
            note: text('deleteDialog.note'),
            confirmLabel: text('deleteDialog.confirm'),
        }));
        if (value === DialogValues.ok)
        {
            await this.#session.DeleteProject();
        }
    }

    async OpenRevert()
    {
        const { value } = await ShowDialog(renderConfirmDialog({
            heading: text('revertDialog.heading', { name: this.#session.Name }),
            note: text('revertDialog.note'),
            confirmLabel: text('revertDialog.confirm'),
        }));
        if (value === DialogValues.ok)
        {
            await this.#session.RevertProject();
        }
    }

    async OpenChangesVsGame()
    {
        ensureChangesStylesheet();
        const changes = this.#computeChanges
            ? this.#computeChanges()
            : { files: [] };
        const view = new ChangeList({
            ...changeListUi,
            text: {
                ...changeListUi.text,
                heading: text('changesDialog.listHeading'),
                none: text('changesDialog.none'),
            },
        });
        view.Show(changes);
        const dialog = RenderDialog([
            RenderHeading(text('changesDialog.heading', { name: this.#session.Name })),
            view.element,
            RenderActions([
                RenderButton({
                    label: text('changesDialog.close'),
                    value: DialogValues.cancel,
                    primary: true,
                }),
            ]),
        ]);
        dialog.classList.add(uiTable.changesDialogClass);
        await ShowDialog(dialog);
    }

    async RefreshRecentMenu()
    {
        const panel = document.getElementById(ids.recentPanel);
        if (!panel)
        {
            return;
        }
        let summaries = [];
        try
        {
            summaries = (await this.#session.RecentProjects()).slice(0, uiTable.recentLimit);
        }
        catch
        {
            summaries = [];
        }
        if (!summaries.length)
        {
            const empty = MenuItemButton('', text('menu.recentEmpty'));
            empty.disabled = true;
            panel.replaceChildren(empty);
            return;
        }
        panel.replaceChildren(...summaries.map((summary) => this.#renderRecentItem(summary)));
    }

    #renderRecentItem(summary)
    {
        const isCurrent = summary.id === this.#session.Id;
        const suffix = isCurrent
            ? ` (${text('loadDialog.current')})`
            : '';
        const button = MenuItemButton('', `${summary.name}${suffix}`);
        button.title = rowHover(summary);
        button.dataset[uiTable.dataKey] = summary.id;
        button.addEventListener(DomEvent.Click, () =>
        {
            CloseMenus();
            if (!isCurrent)
            {
                this.#session.OpenProject(summary.id);
            }
        });
        return button;
    }

    // A start option loaded here appears in the list and is chosen, so Create uses it.
    async #loadIntoNewDialog(dialog)
    {
        const loadedId = await this.#startOptionUi.OpenLoad();
        if (!loadedId)
        {
            return;
        }
        dialog.querySelector(`.${DialogClasses.templates}`)
            .replaceWith(renderTemplates(this.#startOptions(), loadedId));
    }

    OpenSaveStartOption()
    {
        return this.#startOptionUi.OpenSave();
    }

    async OpenLoadStartOption()
    {
        await this.#startOptionUi.OpenLoad();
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

    /** True when the title-bar label shows the unsaved mark. */
    HasUnsaved()
    {
        return this.#session.HasUnsaved();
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
        const isDefault = this.#session.IsDefault();
        const renameItem = document.getElementById(ids.renameItem);
        if (renameItem)
        {
            renameItem.disabled = isDefault;
        }
        const deleteItem = document.getElementById(ids.deleteItem);
        if (deleteItem)
        {
            deleteItem.disabled = isDefault;
        }
        this.RefreshRecentMenu();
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
        list.addEventListener(DomEvent.Click, (event) => this.#onRowClick(event));
        const importInput = Render({
            tag: DomTag.Input,
            type: InputType.file,
            accept: uiTable.importAccept,
            hidden: true,
        });
        importInput.addEventListener(DomEvent.Change, () => this.#onImport(importInput));
        const importButton = RenderButton({
            label: text('loadDialog.importButton'),
            value: '',
        });
        importButton.type = InputType.button;
        importButton.addEventListener(DomEvent.Click, () => importInput.click());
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
