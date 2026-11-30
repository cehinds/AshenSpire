// The project dialogs (New, Load, Unsaved) and the project label in the title bar.
// Confirmations are modals; the session decides, this file only asks and shows.
import uiTable from './projectUi.json' with { type: 'json' };
import bootTable from '../studio/boot.json' with { type: 'json' };
import {
    ProjectMaxBytes,
    ProjectTemplate,
} from './projectFormat.js';
import { SwitchChoice } from './projectSession.js';
import { StudioText } from '../studioText.js';

const {
    ids,
    classes,
    fields,
    values,
    tags,
    inputTypes,
    selectors,
} = uiTable;
const closeEvent = 'close';
const changeEvent = 'change';
const clickEvent = 'click';
const dialogMethod = 'dialog';
const choiceChoices = Object.freeze({
    [values.save]: SwitchChoice.Save,
    [values.discard]: SwitchChoice.Discard,
});

function text(key, tokens)
{
    return StudioText(`projects.${key}`, tokens);
}

// spec is { tag, ...properties }; the properties are set on the new element.
function render(spec, children = [])
{
    const {
        tag,
        ...properties
    } = spec;
    const element = document.createElement(tag);
    Object.assign(element, properties);
    element.append(...children);
    return element;
}

function renderButton({ label, value, primary = false, validates = true })
{
    return render({
        tag: tags.button,
        value,
        textContent: label,
        className: primary
            ? classes.primaryButton
            : classes.button,
        formNoValidate: !validates,
    });
}

function renderActions(buttons)
{
    return render({
        tag: tags.div,
        className: classes.actions,
    }, buttons);
}

function renderForm(children)
{
    return render({
        tag: tags.form,
        method: dialogMethod,
    }, children);
}

function renderHeading(label)
{
    return render({
        tag: tags.h3,
        textContent: label,
    });
}

// Resolves with the dialog's returnValue when it closes; Escape gives an empty one.
function showDialog(dialog)
{
    document.body.append(dialog);
    return new Promise((resolveDialog) =>
    {
        dialog.addEventListener(closeEvent, () =>
        {
            const result = {
                value: dialog.returnValue,
                form: dialog.querySelector(selectors.dialogForm),
            };
            const formData = new FormData(result.form);
            dialog.remove();
            resolveDialog({
                value: result.value,
                formData,
            });
        });
        dialog.showModal();
    });
}

function renderDialog(children)
{
    return render({
        tag: tags.dialog,
        className: classes.dialog,
    }, [renderForm(children)]);
}

function renderNameField(initialName = '')
{
    const input = render({
        tag: tags.input,
        type: inputTypes.text,
        name: fields.name,
        required: true,
        maxLength: uiTable.nameMaxLength,
        placeholder: text('newDialog.namePlaceholder'),
        autocomplete: uiTable.autocomplete,
        value: initialName,
    });
    const label = render({
        tag: tags.span,
        textContent: text('newDialog.nameLabel'),
    });
    return render({
        tag: tags.label,
        className: classes.field,
    }, [
        label,
        input,
    ]);
}

function renderTemplateChoice({ value, label, checked })
{
    const radio = render({
        tag: tags.input,
        type: inputTypes.radio,
        name: fields.template,
        value,
        checked,
    });
    const words = render({
        tag: tags.span,
        textContent: label,
    });
    return render({
        tag: tags.label,
        className: classes.choice,
    }, [
        radio,
        words,
    ]);
}

function renderTemplates()
{
    const legend = render({
        tag: tags.legend,
        textContent: text('newDialog.templateLegend'),
    });
    return render({
        tag: tags.fieldset,
        className: classes.templates,
    }, [
        legend,
        renderTemplateChoice({
            value: ProjectTemplate.game,
            label: text('newDialog.templateGame'),
            checked: true,
        }),
        renderTemplateChoice({
            value: ProjectTemplate.empty,
            label: text('newDialog.templateEmpty'),
            checked: false,
        }),
    ]);
}

function renderSaveAsDialog(initialName)
{
    return renderDialog([
        renderHeading(text('saveAsDialog.heading')),
        renderNameField(initialName),
        renderActions([
            renderButton({
                label: text('newDialog.cancel'),
                value: values.cancel,
                validates: false,
            }),
            renderButton({
                label: text('saveAsDialog.save'),
                value: values.create,
                primary: true,
            }),
        ]),
    ]);
}

function renderNewDialog()
{
    return renderDialog([
        renderHeading(text('newDialog.heading')),
        renderNameField(),
        renderTemplates(),
        renderActions([
            renderButton({
                label: text('newDialog.cancel'),
                value: values.cancel,
                validates: false,
            }),
            renderButton({
                label: text('newDialog.create'),
                value: values.create,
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
    const name = render({
        tag: tags.span,
        className: classes.rowName,
        textContent: summary.name,
    });
    const meta = render({
        tag: tags.span,
        className: classes.rowMeta,
        textContent: isCurrent
            ? text('loadDialog.current')
            : '',
    });
    const row = render({
        tag: tags.button,
        type: inputTypes.button,
        className: isCurrent
            ? `${classes.row} ${classes.rowCurrent}`
            : classes.row,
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
    const list = render({
        tag: tags.div,
        className: classes.list,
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
    return renderDialog([
        renderHeading(text('unsavedDialog.heading', { name })),
        render({
            tag: tags.p,
            className: classes.note,
            textContent: text('unsavedDialog.note'),
        }),
        renderActions([
            renderButton({
                label: text('unsavedDialog.cancel'),
                value: values.cancel,
            }),
            renderButton({
                label: text('unsavedDialog.discardAndSwitch'),
                value: values.discard,
            }),
            renderButton({
                label: text('unsavedDialog.saveAndSwitch'),
                value: values.save,
                primary: true,
            }),
        ]),
    ]);
}

function renderNoticeDialog(message)
{
    return renderDialog([
        renderHeading(text('noticeDialog.heading')),
        render({
            tag: tags.p,
            className: classes.note,
            textContent: message,
        }),
        renderActions([
            renderButton({
                label: text('noticeDialog.ok'),
                value: values.ok,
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
        const { value } = await showDialog(renderUnsavedDialog(name));
        return choiceChoices[value] ?? SwitchChoice.Cancel;
    }

    /** A modal that tells the owner something went wrong; resolves when it is closed. */
    async Notify(message)
    {
        await showDialog(renderNoticeDialog(message));
    }

    async OpenNew()
    {
        const { value, formData } = await showDialog(renderNewDialog());
        if (value !== values.create)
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
        const { value, formData } = await showDialog(renderSaveAsDialog(copyName));
        if (value !== values.create)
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
        await showDialog(dialog);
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
        label.classList.toggle(classes.labelDirty, unsaved);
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
        list.addEventListener(clickEvent, (event) => this.#onRowClick(event));
        const importInput = render({
            tag: tags.input,
            type: inputTypes.file,
            accept: uiTable.importAccept,
            hidden: true,
        });
        importInput.addEventListener(changeEvent, () => this.#onImport(importInput));
        const importButton = renderButton({
            label: text('loadDialog.importButton'),
            value: '',
        });
        importButton.type = inputTypes.button;
        importButton.addEventListener(clickEvent, () => importInput.click());
        return renderDialog([
            renderHeading(text('loadDialog.heading')),
            list,
            importInput,
            renderActions([
                importButton,
                renderButton({
                    label: text('loadDialog.close'),
                    value: values.cancel,
                }),
            ]),
        ]);
    }

    #closeLoadDialog(control)
    {
        control.closest(tags.dialog)?.close();
    }

    #onRowClick(event)
    {
        const row = event.target.closest(selectors.row);
        const id = row?.dataset[uiTable.dataKey];
        if (!id)
        {
            return;
        }
        this.#closeLoadDialog(row);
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
        this.#closeLoadDialog(input);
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
