// Opens a field menu's target view: Weights row, naming weights group, or Game rules section.
import { StudioUi } from './studioState.js';
import { NamingFilter } from './weightCategoryCards.js';
import { ShowGameRulesSection } from './gameRulesHost.js';
import { RevealRulesPane } from './workspace/menus/rulesPaneReveal.js';
import workspace from './workspace/config/workspace.json' with { type: 'json' };
import {
    DomSelectors,
    FillConfigTemplate,
} from './kit/studioConfig.js';
import { DomEvent, DomTag } from './kit/dom.js';

const WEIGHTS_VIEW = 'weights';
const WEIGHTS_TAB = 'weights';
const CONTENT_TAB = 'content';
const GROUP_FILTER_ID = 'weights-group-filter';
const ROW_SELECTOR_TEMPLATE = '.weight-row[data-weight-key="{key}"]';
const SCROLL_OPTIONS = Object.freeze({ block: 'center' });

function showTab(tab)
{
    document.querySelector(FillConfigTemplate(DomSelectors.workspaceTab, { tab }))?.click();
}

/** Switches the pane to its Weights view and brings that weight's row into sight. */
export function OpenWeightRow(weightKey)
{
    StudioUi.cardEditorDockUi?.setView(WEIGHTS_VIEW);
    const selector = FillConfigTemplate(ROW_SELECTOR_TEMPLATE, { key: weightKey });
    const row = document.querySelector(selector);
    row?.scrollIntoView?.(SCROLL_OPTIONS);
    row?.querySelector(DomTag.Input)?.focus();
}

/** Shows the Weights tab with only the naming group (word pools and name limit). */
export function OpenNamingWeights()
{
    showTab(WEIGHTS_TAB);
    const filter = document.getElementById(GROUP_FILTER_ID);
    filter.value = NamingFilter;
    filter.dispatchEvent(new Event(DomEvent.Change));
}

function showRulesView()
{
    if (document.getElementById(workspace.frameId))
    {
        RevealRulesPane();
        return;
    }
    showTab(CONTENT_TAB);
}

/** Shows the Game rules view (beside Properties in the workspace), at a section and entry. */
export async function OpenGameRules(sectionId, entryKey)
{
    showRulesView();
    if (!sectionId)
    {
        return;
    }
    await ShowGameRulesSection(sectionId, entryKey);
}
