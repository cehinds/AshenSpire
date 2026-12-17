// The open project: its name, whether it holds unsaved changes, and Save, Export and switching.
// A switch writes the target workspace where the draft restore reads it, then reloads the page,
// so every project opens through the same boot path as a reload.
import {
    BuildProjectRecord,
    DefaultProjectId,
    IsProjectId,
    ProjectFileExtension,
    ProjectMaxBytes,
    ProjectStorageNames,
    SnapshotSignature,
} from './projectFormat.js';
import { ProjectBackendKind } from './projectBackends.js';
import {
    HandoffMarkerKey,
    TryWriteReloadDraft,
    WriteReloadHandoff,
} from './projectHandoff.js';
import { StartOptionById } from './startOptions/startOptions.js';
import { StableJson } from '../studioSaveFiles.js';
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

// The saved decks as text, so later edits to the live arrays cannot change the baseline.
function savedDecksJsonOf(record)
{
    const savedDecks = record.snapshot?.customDecks;
    return savedDecks
        ? StableJson(savedDecks)
        : null;
}

export class ProjectSession
{
    #deps;
    #record = null;
    #savedDecksJson = null;
    #baseline = null;

    // deps: store, storage, keys { draft, workingContext, scope }, snapshot(), workingContext(),
    // isStudioDirty(), saveGame(), discardPendingDraft(), revision(), startSnapshot(recipe),
    // startOptions(), draftRestored(), handoffApplied(), commitFocusedField(), isAutosaveOn(),
    // confirmSwitch(name), toast(text),
    // notify(text), reload(), download(name, value), now().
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

    /**
     * Opens the project the last visit left open and rebaselines one just switched to.
     * A project that cannot be read is never replaced by the default one: the workspace is
     * kept as a new recovered project and its old id is returned as recoveredFrom.
     */
    async Init()
    {
        const wanted = this.#readActiveId();
        const found = await this.#deps.store.Read(wanted);
        const justSwitched = this.#consumeSwitchedFlag();
        const restoreExpected = justSwitched || this.#deps.handoffApplied();
        const restoreFailed = restoreExpected && found?.snapshot && !this.#deps.draftRestored();
        if (!found || restoreFailed)
        {
            return this.#recover(wanted);
        }
        this.#adopt(found);
        if (justSwitched && found.snapshot)
        {
            await this.#takeLiveAsSaved();
        }
        this.#rememberActive();
        return { recoveredFrom: null };
    }

    List()
    {
        return this.#deps.store.List();
    }

    /** Projects ordered by most recently saved first, for File > Open recent. */
    async RecentProjects()
    {
        const summaries = await this.List();
        return [...summaries].sort((first, second) =>
            String(second.savedAt ?? '').localeCompare(String(first.savedAt ?? ''))
        );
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

    // The game's files hold the cards, art and decks; the project record keeps the rest.
    /** Saves the project; the default project also writes the game's files first. */
    async Save(options = {})
    {
        this.#deps.commitFocusedField();
        if (this.IsDefault())
        {
            const outcome = await this.#deps.saveGame(options);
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
        return this.#deps.saveGame({ explicit: true });
    }

    /** Downloads the workspace as a project file, saved or not. */
    Export()
    {
        this.#deps.commitFocusedField();
        const record = this.#liveRecord();
        const fileName = `${record.id}${ProjectFileExtension}`;
        this.#deps.download(fileName, record);
        this.#deps.toast(toastText('exported', { name: record.name }));
    }

    /** Stores the workspace as a new project, opens it, and leaves this one as last saved. */
    async SaveAs(name)
    {
        if (this.StoreKind === ProjectBackendKind.Memory)
        {
            await this.#deps.notify(StudioText('projects.error.memoryOnly'));
            return false;
        }
        this.#deps.commitFocusedField();
        try
        {
            const copy = await this.#deps.store.Create({
                name,
                snapshot: this.#deps.snapshot(),
                workingContext: this.#deps.workingContext(),
            });
            this.#activate(copy);
            return true;
        }
        catch (error)
        {
            await this.#deps.notify(toastText('switchFailed', { message: error.message }));
            return false;
        }
    }

    OpenProject(id)
    {
        return this.#switchVia(() => this.#deps.store.Read(id));
    }

    CreateProject({ name, template })
    {
        const option = StartOptionById(this.#deps.startOptions(), template);
        const snapshot = option
            ? this.#deps.startSnapshot(option.snapshot)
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

    /** Renames the active non-default project in place. */
    async RenameProject(name)
    {
        if (this.StoreKind === ProjectBackendKind.Memory)
        {
            await this.#deps.notify(StudioText('projects.error.memoryOnly'));
            return false;
        }
        try
        {
            const renamed = await this.#deps.store.Rename(this.Id, name);
            this.#adopt(renamed, this.#savedDecksJson);
            this.#deps.onRenamed?.();
            this.#deps.toast(toastText('renamed', { name: renamed.name }));
            return true;
        }
        catch (error)
        {
            await this.#deps.notify(toastText('renameFailed', { message: error.message }));
            return false;
        }
    }

    /** Deletes a non-default project; if it is active, switches cleanly to the default project. */
    async DeleteProject(id = this.Id)
    {
        if (this.StoreKind === ProjectBackendKind.Memory)
        {
            await this.#deps.notify(StudioText('projects.error.memoryOnly'));
            return false;
        }
        try
        {
            const target = await this.#deps.store.Read(id);
            await this.#deps.store.Remove(id);
            if (id === this.Id)
            {
                const fallback = await this.#deps.store.Read(DefaultProjectId);
                this.#activate(fallback);
            }
            else if (target)
            {
                this.#deps.toast(toastText('deleted', { name: target.name }));
            }
            return true;
        }
        catch (error)
        {
            await this.#deps.notify(toastText('deleteFailed', { message: error.message }));
            return false;
        }
    }

    /** Discards unsaved edits and reloads this project from its last saved snapshot. */
    async RevertProject()
    {
        if (this.StoreKind === ProjectBackendKind.Memory)
        {
            await this.#deps.notify(StudioText('projects.error.memoryOnly'));
            return false;
        }
        try
        {
            const saved = await this.#deps.store.Read(this.Id);
            if (!saved)
            {
                throw new Error(StudioText('projects.error.notFound', { id: this.Id }));
            }
            this.#activate(saved);
            return true;
        }
        catch (error)
        {
            await this.#deps.notify(toastText('revertFailed', { message: error.message }));
            return false;
        }
    }

    // The game's own files are the default project's copy on a server, so nothing else is stored.
    async #recover(wantedId)
    {
        const recovered = await this.#deps.store.Create({
            name: StudioText('projects.recovered.name'),
            snapshot: this.#deps.snapshot(),
            workingContext: this.#deps.workingContext(),
        });
        this.#adopt(recovered);
        this.#rememberActive();
        return { recoveredFrom: wantedId };
    }

    // Storage that failed to open stays unwritten, so the id of the project that could not
    // be read is still there for the next visit.
    #rememberActive()
    {
        if (this.StoreKind !== ProjectBackendKind.Memory)
        {
            this.#deps.storage.setItem(this.#activeKey(), this.Id);
        }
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

    // The draft is written before the store resolves, so an autosave made meanwhile stays newest.
    // A draft that will not write is only dropped for the marker once the store has the save.
    async #storeLive()
    {
        const record = this.#liveRecord();
        const decksJson = savedDecksJsonOf(record);
        const checkpoint = this.#deps.captureReview?.();
        const draftWritten = this.#writeReloadDraft(record.snapshot);
        const stored = await this.#deps.store.Save(record);
        this.#adopt(stored, decksJson);
        if (!draftWritten)
        {
            this.#writeReloadHandoff(stored.snapshot);
        }
        this.#deps.onSaved?.(checkpoint);
    }

    // The game project on autosave keeps its game-file flow, so it needs no reload draft.
    #needsReloadDraft()
    {
        return !(this.IsDefault() && this.#deps.isAutosaveOn());
    }

    #reloadDraft(snapshot)
    {
        return {
            ...snapshot,
            studioSaveRevision: this.#deps.revision(),
        };
    }

    // True when the draft a reload restores from now holds the snapshot, or none is needed.
    #writeReloadDraft(snapshot)
    {
        if (!this.#needsReloadDraft())
        {
            return true;
        }
        return TryWriteReloadDraft({
            storage: this.#deps.storage,
            keys: this.#deps.keys,
            draft: this.#reloadDraft(snapshot),
        });
    }

    // The draft a reload restores from must hold what was just saved, even with autosave on.
    #writeReloadHandoff(snapshot)
    {
        if (!this.#needsReloadDraft())
        {
            return;
        }
        WriteReloadHandoff({
            storage: this.#deps.storage,
            keys: this.#deps.keys,
            draft: this.#reloadDraft(snapshot),
            projectId: this.Id,
        });
    }

    // The saved decks are kept as text: the live state can hold the same arrays and change them.
    // A save passes the deck text it captured before awaiting the store.
    #adopt(record, decksJson = savedDecksJsonOf(record))
    {
        this.#record = record;
        this.#baseline = record.signature;
        this.#savedDecksJson = decksJson;
    }

    /**
     * True when the decks differ from where Save deck compares them: the game's saved decks file
     * for the game project (and a project never saved), else this project's saved decks.
     */
    HasUnsavedDecks()
    {
        if (this.IsDefault() || !this.#record.snapshot)
        {
            return this.#deps.decksDifferFromFile();
        }
        const savedDecksJson = this.#savedDecksJson ?? StableJson([]);
        return savedDecksJson !== StableJson(this.#deps.currentDecks());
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
        this.#deps.commitFocusedField();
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
        if (this.StoreKind === ProjectBackendKind.Memory)
        {
            await this.#deps.notify(StudioText('projects.error.memoryOnly'));
            return false;
        }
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
            await this.#deps.notify(toastText(failureKey, { message: error.message }));
            return false;
        }
    }

    // Every key a switch writes, as { key, value }; a null value removes the key.
    #switchWrites(target)
    {
        const { keys } = this.#deps;
        const draft = target.snapshot
            ? JSON.stringify({
                ...target.snapshot,
                savedAt: this.#deps.now(),
                studioSaveRevision: this.#deps.revision(),
            })
            : null;
        if ((draft?.length ?? 0) > ProjectMaxBytes)
        {
            throw new Error(StudioText('projects.error.tooLarge'));
        }
        return [
            {
                key: keys.draft,
                value: draft,
            },
            {
                key: keys.workingContext,
                value: target.workingContext
                    ? JSON.stringify(target.workingContext)
                    : null,
            },
            {
                key: this.#activeKey(),
                value: target.id,
            },
            {
                key: this.#switchedKey(),
                value: switchedFlag,
            },
            {
                key: HandoffMarkerKey(keys.scope),
                value: null,
            },
        ];
    }

    #writeKeys(writes)
    {
        const { storage } = this.#deps;
        for (const { key, value } of writes)
        {
            if (value === null)
            {
                storage.removeItem(key);
            }
            else
            {
                storage.setItem(key, value);
            }
        }
    }

    // A failed write puts every key back and leaves autosave on; only success freezes storage.
    #activate(target)
    {
        const writes = this.#switchWrites(target);
        const previous = writes.map(({ key }) => ({
            key,
            value: this.#deps.storage.getItem(key),
        }));
        try
        {
            this.#writeKeys(writes);
        }
        catch (error)
        {
            this.#writeKeys(previous);
            throw error;
        }
        this.#deps.discardPendingDraft();
        this.#deps.reload();
    }
}
