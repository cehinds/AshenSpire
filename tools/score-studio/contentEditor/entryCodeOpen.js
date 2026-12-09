// Opens a file in the Code pane from the Game rules editor. It loads on a click, because the
// Code view needs the whole workspace and the editor does not.
import explorer from '../studio/workspace/config/explorerConfig.js';
import { FollowSelection } from '../studio/workspace/code/codeFollow.js';
import { OpenTab } from '../studio/workspace/code/codeState.js';
import { RevealKeys } from '../studio/workspace/code/codeView.js';
import { RevealPane } from '../studio/workspace/hosted/revealPane.js';
import { LoadSourceText, SourceFileRecord } from '../studio/workspace/nav/sourceFiles.js';

const { panes } = explorer;

/** Opens the file in Code with these top-level keys selected; false when it cannot be read. */
export async function OpenFileInCode(path, keys)
{
    if (!await LoadSourceText(path))
    {
        return false;
    }
    // A pending follow of the card selection would replace this tab, so it settles first.
    FollowSelection();
    if (keys?.length)
    {
        RevealKeys(path, keys);
    }
    OpenTab(SourceFileRecord(path));
    RevealPane(panes.code);
    return true;
}
