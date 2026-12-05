// Checks that panels read from a file or from storage are safe to normalise and draw: tree and
// zone values are arrays of strings under own, ordinary keys. Pure; one validator for both.
import { NormalizeLayout } from './panelsNormalize.js';
import {
    ClonePlain,
    LayoutConfig,
} from './panelsShared.js';

const { library } = LayoutConfig;

function isPlainObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isStringList(value)
{
    return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function hasSafeKeys(map)
{
    return Object.keys(map).every((key) => !library.unsafeKeys.includes(key));
}

function isSafeMap(map)
{
    return isPlainObject(map)
        && hasSafeKeys(map)
        && Object.values(map).every(isStringList);
}

/** True when the value is a list of strings, such as a layout's folded keys. */
export function IsFoldList(value)
{
    return isStringList(value);
}

/** True when these panels have a safe tree and zones and normalise without an error. */
export function IsSafePanels(panels)
{
    if (!isPlainObject(panels) || !isSafeMap(panels.tree) || !isSafeMap(panels.zones))
    {
        return false;
    }
    try
    {
        NormalizeLayout(ClonePlain(panels));
        return true;
    }
    catch
    {
        return false;
    }
}
