// The line under the Weights tab cards naming costs turned off in Game rules › Costs, with a
// button that opens that section directly.
import config from './turnedOffWeights.json' with { type: 'json' };
import { ShowContentSection } from '../contentEditor/contentEditor.js';
import { StudioText } from '../studioText.js';
import { DomEvent } from './kit/dom.js';
import {
    DomSelectors,
    FillConfigTemplate,
} from './kit/studioConfig.js';

function openCostRules()
{
    const tabSelector = FillConfigTemplate(DomSelectors.workspaceTab, { tab: config.contentTab });
    document.querySelector(tabSelector)?.click();
    const panel = document.getElementById(config.contentPanelId);
    if (panel)
    {
        ShowContentSection(panel, config.costRulesSectionId);
    }
}

/** Appends the turned-off costs line when any weight group has rows switched off in Game rules. */
export function RenderTurnedOffWeights(container, groups)
{
    const names = (groups || []).flatMap((group) => group.turnedOff || []);
    if (!names.length)
    {
        return;
    }
    const line = document.createElement(config.tags.notice);
    line.className = config.classes.notice;
    const joined = names.join(StudioText(config.text.nameSeparator));
    line.append(StudioText(config.text.line, { names: joined }), config.separator);
    const link = document.createElement(config.tags.link);
    link.type = config.buttonType;
    link.className = config.classes.link;
    link.textContent = StudioText(config.text.link);
    link.addEventListener(DomEvent.Click, openCostRules);
    line.append(link);
    container.append(line);
}
