// Saving a start option from the open project and loading one from a file, from the File menu and
// from the New project dialog. The server writes the files (tools/score-studio-start-options.mjs).
import startTable from './startOptions/startOptions.json' with { type: 'json' };
import uiTable from './projectUi.json' with { type: 'json' };
import {
    LoadStartOptions,
    StartOptionIdFrom,
    StartOptionProblems,
} from './startOptions/startOptions.js';
import {
    DialogValues,
    RenderActions,
    RenderButton,
    RenderDialog,
    RenderHeading,
    RenderNameField,
    RenderNote,
    ShowDialog,
} from '../dialogKit.js';
import {
    DomEvent,
    InputType,
} from '../studio/kit/dom.js';
import { StudioText } from '../studioText.js';

const { endpoint } = startTable.save;
const { fields } = uiTable;
const JSON_TYPE = 'application/json';
const POST = 'POST';
const CANCEL_EVENT = 'cancel';

function text(key, tokens)
{
    return StudioText(`projects.startOption.${key}`, tokens);
}

function renderSaveDialog()
{
    return RenderDialog([
        RenderHeading(text('saveDialog.heading')),
        RenderNote(text('saveDialog.note')),
        RenderNameField({
            name: fields.name,
            label: text('saveDialog.nameLabel'),
            placeholder: text('saveDialog.namePlaceholder'),
        }),
        RenderNameField({
            name: fields.hint,
            label: text('saveDialog.hintLabel'),
            placeholder: text('saveDialog.hintPlaceholder'),
            required: false,
        }),
        RenderActions([
            RenderButton({
                label: text('saveDialog.cancel'),
                value: DialogValues.cancel,
                validates: false,
            }),
            RenderButton({
                label: text('saveDialog.save'),
                value: DialogValues.create,
                primary: true,
            }),
        ]),
    ]);
}

/** The start options a project can be made from, saved from the workspace or loaded from disk. */
export class StartOptionUi
{
    #fetchJson;
    #snapshot;
    #notify;
    #toast;
    #setOptions;

    constructor({
        fetchJson,
        snapshot,
        notify,
        toast,
        setOptions,
    })
    {
        this.#fetchJson = fetchJson;
        this.#snapshot = snapshot;
        this.#notify = notify;
        this.#toast = toast;
        this.#setOptions = setOptions;
    }

    /** File > Save as start option: the open workspace becomes a choice in the New dialog. */
    async OpenSave()
    {
        const { value, formData } = await ShowDialog(renderSaveDialog());
        if (value !== DialogValues.create)
        {
            return;
        }
        const name = formData.get(fields.name).trim();
        const option = {
            id: StartOptionIdFrom(name),
            label: name,
            hint: formData.get(fields.hint).trim(),
            snapshot: {
                base: startTable.snapshotBase,
                snapshot: this.#snapshot(),
            },
        };
        await this.#add(
            {
                option,
                fileName: '',
            },
            'saveFailed',
            text('saved', { name }),
        );
    }

    /** Picks a .json file, checks it and adds it; resolves the new option's id, or null. */
    async OpenLoad()
    {
        const file = await this.#pickFile();
        if (!file)
        {
            return null;
        }
        const option = await this.#parse(file);
        if (!option)
        {
            return null;
        }
        return this.#add(
            {
                option,
                fileName: file.name,
            },
            'loadFailed',
            text('loaded', { name: file.name }),
        );
    }

    #pickFile()
    {
        return new Promise(resolveFile =>
        {
            const input = document.createElement('input');
            input.type = InputType.file;
            input.accept = uiTable.importAccept;
            input.addEventListener(DomEvent.Change, () => resolveFile(input.files?.[0] ?? null));
            input.addEventListener(CANCEL_EVENT, () => resolveFile(null));
            input.click();
        });
    }

    async #parse(file)
    {
        let option = null;
        try
        {
            option = JSON.parse(await file.text());
        }
        catch
        {
            await this.#notify(text('loadFailed', { message: text('notJson') }));
            return null;
        }
        const problems = StartOptionProblems(option, file.name);
        if (problems.length)
        {
            await this.#notify(`${text('problemsHeading')} ${problems.join(' ')}`);
            return null;
        }
        return option;
    }

    async #add(body, failedKey, doneText)
    {
        try
        {
            const reply = await this.#fetchJson(endpoint, {
                method: POST,
                headers: { 'Content-Type': JSON_TYPE },
                body: JSON.stringify(body),
            });
            if (!reply.json?.ok)
            {
                throw new Error(reply.json?.error ?? text('readOnly'));
            }
            const loaded = await LoadStartOptions(undefined, undefined, reply.json.files);
            this.#setOptions(loaded.options);
            this.#toast(doneText);
            return reply.json.id;
        }
        catch (error)
        {
            await this.#notify(text(failedKey, { message: error.message }));
            return null;
        }
    }
}
