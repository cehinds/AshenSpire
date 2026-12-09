// The live edit bar over the Playtest game: "N live changes · Keep · Revert all", with a line for
// changes that need a restart. It shows only while there are changes.
import config from './liveEditUi.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../kit/dom.js';
import { El } from '../workspace/kit/el.js';
import { KeepLiveChanges, RestartWithChanges, RevertLiveChanges } from './liveEditActions.js';
import { IsLiveBusy, LiveChanges, SubscribeLiveChanges } from './liveEditState.js';

const { classes } = config;
const TEXT_ROOT = 'workspaceHosted.live.bar';
const ONE = 1;
const NONE = 0;

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function button(label, tip, press, className = classes.button)
{
    const control = El(DomTag.Button, className, label);
    control.type = InputType.button;
    control.title = tip;
    control.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        press();
    });
    return control;
}

function countNode(total)
{
    const node = El(DomTag.Span, classes.count, countText(total));
    node.title = words('countTip');
    return node;
}

function countText(total)
{
    return total === ONE
        ? words('one')
        : words('many', { count: total });
}

function paint(bar)
{
    const { counts, reverting } = LiveChanges();
    bar.hidden = counts.total === NONE;
    if (bar.hidden)
    {
        bar.replaceChildren();
        return;
    }
    if (IsLiveBusy())
    {
        bar.replaceChildren(
            countNode(counts.total),
            El(DomTag.Span, classes.restart, words('saving')),
        );
        return;
    }
    const parts = [
        countNode(counts.total),
        button(words('keep'), words('keepTip'), KeepLiveChanges, classes.primary),
        button(words('revert'), words('revertTip'), RevertLiveChanges),
    ];
    if (reverting > NONE)
    {
        parts.push(
            El(DomTag.Span, classes.restart, words(config.revertingWord, { count: reverting })),
        );
    }
    if (counts.restart > NONE)
    {
        parts.push(
            El(DomTag.Span, classes.restart, words('restartCount', { count: counts.restart })),
            button(words('restart'), words('restartTip'), RestartWithChanges),
        );
    }
    bar.replaceChildren(...parts);
}

/** The bar for one Playtest pane; it follows the changes until the pane leaves the page. */
export function CreateLiveBar()
{
    const bar = El(DomTag.Div, classes.bar);
    bar.setAttribute(DomAttr.role, config.regionRole);
    bar.setAttribute(DomAttr.ariaLabel, words('region'));
    const forget = SubscribeLiveChanges(() =>
    {
        if (!bar.isConnected)
        {
            forget();
            return;
        }
        paint(bar);
    });
    paint(bar);
    return bar;
}
