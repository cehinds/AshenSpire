// The error count on Output's edge tab, so a problem shows without opening the pane.
import hosted from '../config/hosted.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { OnPanelsHook, PanelsHooks } from '../panels/panelsHooks.js';
import { OutputLog } from './outputLog.js';

const { output } = hosted;
const TEXT_ROOT = 'workspaceHosted.output';
const NO_ERRORS = 0;
const badges = new Set();

function errorCount()
{
    const counts = OutputLog.Counts();
    return output.badgeLevels.reduce((total, level) => total + counts[level], NO_ERRORS);
}

function countText(count)
{
    return count > output.badgeMax
        ? StudioText(`${TEXT_ROOT}.badgeOverflow`, { max: output.badgeMax })
        : String(count);
}

function paint(badge)
{
    const count = errorCount();
    badge.hidden = count === NO_ERRORS;
    badge.textContent = countText(count);
    badge.title = StudioText(`${TEXT_ROOT}.badgeTip`, { count });
}

function addBadge(tab, id)
{
    if (id !== output.pane)
    {
        return;
    }
    const badge = El(DomTag.Span, output.classes.badge);
    Object.entries(output.badgeStyle).forEach(([name, value]) =>
    {
        badge.style.setProperty(name, value);
    });
    tab.append(badge);
    badges.add(badge);
    paint(badge);
}

function repaint()
{
    badges.forEach((badge) =>
    {
        if (badge.isConnected)
        {
            paint(badge);
            return;
        }
        badges.delete(badge);
    });
}

/** Puts the error count on Output's edge tab and keeps it current. */
export function InstallOutputBadge()
{
    OnPanelsHook(PanelsHooks.edgeTabDrawn, addBadge);
    OutputLog.Subscribe(repaint);
}
