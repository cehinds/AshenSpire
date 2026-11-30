// The open project: its name, whether it holds unsaved changes, and Save, Export and switching.
// A switch writes the target workspace where the draft restore reads it, then reloads the page,
// so every project opens through the same boot path as a reload.
import {
    BuildProjectRecord,
    DefaultProjectId,
    IsProjectId,
    ProjectFileExtension,
    ProjectStorageNames,
    ProjectTemplate,
    SnapshotSignature,
} from './projectFormat.js';
import { StudioSaveResult } from '../studioSave.js';
import { StudioText } from '../studioText.js';

const switchedFlag = ProjectStorageNames.switchedValue;
const failedResults = Object.freeze([
    StudioSaveResult.Failed,
    StudioSaveResult.Stale,
]);

const ToastKey = Object.freeze({
    SwitchFailed: 'switchFailed',
    ImportFailed: 'importFailed',
});

export const SwitchChoice = Object.freeze({
    Save: 'save',
    Discard: 'discard',
    Cancel: 'cancel',
});

function toastText(key, tokens)
{
    return StudioText(`projects.toast.${key}`, tokens);
}

export class ProjectSession
{
    #deps;
    #record = null;
    #baseline = null;

    // deps: store, storage, keys { draft, workingContext, scope }, snapshot(), workingContext(),
    // isStudioDirty(), saveGame(), discardPendingDraft(), revision(), emptySnapshot(),
    // confirmSwitch(name), toast(text), reload(), download(name, value), now().
    constructor(deps)
    {
        this.#deps = deps;
    }

    get Id()
    {
        return this.#record.id;
    }

    get Name()
    {
        return this.#record.name;
    }

    get SavedAt()
    {
        return this.#record.savedAt;
    }

    get store()
    {
        return this.#deps.store;
    }

    get StoreKind()
    {
        return this.#deps.store.kind;
    }

    IsDefault()
    {
        return this.Id === DefaultProjectId;
    }

    /** Opens the project the last visit left open, and rebaselines one that was just switched to. */
    async Init()
    {
        const wanted = this.#readActiveId();
        const found = await this.#deps.store.Read(wanted);
        this.#record = found ?? await this.#deps.store.Read(DefaultProjectId);
        const justSwitched = this.#consumeSwitchedFlag();
        this.#baseline = this.#record.signature;
        if (justSwitched && this.#record.snapshot)
        {
            await this.#takeLiveAsSaved();
        }
        this.#deps.storage.setItem(this.#activeKey(), this.Id);
    }

    List()
    {
        return this.#deps.store.List();
    }

    /** True when the workspace differs from the project as last saved. */
    HasUnsaved()
    {
        if (this.#baseline === null)
        {
            return this.#deps.isStudioDirty();
        }
        return SnapshotSignature(this.#deps.snapshot()) !== this.#baseline;
    }

    /** Saves the project; the default project also writes the game's files first. */
    async Save()
    {
        if (this.IsDefault())
        {
            const outcome = await this.#deps.saveGame();
            if (failedResults.includes(outcome?.result))
            {
                return outcome;
            }
        }
        try
        {
            await this.#storeLive();
        }
        catch (error)
        {
            this.#deps.toast(toastText('storageFailed', { message: error.message }));
            return { result: StudioSaveResult.Failed };
        }
        if (!this.IsDefault())
        {
            this.#deps.toast(toastText('saved', { name: this.Name }));
        }
        return { result: StudioSaveResult.Saved };
    }

    /** Writes the workspace to the game's files, whichever project is open. */
    ExportToGame()
    {
        return this.#deps.saveGame();
    }

    /** Downloads the workspace as a project file, saved or not. */
    Export()
    {
        const record = this.#liveRecord();
        const fileName = `${record.id}${ProjectFileExtension}`;
        this.#deps.download(fileName, record);
        this.#deps.toast(toastText('exported', { name: record.name }));
    }

    OpenProject(id)
    {
        return this.#switchVia(() => this.#deps.store.Read(id));
    }

    CreateProject({ name, template })
    {
        const snapshot = template === ProjectTemplate.empty
            ? this.#deps.emptySnapshot()
            : null;
        return this.#switchVia(() => this.#deps.store.Create({
            name,
            snapshot,
        }));
    }

    ImportProject(rawText)
    {
        return this.#switchVia(
            () => this.#deps.store.Import(rawText),
            ToastKey.ImportFailed,
        );
    }

    #activeKey()
    {
        return `${ProjectStorageNames.activeIdName}${this.#deps.keys.scope}`;
    }

    #switchedKey()
    {
        return `${ProjectStorageNames.switchedName}${this.#deps.keys.scope}`;
    }

    #readActiveId()
    {
        const stored = this.#deps.storage.getItem(this.#activeKey());
        return IsProjectId(stored)
            ? stored
            : DefaultProjectId;
    }

    #consumeSwitchedFlag()
    {
        const flagged = this.#deps.storage.getItem(this.#switchedKey()) === switchedFlag;
        this.#deps.storage.removeItem(this.#switchedKey());
        return flagged;
    }

    #liveRecord()
    {
        return BuildProjectRecord({
            id: this.Id,
            name: this.Name,
            snapshot: this.#deps.snapshot(),
            workingContext: this.#deps.workingContext(),
            createdAt: this.#record.createdAt,
            savedAt: this.#deps.now(),
        });
    }

    async #storeLive()
    {
        const stored = await this.#deps.store.Save(this.#liveRecord());
        this.#record = stored;
        this.#baseline = stored.signature;
    }

    // A project just opened reads as saved: the restore may normalise its snapshot.
    async #takeLiveAsSaved()
    {
        try
        {
            await this.#storeLive();
        }
        catch (error)
        {
            this.#deps.toast(toastText('storageFailed', { message: error.message }));
        }
    }

    async #settleUnsaved()
    {
        if (!this.HasUnsaved())
        {
            return true;
        }
        const choice = await this.#deps.confirmSwitch(this.Name);
        if (choice === SwitchChoice.Save)
        {
            const outcome = await this.Save();
            const failed = failedResults.includes(outcome.result);
            if (failed)
            {
                this.#deps.toast(toastText('saveFailed', { name: this.Name }));
            }
            return !failed;
        }
        return choice === SwitchChoice.Discard;
    }

    // resolveTarget runs after the unsaved question, so a cancel creates and imports nothing.
    async #switchVia(resolveTarget, failureKey = ToastKey.SwitchFailed)
    {
        if (!await this.#settleUnsaved())
        {
            return false;
        }
        try
        {
            const target = await resolveTarget();
            if (!target)
            {
                return false;
            }
            this.#activate(target);
            return true;
        }
        catch (error)
        {
            this.#deps.toast(toastText(failureKey, { message: error.message }));
            return false;
        }
    }

    #activate(target)
    {
        const {
            storage,
            keys,
        } = this.#deps;
        this.#deps.discardPendingDraft();
        if (target.snapshot)
        {
            const draft = {
                ...target.snapshot,
                savedAt: this.#deps.now(),
                studioSaveRevision: this.#deps.revision(),
            };
            storage.setItem(keys.draft, JSON.stringify(draft));
        }
        else
        {
            storage.removeItem(keys.draft);
        }
        if (target.workingContext)
        {
            storage.setItem(keys.workingContext, JSON.stringify(target.workingContext));
        }
        else
        {
            storage.removeItem(keys.workingContext);
        }
        storage.setItem(this.#activeKey(), target.id);
        storage.setItem(this.#switchedKey(), switchedFlag);
        this.#deps.reload();
    }
}
