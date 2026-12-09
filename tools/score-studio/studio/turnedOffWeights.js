// Shows costs turned off in Game rules › Costs with a button opening that section.
import config from './turnedOffWeights.json' with { type: 'json' };
import { ShowGameRulesSection } from './gameRulesHost.js';
import { StudioText } from '../studioText.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';
import { IsWorkspaceOn } from './workspace/kit/kitHost.js';
import { OpenPaneAtHome } from './workspace/panels/panelsOpenPane.js';
import {
    DomSelectors,
    FillConfigTemplate,
} from './kit/studioConfig.js';

function openCostRules()
{
    if (IsWorkspaceOn())
    {
        OpenPaneAtHome(config.rulesPaneId);
    }
    const tabSelector = FillConfigTemplate(DomSelectors.workspaceTab, { tab: config.contentTab });
    document.querySelector(tabSelector)?.click();
    ShowGameRulesSection(config.costRulesSectionId);
}

/** Appends the turned-off costs line when any weight group has rows switched off in Game rules. */
export function RenderTurnedOffWeights(container, groups)
{
    const names = (groups || []).flatMap((group) => group.turnedOff || []);
    if (!names.length)
    {
        return;
    }
    const line = document.createElement(DomTag.Paragraph);
    line.className = config.classes.notice;
    const joined = names.join(StudioText(config.text.nameSeparator));
    line.append(StudioText(config.text.line, { names: joined }), config.separator);
    const link = document.createElement(DomTag.Button);
    link.type = InputType.button;
    link.className = config.classes.link;
    link.textContent = StudioText(config.text.link);
    link.addEventListener(DomEvent.Click, openCostRules);
    line.append(link);
    container.append(line);
}
