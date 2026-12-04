// The Git pane: the branches the local server reports, with switch, Fetch and Refresh. The server
// runs git (deployClient.js); without --editor-write the pane says so and offers nothing. The
// pane reads the server when it is shown or Refresh is pressed, never on a timer.
import table from './gitPane.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { GetBranches, PostFetch } from '../deployClient.js';
import { DeployText, Words } from '../deployText.js';
import { NotifyError, NotifySuccess } from '../deployNotify.js';
import { BuildGitList, FocusGitKey, GitFocusKey } from './gitList.js';
import { CreateGitRefresher } from './gitRefresher.js';

const NONE = 0;

async function loadState()
{
    const answer = await GetBranches();
    return answer.ok
        ? {
            branches: answer.data.branches,
            current: answer.data.current,
            unavailable: false,
        }
        : {
            branches: [],
            current: '',
            unavailable: true,
        };
}

async function fetchRemote()
{
    const answer = await PostFetch();
    if (!answer.ok)
    {
        NotifyError(DeployText(Words.topbar.toasts.failed, { error: answer.error }));
        return;
    }
    NotifySuccess(DeployText(Words.topbar.toasts.fetched, {}));
}

// Loaded when a branch is pressed, so the pane itself needs none of Studio's save and draft code.
async function switchBranch(branch, current)
{
    const { ConfirmedBranchSwitch } = await import('./branchSwitchStudio.js');
    return ConfirmedBranchSwitch(branch, current);
}

function drawInto(root, refresher, state)
{
    const focusedKey = root.contains(document.activeElement)
        ? GitFocusKey(document.activeElement)
        : null;
    const list = BuildGitList({
        document,
        text: StudioText,
        state,
        onSwitch: (branch) => refresher.Run(() => switchBranch(branch, state.current)),
        onFetch: () => refresher.Run(fetchRemote),
        onRefresh: () => refresher.Refresh(),
    });
    root.replaceChildren(list);
    FocusGitKey(list, focusedKey);
}

function isShown(root)
{
    return root.isConnected && root.getClientRects().length > NONE;
}

/** The pane's content: standard Create(context) for a feature's module. */
export function Create(context = {})
{
    const root = document.createElement(table.view.blockTag);
    root.className = table.view.paneClass;
    const refresher = CreateGitRefresher({
        load: loadState,
        render: (state) => drawInto(root, refresher, state),
    });
    const observer = new IntersectionObserver(
        (observed) => refresher.SetVisible(observed.some((entry) => entry.isIntersecting)),
    );
    observer.observe(root);
    // A tab made active, or a pane shown again, changes the layout without the observer firing.
    const stopLayout = context.onEvent?.(
        context.events.layout,
        () => refresher.SetVisible(isShown(root)),
    );
    root.Dispose = () =>
    {
        observer.disconnect();
        stopLayout?.();
    };
    refresher.Draw();
    return root;
}
