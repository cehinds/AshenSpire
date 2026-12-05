// Opens the Game rules view (the Game content sections) over the workspace: where the editor
// server is not running, the files it edits live in the workspace draft and the open project.
import { SetActiveCustomTags } from '../../../src/model/customTags.js';
import customTagsConfig from '../contentEditor/customTags.json' with { type: 'json' };
import customTagsSectionConfig
    from '../contentEditor/sections/customTags.json' with { type: 'json' };
import { state } from './studioState.js';
import { SaveDraft } from './draft.js';
import { PopulateAddFeatureDropdown } from './addFeatureList.js';
import { RegisterFightSetupActions } from './fightSetupActions.js';
import { RegisterStudioRecordSources } from './studioRecordSources.js';
import { SyncAllViews } from './views.js';
import {
    OpenContentEditor,
    ShowContentSection,
} from '../contentEditor/contentEditor.js';

const CONTENT_PANEL_ID = 'tab-content';
const KEEP_AUTO_NAMES_OFF = Object.freeze({ autoName: false });
const CUSTOM_TAGS_FILE = customTagsSectionConfig.file;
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

function wireCustomTagsRefresh()
{
    if (customTagsListenerWired || !globalThis.window?.addEventListener)
    {
        return;
    }
    customTagsListenerWired = true;
    window.addEventListener(customTagsConfig.eventName, () =>
    {
        PopulateAddFeatureDropdown();
        SyncAllViews();
    });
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
});

/** Syncs the engine's live custom tags from the workspace draft if drafted, else shipped. */
export function SyncCustomTagsFromDraft()
{
    syncCustomTagsDraft();
}

/** Builds the Game rules sections the first time the view is shown. */
export function OpenGameRules()
{
    wireCustomTagsRefresh();
    RegisterStudioRecordSources();
    RegisterFightSetupActions();
    return OpenContentEditor(
        document.getElementById(CONTENT_PANEL_ID),
        workspaceFiles,
        layout,
    );
}

/** Opens Game rules with workspace drafts and layout, then shows one section. */
export async function ShowGameRulesSection(sectionId)
{
    await OpenGameRules();
    return ShowContentSection(null, sectionId);
}
