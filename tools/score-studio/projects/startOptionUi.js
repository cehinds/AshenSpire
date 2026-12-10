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
    DomTag,
    InputType,
} from '../studio/kit/dom.js';
import { StudioText } from '../studioText.js';

const { endpoint } = startTable.save;
const { fields } = uiTable;
const {
    keys,
    words,
} = startTable;
const { http } = words;

function renderSaveDialog()
{
    return RenderDialog([
        RenderHeading(StudioText(keys.saveDialog.heading)),
        RenderNote(StudioText(keys.saveDialog.note)),
        RenderNameField({
            name: fields.name,
            label: StudioText(keys.saveDialog.nameLabel),
            placeholder: StudioText(keys.saveDialog.namePlaceholder),
        }),
        RenderNameField({
            name: fields.hint,
            label: StudioText(keys.saveDialog.hintLabel),
            placeholder: StudioText(keys.saveDialog.hintPlaceholder),
            required: false,
        }),
        RenderActions([
            RenderButton({
                label: StudioText(keys.saveDialog.cancel),
                value: DialogValues.cancel,
                validates: false,
            }),
            RenderButton({
                label: StudioText(keys.saveDialog.save),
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
            keys.saveFailed,
            StudioText(keys.saved, { name }),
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
            keys.loadFailed,
            StudioText(keys.loaded, { name: file.name }),
        );
    }

    #pickFile()
    {
        return new Promise(resolveFile =>
        {
            const input = document.createElement(DomTag.Input);
            input.type = InputType.file;
            input.accept = uiTable.importAccept;
            input.addEventListener(DomEvent.Change, () => resolveFile(input.files?.[0] ?? null));
            input.addEventListener(words.events.cancel, () => resolveFile(null));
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
            await this.#notify(StudioText(keys.loadFailed, { message: StudioText(keys.notJson) }));
            return null;
        }
        const problems = StartOptionProblems(option, file.name);
        if (problems.length)
        {
            await this.#notify([StudioText(keys.problemsHeading), ...problems].join(words.sentenceJoiner));
            return null;
        }
        return option;
    }

    async #add(body, failedKey, doneText)
    {
        try
        {
            const reply = await this.#fetchJson(endpoint, {
                method: http.post,
                headers: { [http.contentTypeHeader]: http.jsonType },
                body: JSON.stringify(body),
            });
            if (!reply.json?.ok)
            {
                throw new Error(reply.json?.error ?? StudioText(keys.readOnly));
            }
            const loaded = await LoadStartOptions(undefined, undefined, reply.json.files);
            this.#setOptions(loaded.options);
            this.#toast(doneText);
            return reply.json.id;
        }
        catch (error)
        {
            await this.#notify(StudioText(failedKey, { message: error.message }));
            return null;
        }
    }
}
