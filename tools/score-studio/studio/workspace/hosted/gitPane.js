// N, Git: the Branches view only, Studio's own branch list (switch asks in Studio's dialog, Fetch,
// Refresh) in the mockup's tab strip and body. Changes, History and Pull requests need git
// commands Studio does not run, so their tabs are left out.
import hosted from '../config/hosted.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { FeatureContext } from '../../features/featureContext.js';
import { Create as CreateBranches } from '../../git/gitPane.js';
import { El } from '../kit/el.js';
import { MakeTab } from '../panels/panelsTabs.js';
import { HostElement } from './hostElement.js';

const { tags, classes, git } = hosted;
const TAB_COMPONENT = 'tab.view';
const TAB_TEXT = 'workspaceHosted.git.branches';
const TAB_TIP_TEXT = 'workspaceHosted.git.branchesTip';

/** Fills N's head with the one tab it keeps. */
export function DrawGitTools(custom)
{
    const tabs = El(tags.div, classes.termTabs);
    tabs.append(MakeTab(TAB_COMPONENT, {
        label: StudioText(TAB_TEXT),
        title: StudioText(TAB_TIP_TEXT),
        active: true,
        extra: (tab) => tab.addEventListener(DomEvent.Click, (event) => event.stopPropagation()),
    }));
    custom.append(tabs);
}

/** Fills N's body with Studio's branch list. */
export function DrawGitBody(body)
{
    const branches = CreateBranches(FeatureContext({ id: git.feature }));
    HostElement(git.pane, branches, body, { created: true });
}
