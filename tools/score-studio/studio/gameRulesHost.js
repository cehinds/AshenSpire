// Opens the Game rules view (the Game content sections) over the workspace: where the editor
// server is not running, the files it edits live in the workspace draft and the open project.
import { state } from './studioState.js';
import { SaveDraft } from './draft.js';
import { OpenContentEditor } from '../contentEditor/contentEditor.js';

const CONTENT_PANEL_ID = 'tab-content';
const KEEP_AUTO_NAMES_OFF = Object.freeze({ autoName: false });

const workspaceFiles = Object.freeze({
    Has: path => Object.hasOwn(state.gameContent, path),
    Paths: () => Object.keys(state.gameContent),
    Remove(path)
    {
        delete state.gameContent[path];
        delete state.gameContentBases[path];
        SaveDraft(KEEP_AUTO_NAMES_OFF);
    },
    Read: path => state.gameContent[path],
    Base: path => state.gameContentBases[path],
    Write(path, text, baseText)
    {
        state.gameContent[path] = text;
        // The disk text the draft was first taken from; later saves keep it.
        state.gameContentBases[path] ??= baseText;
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

/** Builds the Game rules sections the first time the view is shown. */
export function OpenGameRules()
{
    return OpenContentEditor(
        document.getElementById(CONTENT_PANEL_ID),
        workspaceFiles,
        layout,
    );
}
