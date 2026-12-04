// The Debug toggles' state: what this browser chose, else the environment's default. Kept with
// the workspace's other preferences.
import debug from '../config/debug.json' with { type: 'json' };
import workspaceConfig from '../config/workspace.json' with { type: 'json' };
import {
    ReadStoredJson,
    WriteStoredJson,
} from '../../studioEnv.js';
import { AppSetting } from '../settings/appSettings.js';

const STORAGE_KEY = `${workspaceConfig.storageKey}${debug.menu.storageSuffix}`;
const listeners = [];
let chosen = null;

function choices()
{
    chosen ??= ReadStoredJson(STORAGE_KEY, {});
    return chosen;
}

/** True when the toggle is on: this browser's choice, else the environment's default. */
export function IsToggleOn(id)
{
    const own = choices()[id];
    return typeof own === 'boolean'
        ? own
        : AppSetting(`debugMenu.toggles.${id}.defaultOn`, false);
}

/** Runs the callback with (id, on) each time a toggle changes. */
export function OnToggleChange(listener)
{
    listeners.push(listener);
}

/** Sets a toggle, keeps the choice and tells the listeners. */
export function SetToggle(id, on)
{
    choices()[id] = on;
    WriteStoredJson(STORAGE_KEY, choices());
    listeners.forEach((listener) => listener(id, on));
}

/** Flips a toggle. */
export function FlipToggle(id)
{
    SetToggle(id, !IsToggleOn(id));
}
