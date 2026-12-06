// N, Git: full version control pane with Changes (status, inline diffs, commit, push, PR, new
// branch, feature deploy), Branches (switch/fetch/refresh) and History (recent commits).
import hosted from '../config/hosted.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { FeatureContext } from '../../features/featureContext.js';
import { Create as CreateBranches } from '../../git/gitPane.js';
import { CreateGitChangesPane } from '../../git/gitChangesPane.js';
import { CreateGitHistoryPane } from '../../git/gitHistoryPane.js';
import { El } from '../kit/el.js';
import { MakeTab } from '../panels/panelsTabs.js';
import { HostElement } from './hostElement.js';
import { RevealPane } from './revealPane.js';

const { tags, classes, git } = hosted;
const state = {
    activeTab: git.defaultTab,
    changesCount: git.zero,
    toolsHost: null,
    bodyHost: null,
    changesEl: null,
    branchesEl: null,
    historyEl: null,
};

function tabLabel(tabId)
{
    if (tabId === git.defaultTab && state.changesCount > git.zero)
    {
        return StudioText(`${git.textRoot}.${git.changesCountKey}`, { count: state.changesCount });
    }
    return StudioText(`${git.textRoot}.${tabId}`);
}

function selectTab(tabId)
{
    if (state.activeTab === tabId)
    {
        return;
    }
    state.activeTab = tabId;
    renderTools();
    renderBody();
}

function renderTools()
{
    if (!state.toolsHost?.isConnected)
    {
        return;
    }
    const tabs = El(tags.div, classes.termTabs);
    for (const tabId of git.tabs)
    {
        tabs.append(MakeTab(git.tabComponent, {
            label: tabLabel(tabId),
            title: StudioText(`${git.textRoot}.${tabId}${git.tipSuffix}`),
            active: state.activeTab === tabId,
            onSelect: () => selectTab(tabId),
            extra: (tab) => tab.addEventListener(DomEvent.Click, (event) => event.stopPropagation()),
        }));
    }
    state.toolsHost.replaceChildren(tabs);
}

function ensureTabContent(tabId)
{
    if (tabId === git.tabs[0])
    {
        state.changesEl ??= CreateGitChangesPane((count) =>
        {
            state.changesCount = count;
            renderTools();
        });
        return state.changesEl;
    }
    if (tabId === git.tabs[1])
    {
        state.branchesEl ??= CreateBranches(FeatureContext({ id: git.feature }));
        return state.branchesEl;
    }
    state.historyEl ??= CreateGitHistoryPane();
    return state.historyEl;
}

function renderBody()
{
    if (!state.bodyHost?.isConnected)
    {
        return;
    }
    const content = ensureTabContent(state.activeTab);
    HostElement(git.pane, content, state.bodyHost, { created: true });
    content.RefreshGitChanges?.();
    content.RefreshGitHistory?.();
}

/** Opens the Git pane directly on the Changes tab (used by Explorer's Show in Git changes). */
export function OpenGitChangesTab()
{
    state.activeTab = git.defaultTab;
    RevealPane(git.pane);
    renderTools();
    renderBody();
}

/** Fills N's head with the Changes, Branches and History tabs. */
export function DrawGitTools(custom)
{
    state.toolsHost = custom;
    renderTools();
}

/** Fills N's body with the active Git tab view. */
export function DrawGitBody(body)
{
    state.bodyHost = body;
    renderBody();
}
