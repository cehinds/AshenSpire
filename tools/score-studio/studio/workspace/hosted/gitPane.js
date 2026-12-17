// N, Git: full version control pane with Changes (status, inline diffs, commit, push, PR, new
// branch, feature deploy), Branches (switch/fetch/refresh) and History (recent commits).
import hosted from '../config/hosted.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { FeatureContext } from '../../features/featureContext.js';
import { Create as CreateBranches } from '../../git/gitPane.js';
import { CreateGitChangesPane } from '../../git/gitChangesPane.js';
import { CreateGitHistoryPane } from '../../git/gitHistoryPane.js';
import { El } from '../kit/el.js';
import { MakeTab } from '../panels/panelsTabs.js';
import { HostElement } from './hostElement.js';
import { RevealPane } from './revealPane.js';

const { classes, git } = hosted;
const state = {
    activeTab: git.defaultTab,
    changesCount: git.zero,
    toolsHost: null,
    bodyHost: null,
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
    renderTools(false);
    renderBody(false);
}

function stopClick(tab)
{
    tab.addEventListener(DomEvent.Click, (event) => event.stopPropagation());
}

function renderTools(requireConnected = true)
{
    if (!state.toolsHost || (requireConnected && !state.toolsHost.isConnected))
    {
        return;
    }
    const tabs = El(DomTag.Div, classes.termTabs);
    for (const tabId of git.tabs)
    {
        tabs.append(MakeTab(git.tabComponent, {
            label: tabLabel(tabId),
            title: StudioText(`${git.textRoot}.${tabId}${git.tipSuffix}`),
            active: state.activeTab === tabId,
            onSelect: () => selectTab(tabId),
            extra: stopClick,
        }));
    }
    state.toolsHost.replaceChildren(tabs);
}

function buildTabContent(tabId)
{
    if (tabId === git.tabs[0])
    {
        return CreateGitChangesPane((count) =>
        {
            state.changesCount = count;
            renderTools(true);
        });
    }
    if (tabId === git.tabs[1])
    {
        return CreateBranches(FeatureContext({ id: git.feature }));
    }
    return CreateGitHistoryPane();
}

function renderBody(requireConnected = true)
{
    if (!state.bodyHost || (requireConnected && !state.bodyHost.isConnected))
    {
        return;
    }
    const content = buildTabContent(state.activeTab);
    HostElement(git.pane, content, state.bodyHost, { created: true });
}

/** Opens the Git pane directly on the Changes tab (used by Explorer's Show in Git changes). */
export function OpenGitChangesTab()
{
    state.activeTab = git.defaultTab;
    RevealPane(git.pane);
    renderTools(true);
    renderBody(true);
}

/** Fills N's head with the Changes, Branches and History tabs. */
export function DrawGitTools(custom)
{
    state.toolsHost = custom;
    renderTools(false);
}

/** Fills N's body with the active Git tab view. */
export function DrawGitBody(body)
{
    state.bodyHost = body;
    renderBody(false);
}
