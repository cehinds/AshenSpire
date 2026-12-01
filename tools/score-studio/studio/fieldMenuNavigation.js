// Where a field menu's Open in ... rows go: the pane's Weights view at a row, the Weights tab at
// the naming group, and the Game rules view at a section.
import { StudioUi } from './studioState.js';
import { NamingFilter } from './weightCategoryCards.js';
import { ShowContentSection } from '../contentEditor/contentEditor.js';
import {
    DomSelectors,
    FillConfigTemplate,
} from './kit/studioConfig.js';
import { DomEvent } from './kit/dom.js';

const WEIGHTS_VIEW = 'weights';
const WEIGHTS_TAB = 'weights';
const CONTENT_TAB = 'content';
const GROUP_FILTER_ID = 'weights-group-filter';
const ROW_SELECTOR_TEMPLATE = '.weight-row[data-weight-key="{key}"]';
const INPUT_SELECTOR = 'input';
const SCROLL_OPTIONS = Object.freeze({ block: 'center' });
const CONTENT_SETTLE_MS = 400;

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
    row?.querySelector(INPUT_SELECTOR)?.focus();
}

/** Shows the Weights tab with only the naming group (word pools and name limit). */
export function OpenNamingWeights()
{
    showTab(WEIGHTS_TAB);
    const filter = document.getElementById(GROUP_FILTER_ID);
    filter.value = NamingFilter;
    filter.dispatchEvent(new Event(DomEvent.Change));
}

/** Shows the Game rules view, at a section when the editor has it. */
export async function OpenGameRules(sectionId)
{
    showTab(CONTENT_TAB);
    if (!sectionId)
    {
        return;
    }
    await new Promise(resolve => setTimeout(resolve, CONTENT_SETTLE_MS));
    await ShowContentSection(sectionId);
}
