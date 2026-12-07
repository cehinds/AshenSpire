// The sandbox toolbar over the Playtest game: Draw N, Refill, Heal player, Skip turn, Win and Lose.
// It folds to its head, and it is live only while a game is connected.
import config from './playActions.json' with { type: 'json' };
import scenarioConfig from './playSandboxScenario.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { ReadStoredJson, WriteStoredJson } from '../studioEnv.js';
import { DomEvent } from '../kit/dom.js';
import { StartPlayFight } from '../playView.js';
import { El } from '../workspace/kit/el.js';
import { PlayDebugState, SubscribePlayDebug } from './playDebugChannel.js';
import { RunSandboxControl } from './playActionsFlow.js';
import { RestartFromHere } from './playRewind.js';
import { CreateSandboxScenarioRow } from './playSandboxScenario.js';
import { SaveFightAsSetup } from './playSaveSetup.js';
import { ScopedKey } from './playWatchScope.js';

const { sandbox } = config;
const { classes, tags, glyphs } = sandbox;
const TEXT_ROOT = 'workspaceHosted.act.sandbox';
const STORAGE_KEY = ScopedKey(sandbox.storageKey);
const NUMBER_TYPE = 'number';
const ARIA_EXPANDED = 'aria-expanded';
const ARIA_LABEL = 'aria-label';

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function isOpen()
{
    const fallback = config.bars.sandboxOpenByDefault
        ? sandbox.storedOpen
        : sandbox.storedClosed;
    return ReadStoredJson(STORAGE_KEY, fallback) === sandbox.storedOpen;
}

function inputFor(control)
{
    const input = El(tags.input, classes.input);
    input.type = NUMBER_TYPE;
    input.min = String(control.input.min);
    input.max = String(control.input.max);
    input.value = String(control.input.value);
    input.setAttribute(ARIA_LABEL, words(`${control.action}.input`));
    return input;
}

function argsOf(control, input)
{
    if (!control.input)
    {
        return {};
    }
    const { arg, min } = control.input;
    const typed = Math.floor(Number(input.value)) || min;
    return { [arg]: Math.max(min, typed) };
}

const LocalControls = Object.freeze({
    restartHere: RestartFromHere,
    saveSetup: SaveFightAsSetup,
});

function controlButton(control, input)
{
    if (control.local)
    {
        return localButton(control);
    }
    const danger = control.confirm
        ? classes.danger
        : classes.button;
    const button = El(tags.button, danger, words(`${control.action}.label`));
    button.title = words(`${control.action}.tip`);
    button.addEventListener(DomEvent.Click, () =>
    {
        RunSandboxControl(control, argsOf(control, input));
    });
    return button;
}

function localButton(control)
{
    const button = El(tags.button, classes.button, words(`${control.local}.label`));
    button.title = words(`${control.local}.tip`);
    button.addEventListener(DomEvent.Click, () => LocalControls[control.local]());
    return button;
}

function controlNodes(control)
{
    const input = control.input
        ? inputFor(control)
        : null;
    return [controlButton(control, input), ...(input
        ? [input]
        : [])];
}

function paintReady(actionsRow)
{
    const ready = PlayDebugState().ready;
    actionsRow.querySelectorAll(`button, .${classes.input}`).forEach((node) =>
    {
        node.disabled = !ready;
    });
}

/** The toolbar for one Playtest pane: merged Sandbox customizations and live fight controls. */
export function CreateSandboxBar()
{
    const bar = El(tags.box, classes.bar);
    const head = El(tags.button, classes.head);
    const body = El(tags.box, classes.body);
    const scenarioRow = CreateSandboxScenarioRow({ onApply: () => StartPlayFight() });
    const actionsRow = El(tags.box, classes.actionsRow);
    actionsRow.append(...sandbox.controls.flatMap(controlNodes));
    body.append(scenarioRow, actionsRow);
    const paint = () =>
    {
        const open = isOpen();
        const glyph = open
            ? glyphs.open
            : glyphs.closed;
        head.textContent = `${glyph} ${words('title')}`;
        head.setAttribute(ARIA_EXPANDED, String(open));
        body.hidden = !open;
        paintReady(actionsRow);
    };
    head.title = words('tip');
    head.addEventListener(DomEvent.Click, () =>
    {
        WriteStoredJson(STORAGE_KEY, isOpen()
            ? sandbox.storedClosed
            : sandbox.storedOpen);
        paint();
    });
    const onOpenRequested = () =>
    {
        if (!bar.isConnected)
        {
            document.removeEventListener(scenarioConfig.openEventName, onOpenRequested);
            return;
        }
        WriteStoredJson(STORAGE_KEY, sandbox.storedOpen);
        paint();
    };
    document.addEventListener(scenarioConfig.openEventName, onOpenRequested);
    bar.append(head, body);
    const forget = SubscribePlayDebug(() =>
    {
        if (!bar.isConnected)
        {
            forget();
            return;
        }
        paintReady(actionsRow);
    });
    paint();
    return bar;
}
