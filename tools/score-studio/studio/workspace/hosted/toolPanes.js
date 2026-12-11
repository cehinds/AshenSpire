// The Studio tools that open as panes (Effects, Sandbox, Weights, Design, Game rules): each moves
// its existing tab panel into the pane body and starts it. All are closed until Window opens one.
import hosted from '../config/hosted.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { RenderArtTab } from '../../artTab.js';
import { RenderAttributesStudio } from '../../attributesStudio.js';
import { OpenGameRules } from '../../gameRulesHost.js';
import { DrawCardPreview } from '../cardPreview/cardPreviewPane.js';
import { RenderProgressionStudio } from '../../progressionStudio.js';
import { RenderRewardsStudio } from '../../rewardsStudio.js';
import { RenderUiLayoutStudio } from '../../uiLayoutStudio.js';
import { RenderWeights } from '../../weightsPanel.js';
import { El } from '../kit/el.js';
import {
    ActivateStudioTab,
    HostedElementOf,
    HostElement,
    HostKeyOf,
} from './hostElement.js';
import { DomTag } from '../../kit/dom.js';

const { classes, toolPanes, play, start: StartName } = hosted;
const MISSING_TEXT = 'workspaceHosted.tools.missing';
const TOOL_BY_PANE = new Map(toolPanes.list.map((tool) => [tool.id, tool]));
const StartActions = Object.freeze({
    [StartName.renderWeights]: () => RenderWeights(),
    [StartName.renderArt]: () => RenderArtTab(),
    [StartName.openRules]: () => OpenGameRules(),
    [StartName.drawCardPreview]: () => DrawCardPreview(),
    [StartName.openAttributes]: () => RenderAttributesStudio(),
    [StartName.openRewards]: () => RenderRewardsStudio(),
    [StartName.openProgression]: () => RenderProgressionStudio(),
    [StartName.openUiLayout]: () => RenderUiLayoutStudio(),
});

/** The pane ids of every tool pane, in order. */
export function ToolPaneIds()
{
    return toolPanes.list.map((tool) => tool.id);
}

/** True for a pane that hosts a Studio tool. */
export function IsToolPane(id)
{
    return TOOL_BY_PANE.has(id);
}

function startTool(tool)
{
    if (tool.tab)
    {
        ActivateStudioTab(tool.tab);
    }
    StartActions[tool.start]?.();
}

/** The pane id of the tool whose hidden Studio tab button this is, or null. */
export function ToolPaneOfTabButton(button)
{
    const tab = button?.dataset?.tab;
    if (tab && tab === play.sandboxTab)
    {
        return play.pane;
    }
    const tool = toolPanes.list.find((candidate) => candidate.tab && candidate.tab === tab);
    return tool?.id ?? null;
}

/** True when another host (an Inspector view) already shows this tool's element. */
export function IsToolShownElsewhere(id)
{
    const tool = TOOL_BY_PANE.get(id);
    const element = tool && document.querySelector(tool.selector);
    const owner = element && HostKeyOf(element);
    return Boolean(owner) && owner !== id;
}

/** Fills a tool pane's body with its Studio element and starts it. */
export function DrawToolPane(body, id)
{
    const tool = TOOL_BY_PANE.get(id);
    if (!tool)
    {
        return;
    }
    const element = HostedElementOf(id) ?? document.querySelector(tool.selector);
    if (!element)
    {
        body.append(El(DomTag.Div, classes.empty, StudioText(MISSING_TEXT)));
        return;
    }
    HostElement(id, element, body, {
        styled: true,
        start: () => startTool(tool),
    });
}
