// View > Code > Follow selection: whether the Code view follows what Studio selects (Off, JSON
// only, or JSON and related code), kept in this browser. Part of the Code navigation setting.
import navigation from '../config/codeNavigation.json' with { type: 'json' };
import workspaceConfig from '../config/workspace.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { ReadStoredJson, WriteStoredJson } from '../../studioEnv.js';
import { RegisterMenuSection } from '../menus/menubar.js';

const { follow } = navigation;
const STORAGE_KEY = `${workspaceConfig.storageKey}${follow.storageSuffix}`;
const MODE_FIELD = 'mode';
const TIP_SUFFIX = 'Tip';
const listeners = new Set();
let current = null;

function words(name)
{
    return StudioText(`${follow.textRoot}.${name}`);
}

/** The follow modes: { off, json, related }, by the names the settings file gives them. */
export const FollowModes = Object.freeze(Object.fromEntries(
    follow.modes.map((mode) => [mode, mode]),
));

/** The follow mode now: one of FollowModes (the stored one when it is a known mode). */
export function FollowMode()
{
    if (current === null)
    {
        const stored = ReadStoredJson(STORAGE_KEY, {})[MODE_FIELD];
        current = follow.modes.includes(stored)
            ? stored
            : follow.default;
    }
    return current;
}

/** Calls the listener after the follow mode changes; returns its stopper. */
export function OnFollowModeChange(listener)
{
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Sets and keeps the follow mode; an unknown mode is ignored. */
export function SetFollowMode(mode)
{
    if (!follow.modes.includes(mode) || mode === FollowMode())
    {
        return;
    }
    current = mode;
    WriteStoredJson(STORAGE_KEY, { [MODE_FIELD]: mode });
    [...listeners].forEach((listener) => listener(mode));
}

/** The menu rows of the setting: a heading and one choice per mode, the chosen one marked. */
export function FollowMenuRows()
{
    const rows = follow.modes.map((mode) => (
        {
            icon: mode === FollowMode()
                ? follow.glyphs.chosen
                : follow.glyphs.other,
            label: words(mode),
            tip: words(`${mode}${TIP_SUFFIX}`),
            run: () => SetFollowMode(mode),
        }
    ));
    return [
        { head: words('head') },
        ...rows,
    ];
}

/** Puts the setting in the View menu's code section. */
export function InstallFollowMenu()
{
    RegisterMenuSection(follow.menuSection, FollowMenuRows);
}

/** Test seam: forget the mode held in memory so the next read comes from storage. */
export function ResetFollowMode()
{
    current = null;
}
