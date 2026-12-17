// File > Save in the Studio: its saved files, the #draft-status pill, the draft and the Save.
// Card changes go into the game's card file, so the game plays the cards the Studio shows.

import {
    ChooseDraftOrSavedFile,
    CreateStudioSave,
    RegisterStudioSaveFile,
    StudioSaveChoice,
    StudioSavePillText,
    StudioSaveResult,
    StudioSaveStatus,
} from './studioSave.js';
import {
    StudioSaveDir,
    StudioSaveDownloadName,
    StudioSaveFiles,
    StudioSaveFileNames,
    StudioPackCardsPath,
    StableJson,
} from './studioSaveFiles.js';
import {
    ListLoadouts,
    LoadoutsLoaded,
    MarkLoadoutsSaved,
    ReplaceLoadouts,
} from './loadoutStore.js';
import { MigrateDecksIntoStore } from './studio/deckItemMigrationApply.js';
import { StudioText } from './studioText.js';
import { ApplyScoringChanges, ScoringChanges } from './weightsStaging.js';
import { DomTag } from './studio/kit/dom.js';

export const StudioSaveMenuLabel = Object.freeze({
    Local: StudioText('toolsDialogs.studioSaveUi.menuLocal'),
    Web: StudioText('toolsDialogs.studioSaveUi.menuWeb'),
});

const draftStatusId = 'draft-status';
const dirtyClass = 'is-dirty';
const loadingClass = 'is-loading';
const pillTextClass = Object.freeze({
    long: 'pill-long',
    short: 'pill-short',
});
const failedPillMs = 2500;
// Saved cards are the game's cards, so only the art layers, decks and weights can differ from a
// draft.
const draftCarriedFiles = Object.freeze([
    StudioSaveFileNames.ArtLayers,
    StudioSaveFileNames.Decks,
    StudioSaveFileNames.Weights,
]);
const toastText = Object.freeze({
    [StudioSaveResult.Saved]: StudioText(
        'toolsDialogs.studioSaveUi.saved',
        {
            cardsPath: StudioPackCardsPath,
            dir: StudioSaveDir,
        },
    ),
    [StudioSaveResult.Unchanged]: StudioText('toolsDialogs.studioSaveUi.unchanged'),
    [StudioSaveResult.Downloaded]: StudioText(
        'toolsDialogs.studioSaveUi.downloaded',
        { name: StudioSaveDownloadName },
    ),
    withHeldBack: (text, count) =>
        StudioText(
            'toolsDialogs.studioSaveUi.withHeldBack',
            {
                text,
                heldBack: StudioText('toolsDialogs.studioSaveUi.heldBack', { count }),
            },
        ),
});
const savedResults = Object.freeze([
    StudioSaveResult.Saved,
    StudioSaveResult.Unchanged,
]);

/** False only for an Unchanged Save whose caller asked for quiet: another save already spoke. */
export function ToastsSaveOutcome(outcome, { quietWhenUnchanged = false } = {})
{
    const unchanged = outcome?.result === StudioSaveResult.Unchanged;
    return !(quietWhenUnchanged && unchanged);
}

export async function FetchStudioJson(url, init)
{
    const response = await fetch(url, init);
    const json = await response.json().catch(() => null);
    return {
        status: response.status,
        json,
    };
}

function hasLayers(layerSet)
{
    return Array.isArray(layerSet?.layers);
}

function layersOr(layerSet, fallback)
{
    return hasLayers(layerSet)
        ? layerSet
        : fallback;
}

function arrayOrEmpty(value)
{
    return Array.isArray(value)
        ? value
        : [];
}

// The classes always go to the file, an empty list included, so a missing key only ever means a
// file from before classes were saved.
function classesData(rows)
{
    return arrayOrEmpty(rows);
}

/** The classes a Use saved file puts in the draft: the file's own, or the held ones if it has none. */
export function ClassesForDraft(savedDecks, held)
{
    return Array.isArray(savedDecks?.classes)
        ? savedDecks.classes
        : held;
}

/**
 * The classes after a decks file loads: its own list, even an empty one; a file from before it
 * held classes leaves the ones already loaded (from the older studioDecks.json) as they are.
 */
export function ClassesAfterLoad(loaded, data)
{
    return Array.isArray(data.classes)
        ? data.classes
        : loaded ?? [];
}

function arrayOr(value, fallback)
{
    return Array.isArray(value)
        ? value
        : fallback;
}

function renderPillText(className, text)
{
    const span = document.createElement(DomTag.Span);
    span.className = className;
    span.textContent = text;
    return span;
}

// A description with shortText gets both texts; the CSS shows the short one on narrow screens.
function paintPill(pill, description)
{
    pill.classList.remove(loadingClass);
    pill.classList.toggle(dirtyClass, description.dirty);
    pill.title = description.title;
    if (!description.shortText)
    {
        pill.textContent = description.text;
        return;
    }
    pill.replaceChildren(
        renderPillText(pillTextClass.long, description.text),
        renderPillText(pillTextClass.short, description.shortText),
    );
}

// Blurring and refocusing the field commits its value and ends its edit burst.
export function CommitFocusedField(isTextEntry)
{
    const focused = document.activeElement;
    if (isTextEntry(focused))
    {
        focused.blur();
        focused.focus();
    }
}

function registerCardsFile(deps)
{
    const cardsName = StudioSaveFileNames.Cards;
    RegisterStudioSaveFile({
        name: cardsName,
        path: StudioSaveFiles[cardsName].path,
        read: () => ({
            cards: deps.packCardChanges(),
            removedCardIds: deps.packRemovedIds(),
        }),
    });
}

function registerArtLayersFile(deps)
{
    const artLayersName = StudioSaveFileNames.ArtLayers;
    const { state, clone } = deps;
    RegisterStudioSaveFile({
        name: artLayersName,
        path: StudioSaveFiles[artLayersName].path,
        read: () => ({
            cardArtLayers: state.artLayers,
            itemArtLayers: state.itemArtLayers,
        }),
        apply: (data) =>
        {
            Object.assign(
                state,
                clone({
                    artLayers: data.cardArtLayers,
                    itemArtLayers: data.itemArtLayers,
                }),
            );
        },
    });
}

function registerDecksFile(deps)
{
    const decksName = StudioSaveFileNames.Decks;
    const { state, clone } = deps;
    RegisterStudioSaveFile({
        name: decksName,
        path: StudioSaveFiles[decksName].path,
        read: () => ({
            decks: state.customDecks,
            classes: classesData(state.customClasses),
        }),
        // Decks lose their itemKeys into loadouts, so neither file is written without the other.
        canSave: LoadoutsLoaded,
        apply: (data) =>
        {
            state.customDecks = MigrateDecksIntoStore(clone(data.decks));
            state.customClasses = ClassesAfterLoad(state.customClasses, clone(data));
        },
    });
}

function registerLoadoutsFile()
{
    const loadoutsName = StudioSaveFileNames.Loadouts;
    RegisterStudioSaveFile({
        name: loadoutsName,
        path: StudioSaveFiles[loadoutsName].path,
        read: () => ({ loadouts: ListLoadouts() }),
        canSave: LoadoutsLoaded,
        apply: (data) =>
        {
            ReplaceLoadouts(data.loadouts, { silent: true });
            MarkLoadoutsSaved();
        },
    });
}

// The weights file's read and apply come from the page (deps.weights), since they need its state.
function registerWeightsFile(deps)
{
    if (!deps.weights)
    {
        return;
    }
    const weightsName = StudioSaveFileNames.Weights;
    RegisterStudioSaveFile({
        name: weightsName,
        path: StudioSaveFiles[weightsName].path,
        read: deps.weights.read,
        apply: deps.weights.apply,
    });
}

function draftWeightsData(draft, repoScoring)
{
    const settings = draft.weightSettings;
    return {
        scoringChanges: ScoringChanges(repoScoring, draft.scoring),
        categories: settings?.categories,
        assignments: settings?.assignments,
        defaults: settings?.defaults,
    };
}

class StudioSaveUi
{
    #deps;
    #controller;
    #failedUntil = 0;

    constructor(deps, controller)
    {
        this.#deps = deps;
        this.#controller = controller;
    }

    // Writes the Save status into the pill; false when the Save scope has nothing to say.
    decoratePill(pill)
    {
        if (Date.now() < this.#failedUntil)
        {
            return true;
        }
        const description = this.#controller.describe();
        if (description)
        {
            paintPill(pill, description);
        }
        return Boolean(description);
    }

    async loadSavedFiles()
    {
        try
        {
            await this.#controller.load();
        }
        catch (error)
        {
            this.#deps.toast(StudioText(
                'toolsDialogs.studioSaveUi.loadFailed',
                { message: error.message },
            ));
        }
        this.#controller.captureBaseline();
    }

    // A draft made from other saved content than the files hold now asks one question first.
    // The answer is stored with the draft at once, so the next load does not ask again.
    async reconcileDraft(draft)
    {
        if (!this.#draftNeedsChoice(draft))
        {
            return;
        }
        const chooseDraftOrSaved = this.#deps.chooseDraftOrSaved ?? ChooseDraftOrSavedFile;
        if (await chooseDraftOrSaved() === StudioSaveChoice.UseSaved)
        {
            this.#putSavedFilesIntoDraft(draft);
        }
        draft.studioSaveRevision = this.#controller.revision();
        this.#deps.storeDraft(draft);
    }

    // With a draft, the files it carries (cards, art layers) come from the draft.
    applySavedFiles({ draftApplies, draft })
    {
        const skipNames = draftApplies
            ? this.#carriedFileNames(draft)
            : [];
        this.#controller.applyLoaded(skipNames);
    }

    // The loadouts file is carried by the draft only when the draft holds a loadouts list.
    #carriedFileNames(draft)
    {
        return Array.isArray(draft?.loadouts)
            ? [
                ...draftCarriedFiles,
                StudioSaveFileNames.Loadouts,
            ]
            : draftCarriedFiles;
    }

    /** Saves the Studio files; options.quietWhenUnchanged skips the toast when none changed. */
    async save(options = {})
    {
        CommitFocusedField(this.#deps.isTextEntry);
        this.#deps.flushDraft();
        const pill = document.getElementById(draftStatusId);
        if (this.#deps.isLocalServer)
        {
            pill.textContent = StudioSavePillText.Saving;
        }
        const sentCards = this.#deps.snapshotPackCards();
        const sentLoadouts = StableJson(ListLoadouts());
        const outcome = await this.#controller.save();
        if (savedResults.includes(outcome.result))
        {
            this.#markCardsSaved(sentCards);
            this.#markLoadoutsSaved(sentLoadouts);
        }
        if (ToastsSaveOutcome(outcome, options))
        {
            this.#deps.toast(this.#outcomeText(outcome));
        }
        if (!LoadoutsLoaded())
        {
            this.#deps.toast(StudioText('toolsDialogs.studioSaveUi.loadoutsNotLoaded'));
        }
        if (outcome.result === StudioSaveResult.Failed)
        {
            this.#showFailed(pill, outcome.detail);
            return outcome;
        }
        this.#deps.writeDraftNow();
        return outcome;
    }

    revision()
    {
        return this.#controller.revision();
    }

    /** The saved weights file's categories, moves and defaults, or null with no file. */
    savedWeightSettings()
    {
        const savedWeights = this.#controller.loadedFile(StudioSaveFileNames.Weights);
        if (!savedWeights)
        {
            return null;
        }
        return {
            categories: savedWeights.categories,
            assignments: savedWeights.assignments,
            defaults: savedWeights.defaults,
        };
    }

    hasStatus()
    {
        return this.#controller.status() !== StudioSaveStatus.None;
    }

    /** True when one saved file's content differs from what the Studio holds now. */
    hasUnsavedFile(name)
    {
        return this.#controller.isFileChanged(name);
    }

    /** True when any save file differs from its saved copy, online or on a local server. */
    hasChangedFiles()
    {
        return this.#controller.hasChangedFiles();
    }

    // True when the Studio differs from its saved files, even if it matches the game baseline.
    hasUnsavedChanges()
    {
        return this.#controller.status() === StudioSaveStatus.Draft;
    }

    #draftSaveScope(draft)
    {
        const { state } = this.#deps;
        return {
            [StudioSaveFileNames.ArtLayers]: {
                cardArtLayers: layersOr(draft.artLayers, state.artLayers),
                itemArtLayers: layersOr(draft.itemArtLayers, state.itemArtLayers),
            },
            [StudioSaveFileNames.Templates]: {
                templates: arrayOrEmpty(draft.templates),
            },
            [StudioSaveFileNames.Decks]: {
                decks: arrayOr(draft.customDecks, state.customDecks),
                classes: classesData(arrayOr(draft.customClasses, state.customClasses)),
            },
            [StudioSaveFileNames.Loadouts]: {
                loadouts: arrayOr(draft.loadouts, ListLoadouts()),
            },
            [StudioSaveFileNames.Weights]: draftWeightsData(draft, state.repoScoring),
        };
    }

    // Templates, decks, loadouts and weight settings count only when the draft carries them.
    // A file with no saved copy has nothing to differ from, so it never raises the choice.
    #draftComparedNames(draft)
    {
        const optionalKeys = {
            [StudioSaveFileNames.Templates]: draft.templates,
            [StudioSaveFileNames.Decks]: draft.customDecks,
            [StudioSaveFileNames.Loadouts]: draft.loadouts,
            [StudioSaveFileNames.Weights]: draft.weightSettings?.categories,
        };
        const carried = draftCarriedFiles.filter((name) => !(name in optionalKeys));
        const optional = Object.keys(optionalKeys)
            .filter((name) => Array.isArray(optionalKeys[name]));
        return [
            ...carried,
            ...optional,
        ].filter((name) => this.#controller.isOnDisk(name));
    }

    #draftMatchesSavedFiles(draft)
    {
        const scope = this.#draftSaveScope(draft);
        const names = this.#draftComparedNames(draft);
        return names.every((name) => this.#controller.matchesSaved(name, scope[name]));
    }

    #draftNeedsChoice(draft)
    {
        if (!this.#deps.isLocalServer)
        {
            return false;
        }
        const draftRevision = draft.studioSaveRevision;
        const madeFromThisSave = Boolean(draftRevision)
            && draftRevision === this.#controller.revision();
        const noSaveYet = !draftRevision && !this.#controller.anyOnDisk();
        if (madeFromThisSave || noSaveYet)
        {
            return false;
        }
        return !this.#draftMatchesSavedFiles(draft);
    }

    #putSavedFilesIntoDraft(draft)
    {
        const { state, clone } = this.#deps;
        const savedArt = this.#controller.loadedFile(StudioSaveFileNames.ArtLayers) ?? {
            cardArtLayers: state.repoArtLayers,
            itemArtLayers: state.repoItemArtLayers,
        };
        const savedTemplates = this.#controller.loadedFile(StudioSaveFileNames.Templates);
        const savedDecks = this.#controller.loadedFile(StudioSaveFileNames.Decks);
        const savedLoadouts = this.#controller.loadedFile(StudioSaveFileNames.Loadouts);
        // Saved cards already live in the game's card file, so the draft drops its card edits.
        Object.assign(
            draft,
            clone({
                customCards: [],
                removedCardIds: [],
                artLayers: savedArt.cardArtLayers,
                itemArtLayers: savedArt.itemArtLayers,
                templates: savedTemplates?.templates ?? [],
                customDecks: savedDecks?.decks ?? state.customDecks,
                customClasses: ClassesForDraft(savedDecks, state.customClasses),
                loadouts: savedLoadouts?.loadouts ?? ListLoadouts(),
            }),
        );
        this.#putSavedWeightsIntoDraft(draft);
    }

    // Saved weights replace the draft's applied and staged weights and its settings.
    #putSavedWeightsIntoDraft(draft)
    {
        const savedWeights = this.#controller.loadedFile(StudioSaveFileNames.Weights);
        if (!savedWeights)
        {
            return;
        }
        const repoScoring = this.#deps.state.repoScoring;
        Object.assign(
            draft,
            this.#deps.clone({
                scoring: ApplyScoringChanges(repoScoring, savedWeights.scoringChanges),
                weightSettings: this.savedWeightSettings(),
                pendingScoring: null,
                pendingBase: null,
            }),
        );
    }

    // The card changes are measured against the saved cards, so they read empty once saved.
    // An edit made while the Save was in flight keeps the cards Draft.
    #markCardsSaved(sentCards)
    {
        const sentJson = StableJson(sentCards);
        const unchangedSinceSend = StableJson(this.#deps.snapshotPackCards()) === sentJson;
        this.#deps.markPackCardsSaved(sentCards);
        if (unchangedSinceSend)
        {
            this.#controller.acceptCurrent(StudioSaveFileNames.Cards);
        }
    }

    // An edit made while the Save was in flight keeps the loadouts Draft.
    #markLoadoutsSaved(sentLoadouts)
    {
        if (StableJson(ListLoadouts()) === sentLoadouts)
        {
            MarkLoadoutsSaved();
        }
    }

    #outcomeText(outcome)
    {
        const text = outcome.message ?? toastText[outcome.result];
        const heldBack = this.#deps.heldBackCardCount?.() ?? 0;
        const notesHeldBack = heldBack > 0 && savedResults.includes(outcome.result);
        return notesHeldBack
            ? toastText.withHeldBack(text, heldBack)
            : text;
    }

    #showFailed(pill, message)
    {
        this.#failedUntil = Date.now() + failedPillMs;
        paintPill(pill, {
            text: StudioSavePillText.Failed,
            title: message ?? '',
            dirty: true,
        });
        setTimeout(() =>
        {
            this.#failedUntil = 0;
            this.#deps.refreshDirtyStatus();
        }, failedPillMs);
    }
}

// deps: the page state and the callbacks InitSaveUi in studio/studioUis.js passes.
export function InitStudioSaveUi(deps)
{
    const controller = CreateStudioSave({
        isLocalServer: deps.isLocalServer,
        fetchJson: deps.fetchJson ?? FetchStudioJson,
        download: deps.download,
    });
    registerCardsFile(deps);
    registerArtLayersFile(deps);
    registerLoadoutsFile();
    registerDecksFile(deps);
    registerWeightsFile(deps);
    return new StudioSaveUi(deps, controller);
}
