// The Git pane: the branches the local server reports, with switch and Fetch. The server runs git
// (deployClient.js); without --editor-write the pane says so and offers nothing.
import table from './gitPane.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { RegisterPaneFactory } from '../dock/paneFactories.js';
import { GetBranches, PostFetch, PostSwitchBranch } from '../deployClient.js';
import { DeployText, Words } from '../deployText.js';
import { NotifyError, NotifySuccess } from '../deployNotify.js';
import { BuildGitList } from './gitList.js';

async function readState()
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

async function runGit(request, successWords, tokens, refresh)
{
    const answer = await request();
    if (!answer.ok)
    {
        NotifyError(DeployText(Words.topbar.toasts.failed, { error: answer.error }));
        return;
    }
    NotifySuccess(DeployText(successWords, tokens));
    refresh();
}

function buildPane()
{
    const root = document.createElement(table.view.blockTag);
    root.className = table.view.paneClass;
    const refresh = async () =>
    {
        const state = await readState();
        root.replaceChildren(BuildGitList({
            document,
            text: StudioText,
            state,
            onSwitch: (branch) => runGit(
                () => PostSwitchBranch(branch),
                Words.topbar.toasts.switched,
                { branch },
                refresh,
            ),
            onFetch: () => runGit(() => PostFetch(), Words.topbar.toasts.fetched, {}, refresh),
        }));
    };
    const timer = setInterval(
        () =>
        {
            if (root.isConnected)
            {
                refresh();
            }
        },
        table.refreshMs,
    );
    root.Dispose = () => clearInterval(timer);
    refresh();
    return root;
}

export function Wire()
{
    RegisterPaneFactory(table.factory, buildPane);
}
