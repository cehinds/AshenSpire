// What the Debug menu and appsettings do to the Output pane: the least important level kept (the
// environment's logLevel, or everything while Verbose Output is on) and a line per click that
// names the part clicked.
import debug from '../config/debug.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { OutputLog } from '../hosted/outputLog.js';
import { KitFrame } from '../kit/kitHost.js';
import { AppSetting } from '../settings/appSettings.js';
import { IsToggleOn } from './debugState.js';
import {
    LabelEntries,
    LabelReference,
} from './labelModel.js';

const { output } = debug;
const CLICK_TEXT_KEY = 'workspaceDebug.click.line';
const UNKNOWN_RANK = Number.MAX_SAFE_INTEGER;
let installed = false;

function levelOrder()
{
    return AppSetting('output.levels', []);
}

function minimumLevel()
{
    return IsToggleOn('verboseOutput')
        ? output.lowestLevel
        : AppSetting('output.logLevel', output.lowestLevel);
}

function rankOf(level)
{
    const rank = levelOrder().indexOf(level);
    return rank < 0
        ? UNKNOWN_RANK
        : rank;
}

/** True when a line of this level is kept now. Levels the settings do not list always are. */
export function LevelIsKept(level)
{
    return rankOf(level) >= rankOf(minimumLevel());
}

function filterOutput()
{
    const add = OutputLog.Add.bind(OutputLog);
    OutputLog.Add = (entry) =>
    {
        return LevelIsKept(entry.level)
            ? add(entry)
            : null;
    };
}

function smallest(entries)
{
    const area = (entry) =>
    {
        const box = entry.hit.getBoundingClientRect();
        return box.width * box.height;
    };
    return entries.reduce((best, entry) => (area(entry) < area(best)
        ? entry
        : best));
}

function labelledAt(target)
{
    const hits = LabelEntries()
        .filter((entry) => entry.selector)
        .map((entry) => ({
            entry,
            hit: target.closest(entry.selector),
        }))
        .filter((found) => found.hit);
    return hits.length > 0
        ? smallest(hits).entry
        : null;
}

function logClick(event)
{
    if (!IsToggleOn('verboseOutput') || !event.target.closest)
    {
        return;
    }
    const entry = labelledAt(event.target);
    if (entry)
    {
        console[output.clickLevel](StudioText(CLICK_TEXT_KEY, {
            reference: LabelReference(entry),
        }));
    }
}

/** Starts the log level filter and the verbose click log; safe to call twice. */
export function InstallDebugOutput()
{
    if (installed)
    {
        return;
    }
    installed = true;
    filterOutput();
    KitFrame()?.addEventListener(DomEvent.Click, logClick, true);
}
