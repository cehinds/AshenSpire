// The person's layout choices (where Game rules opens, whether Solution Explorer starts folded):
// each setting's default is in config/layoutDefaults.json, the choice is kept in this browser.
import config from '../config/layoutDefaults.json' with { type: 'json' };
import { ReadStored, WriteStored } from '../panels/panelsStorage.js';

const { settings, hosts } = config;
const BOOLEAN_TYPE = 'boolean';

function isValid(name, value)
{
    const spec = settings[name];
    return spec.options
        ? spec.options.includes(value)
        : typeof value === BOOLEAN_TYPE;
}

function storedChoices()
{
    const stored = ReadStored(config.storageKey);
    return stored !== null && typeof stored === 'object'
        ? stored
        : {};
}

/** The setting's value: the person's choice when it is valid, else the configured default. */
export function LayoutDefault(name)
{
    const stored = storedChoices()[name];
    return isValid(name, stored)
        ? stored
        : settings[name].default;
}

/** Keeps the person's choice; a value the setting does not allow is ignored (false). */
export function SetLayoutDefault(name, value)
{
    if (!isValid(name, value))
    {
        return false;
    }
    WriteStored(config.storageKey, {
        ...storedChoices(),
        [name]: value,
    });
    return true;
}

/** The options of a choice setting, or an empty list for a yes/no one. */
export function LayoutDefaultOptions(name)
{
    return [...(settings[name].options ?? [])];
}

/** True when Game rules opens in the Inspector rather than as its own tab. */
export function GameRulesInInspector()
{
    return LayoutDefault(config.hostSetting) === hosts.inspector;
}

/** True when a fresh or reset layout starts with Solution Explorer folded. */
export function SolutionExplorerCollapsed()
{
    return LayoutDefault(config.explorerSetting);
}
