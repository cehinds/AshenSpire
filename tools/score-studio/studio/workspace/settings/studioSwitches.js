// The switches Studio runs under: the game's switch files and the implementations block of
// appsettings. Until LoadStudioSwitches runs, every switch holds its legacy value.
import debug from '../config/debug.json' with { type: 'json' };
import editorConfig from '../../../contentEditor/contentEditor.json' with { type: 'json' };
import { GameRootOf } from '../../../contentEditor/contentConfig.js';
import { CurrentEnvironment } from '../debug/environment.js';
import { AppSetting } from './appSettings.js';
import {
    LegacySwitches,
    LoadSwitches,
    ResolveSwitches,
    SwitchKeys,
} from '../../../../../engine/core/switches/switches.js';

const { switches: switchConfig } = debug;
const { scopes } = switchConfig;
let active = legacyActive();

function legacyActive()
{
    return {
        [scopes.game]: LegacySwitches(scopes.game),
        [scopes.studio]: LegacySwitches(scopes.studio),
    };
}

function gameId()
{
    return GameRootOf(editorConfig).split(switchConfig.pathSeparator).at(-1);
}

function repoUrl(path)
{
    return new URL(`${switchConfig.repoRootUrl}${path}`, import.meta.url);
}

// A file that is not there adds nothing; a file that is there but broken stops the load.
async function fetchRepoJson(path)
{
    let response = null;
    try
    {
        response = await fetch(repoUrl(path));
    }
    catch
    {
        return undefined;
    }
    return response.ok
        ? response.json()
        : undefined;
}

/** Loads the game's switches for this environment and Studio's implementations block. */
export async function LoadStudioSwitches(environmentId = CurrentEnvironment(), read = fetchRepoJson)
{
    const gameSwitches = await LoadSwitches(
        gameId(),
        environmentId,
        read,
    );
    const studioSwitches = ResolveSwitches(
        [AppSetting(switchConfig.implementationsSetting, {})],
        scopes.studio,
    );
    active = {
        [scopes.game]: gameSwitches,
        [scopes.studio]: studioSwitches,
    };
    return active;
}

/** Replaces the active switches (tests); with no argument, back to the legacy values. */
export function SetStudioSwitches(next = legacyActive())
{
    active = next;
}

/** The value one switch has now, game or Studio. */
export function SwitchValue(key)
{
    return active[scopes.game][key] ?? active[scopes.studio][key];
}

/** Every switch, game ones first: its scope, key, value, legacy value, story and note. */
export function ActiveSwitchRows()
{
    return Object.values(scopes).flatMap((scope) => SwitchKeys(scope).map((entry) => ({
        ...entry,
        scope,
        value: active[scope][entry.key],
    })));
}
