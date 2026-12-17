// Opens the Game rules view (the Game content sections) over the workspace: where the editor
// server is not running, the files it edits live in the workspace draft and the open project.
import { ActiveCustomTags, SetActiveCustomTags } from '../../../src/model/customTags.js';
import customTagsConfig from '../contentEditor/customTags.json' with { type: 'json' };
import customTagsSectionConfig
    from '../contentEditor/sections/customTags.json' with { type: 'json' };
import stanceRulesConfig from '../contentEditor/stanceRules.json' with { type: 'json' };
import stancesSectionConfig
    from '../contentEditor/sections/stances.json' with { type: 'json' };
import { ApplyStudioStanceOverrides } from './studioCore.js';
import { ResetRefContexts } from './cardModel.js';
import { ApplyCardTypesDraft, CARD_TYPES_FILE } from './liveCardTypes.js';
import { state } from './studioState.js';
import { GameWriters, KeepsEditsInProject } from './projectWriteGuard.js';
import { SaveDraft } from './draft.js';
import { PopulateAddFeatureDropdown } from './addFeatureList.js';
import { RegisterFightSetupActions } from './fightSetupActions.js';
import { HIDDEN_FIELDS_KEY } from '../contentEditor/fieldVisibility.js';
import { DraftTagNodesPath } from './draftTagNodes.js';
import { RegisterHitReactionActions } from './hitReactionActions.js';
import {
    PlayerCalibrationCandidateAction,
} from '../contentEditor/playerCalibrationCandidateAction.js';
import { RegisterStudioRecordSources } from './studioRecordSources.js';
import { SyncAllViews } from './views.js';
import {
    OpenContentEditor,
    NewContentRecord,
    ShowContentSection,
} from '../contentEditor/contentEditor.js';

const CONTENT_PANEL_ID = 'tab-content';
const KEEP_AUTO_NAMES_OFF = Object.freeze({ autoName: false });
const CUSTOM_TAGS_FILE = customTagsSectionConfig.file;
const STANCES_FILE = stancesSectionConfig.file;
const STANCES_SETTINGS_PATH = stanceRulesConfig.paths.settings;
const STANCES_RULES_BLOCK_KEY = stanceRulesConfig.paths.rulesBlock;
const STANCES_LIST_KEY = stanceRulesConfig.paths.list;
let customTagsListenerWired = false;

function syncCustomTagsDraft()
{
    const raw = state.gameContent?.[CUSTOM_TAGS_FILE];
    if (!raw)
    {
        SetActiveCustomTags(null);
        return;
    }
    try
    {
        SetActiveCustomTags(JSON.parse(raw));
    }
    catch
    {
        SetActiveCustomTags(null);
    }
}

function syncStancesDraft()
{
    const raw = state.gameContent?.[STANCES_FILE];
    if (!raw)
    {
        ApplyStudioStanceOverrides(null, null);
        ResetRefContexts();
        return;
    }
    try
    {
        const parsed = raw?.trim
            ? JSON.parse(raw)
            : raw;
        const settings = STANCES_SETTINGS_PATH.reduce((node, key) => node?.[key], parsed);
        const list = settings?.[STANCES_RULES_BLOCK_KEY]?.[STANCES_LIST_KEY];
        const hasSettings = Boolean(settings) && Object(settings) === settings && !Array.isArray(settings);
        ApplyStudioStanceOverrides(
            Array.isArray(list) ? list : null,
            hasSettings ? settings : null,
        );
    }
    catch
    {
        ApplyStudioStanceOverrides(null, null);
    }
    ResetRefContexts();
}

function wireCustomTagsRefresh()
{
    if (customTagsListenerWired || !globalThis.window?.addEventListener)
    {
        return;
    }
    customTagsListenerWired = true;
    const onRulesChanged = () =>
    {
        ResetRefContexts();
        PopulateAddFeatureDropdown();
        SyncAllViews();
    };
    window.addEventListener(customTagsConfig.eventName, onRulesChanged);
    window.addEventListener(stanceRulesConfig.eventName, onRulesChanged);
}

// A change to the tag tree reaches every tag list the way a change to Master tags does.
function refreshTagLists(path)
{
    if (!path.endsWith(DraftTagNodesPath))
    {
        return;
    }
    PopulateAddFeatureDropdown();
    SyncAllViews();
}

const workspaceFiles = Object.freeze({
    Has: path => Object.hasOwn(state.gameContent, path),
    Paths: () => Object.keys(state.gameContent),
    Remove(path)
    {
        delete state.gameContent[path];
        delete state.gameContentBases[path];
        if (path === CUSTOM_TAGS_FILE)
        {
            syncCustomTagsDraft();
        }
        if (path === STANCES_FILE)
        {
            syncStancesDraft();
        }
        if (path === CARD_TYPES_FILE)
        {
            SyncCardTypesFromDraft();
        }
        if (path.endsWith('game.json'))
        {
            ResetRefContexts();
            PopulateAddFeatureDropdown();
            SyncAllViews();
        }
        refreshTagLists(path);
        SaveDraft(KEEP_AUTO_NAMES_OFF);
    },
    Read: path => state.gameContent[path],
    Base: path => state.gameContentBases[path],
    Write(path, text, baseText)
    {
        state.gameContent[path] = text;
        // The disk text the draft was first taken from; later saves keep it.
        state.gameContentBases[path] ??= baseText;
        if (path === CUSTOM_TAGS_FILE)
        {
            syncCustomTagsDraft();
        }
        if (path === STANCES_FILE)
        {
            syncStancesDraft();
        }
        if (path === CARD_TYPES_FILE)
        {
            SyncCardTypesFromDraft();
        }
        if (path.endsWith('game.json'))
        {
            ResetRefContexts();
            PopulateAddFeatureDropdown();
            SyncAllViews();
        }
        refreshTagLists(path);
        SaveDraft(KEEP_AUTO_NAMES_OFF);
    },
});

const layout = Object.freeze({
    Get: () => state.gameRulesLayout.listWidth,
    Set(width)
    {
        state.gameRulesLayout.listWidth = width;
        SaveDraft(KEEP_AUTO_NAMES_OFF);
    },
    GetHiddenFields: () => state.gameRulesLayout[HIDDEN_FIELDS_KEY] ?? {},
    SetHiddenFields(hiddenFields)
    {
        state.gameRulesLayout[HIDDEN_FIELDS_KEY] = hiddenFields;
        SaveDraft(KEEP_AUTO_NAMES_OFF);
    },
});

/** Syncs the Studio's live card categories from the workspace draft if drafted, else shipped. */
export function SyncCardTypesFromDraft()
{
    ApplyCardTypesDraft(state.gameContent?.[CARD_TYPES_FILE]);
}

/** Returns a clone of the active custom-tags document (draft when set, else shipped). */
export function CurrentCustomTagsConfig()
{
    return structuredClone(ActiveCustomTags());
}

/** Syncs the engine's live custom tags from the workspace draft if drafted, else shipped. */
export function SyncCustomTagsFromDraft()
{
    syncCustomTagsDraft();
}

/** Syncs the Studio's live stance list from the workspace draft if drafted, else shipped. */
export function SyncStancesFromDraft()
{
    syncStancesDraft();
}

/** Builds the Game rules sections the first time the view is shown. */
export function OpenGameRules()
{
    wireCustomTagsRefresh();
    RegisterStudioRecordSources();
    RegisterFightSetupActions();
    RegisterHitReactionActions();
    PlayerCalibrationCandidateAction.Register();
    return OpenContentEditor(
        document.getElementById(CONTENT_PANEL_ID),
        workspaceFiles,
        layout,
        () => KeepsEditsInProject(GameWriters.contentEditor),
    );
}

/** Opens Game rules with workspace drafts and layout, then shows one section and entry. */
export async function ShowGameRulesSection(sectionId, entryKey)
{
    await OpenGameRules();
    return ShowContentSection(null, sectionId, entryKey);
}

/** Opens Game rules at a section and its New row, for a gallery or menu button. */
export async function NewFromSection(sectionId)
{
    await OpenGameRules();
    return NewContentRecord(sectionId);
}
