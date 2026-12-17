// The Playtest toolbar's Tune in place toggle and Pin a hand card choice. Both are Studio's own
// debug options, off by default: they change nothing in the saved game, only what the running
// Playtest shows.
import config from './liveConfigSync.json' with { type: 'json' };
import { LiveConfigMessages, OnPlayDebugReady, SendPlayDebug } from './playDebugChannel.js';

const liveConfig = LiveConfigMessages;
const OFF = 'off';
const { controls } = config;

function sendOption(name, value)
{
    SendPlayDebug(liveConfig.toGame.option, { name, value });
}

function sendTune()
{
    const toggle = document.getElementById(controls.tuneToggleId);
    sendOption(liveConfig.options.handTune, Boolean(toggle?.checked));
}

function sendPin()
{
    const select = document.getElementById(controls.pinSelectId);
    const mode = select?.value ?? OFF;
    sendOption(liveConfig.options.handPin, { mode, index: config.pin.index });
}

function sendAll()
{
    sendTune();
    sendPin();
}

/** Wires the two controls; a game that connects is told their current state. */
export function InstallHandTuneControls()
{
    const toggle = document.getElementById(controls.tuneToggleId);
    const select = document.getElementById(controls.pinSelectId);
    toggle?.addEventListener(controls.changeEvent, sendTune);
    select?.addEventListener(controls.changeEvent, sendPin);
    OnPlayDebugReady(sendAll);
}
