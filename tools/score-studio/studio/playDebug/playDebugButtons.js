// Makes a Pause or Step button drive the debugger and follow its state: off until the game has
// connected, Pause lit while paused, Step live only while paused.
import config from './playDebug.json' with { type: 'json' };
import inspectConfig from './playDebugInspect.json' with { type: 'json' };
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { DomEvent } from '../kit/dom.js';
import {
    PlayDebugState,
    StepPlayDebug,
    SubscribePlayDebug,
    TogglePausePlayDebug,
} from './playDebugChannel.js';
import {
    IsPlayInspecting,
    SetPlayInspect,
    SubscribePlayInspect,
} from './playDebugInspectInstall.js';
import {
    StepBack,
    StepBackWhyNot,
    StepsBackLeft,
    SubscribeRewind,
} from './playRewind.js';
import { SubscribeLiveChanges } from './liveEditState.js';
import { SubscribeRecording } from './replayRecorder.js';
import {
    IsSelectionLinked,
    SetSelectionLinked,
    SubscribeSelectionLink,
} from './playSelection.js';

const TIPS_ROOT = 'workspaceHosted.debug.tips';
const INSPECT_ROOT = 'workspaceHosted.inspect.button';
const REWIND_ROOT = 'workspaceHosted.rewind';
const SELECTION_ROOT = 'workspaceHosted.inspect.selection';
const INSPECT_TIP_ON = 'onTip';
const INSPECT_TIP_OFF = 'tip';
const { modes } = protocol;

function tip(name)
{
    return StudioText(`${TIPS_ROOT}.${name}`);
}

function tipFor(state, pausedTip, runningTip)
{
    if (!state.ready)
    {
        return tip('notReady');
    }
    return state.mode === modes.paused
        ? tip(pausedTip)
        : tip(runningTip);
}

function paintPause(button, state)
{
    button.disabled = !state.ready;
    button.title = tipFor(state, 'resume', 'pause');
    button.classList.toggle(config.classes.pausedOn, state.mode === modes.paused);
}

function paintStep(button, state)
{
    button.disabled = !(state.ready && state.mode === modes.paused);
    button.title = tipFor(state, 'step', 'step');
}

function bind(button, press, paint)
{
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        press();
    });
    const repaint = (state) =>
    {
        if (button.isConnected)
        {
            paint(button, state);
        }
    };
    SubscribePlayDebug(repaint);
    paint(button, PlayDebugState());
}

/** Wires `button` as Pause (it resumes while paused). */
export function BindPauseButton(button)
{
    bind(button, TogglePausePlayDebug, paintPause);
}

/** Wires `button` as Step. */
export function BindStepButton(button)
{
    bind(button, StepPlayDebug, paintStep);
}

function inspectTip(state, on)
{
    if (!state.ready)
    {
        return tip('notReady');
    }
    const key = on
        ? INSPECT_TIP_ON
        : INSPECT_TIP_OFF;
    return StudioText(`${INSPECT_ROOT}.${key}`);
}

function paintInspect(button, state)
{
    const on = IsPlayInspecting();
    button.disabled = !state.ready;
    button.title = inspectTip(state, on);
    button.classList.toggle(config.classes.pausedOn, on);
    button.setAttribute(inspectConfig.button.pressedAttribute, String(on));
}

/** Wires `button` as Inspect: pressed while the game inspects, live once the game connects. */
export function BindInspectButton(button)
{
    bind(button, () => SetPlayInspect(!IsPlayInspecting()), paintInspect);
    SubscribePlayInspect(() => paintInspect(button, PlayDebugState()));
}

function linkTip(on)
{
    const key = on
        ? INSPECT_TIP_ON
        : INSPECT_TIP_OFF;
    return StudioText(`${SELECTION_ROOT}.${key}`);
}

function paintLink(button)
{
    const on = IsSelectionLinked();
    button.disabled = false;
    button.title = linkTip(on);
    button.classList.toggle(config.classes.pausedOn, on);
    button.setAttribute(inspectConfig.selection.pressedAttribute, String(on));
}

/** Wires `button` as Link selection: pressed while the game and Studio share a selection. */
export function BindLinkButton(button)
{
    bind(button, () => SetSelectionLinked(!IsSelectionLinked()), paintLink);
    SubscribeSelectionLink(() => paintLink(button));
}

function paintStepBack(button)
{
    const why = StepBackWhyNot();
    button.disabled = why !== null;
    button.title = why === null
        ? StudioText(`${REWIND_ROOT}.button.tip`, { left: StepsBackLeft() })
        : StudioText(`${REWIND_ROOT}.button.off.${why}`);
}

/** Wires `button` as Step back: live when a command can be undone, with the reason when not. */
export function BindStepBackButton(button)
{
    bind(button, StepBack, paintStepBack);
    SubscribeRecording(() => paintStepBack(button));
    SubscribeRewind(() => paintStepBack(button));
    SubscribeLiveChanges(() => paintStepBack(button));
}
