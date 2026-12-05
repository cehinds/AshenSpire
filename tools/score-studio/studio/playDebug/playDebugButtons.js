// Makes a Pause or Step button drive the debugger and follow its state: off until the game has
// connected, Pause lit while paused, Step live only while paused.
import config from './playDebug.json' with { type: 'json' };
import protocol from '../../../../src/dev/studioDebugProtocol.json' with { type: 'json' };
import { StudioText } from '../../studioText.js';
import { DomEvent } from '../kit/dom.js';
import {
    PlayDebugState,
    StepPlayDebug,
    SubscribePlayDebug,
    TogglePausePlayDebug,
} from './playDebugChannel.js';

const TIPS_ROOT = 'workspaceHosted.debug.tips';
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
