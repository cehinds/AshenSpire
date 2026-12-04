// The one place environment behaviour comes from: appsettings.json, with the environment's own
// file merged over it. Everything else asks AppSetting(path).
import debug from '../config/debug.json' with { type: 'json' };
import { CurrentEnvironment } from '../debug/environment.js';

const { settingsFiles } = debug;
const PATH_SEPARATOR = '.';
const ENVIRONMENT_TOKEN = '{environment}';
let settings = {};

function isObject(value)
{
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** The override laid over the base: objects merge key by key, anything else (arrays too) replaces. */
export function MergeSettings(base, override)
{
    if (!isObject(base) || !isObject(override))
    {
        return override ?? base;
    }
    const merged = { ...base };
    Object.entries(override).forEach(([key, value]) =>
    {
        merged[key] = MergeSettings(base[key], value);
    });
    return merged;
}

/** The value at a dotted path of a settings object, or the fallback. */
export function ReadSettingPath(source, path, fallback)
{
    const found = path.split(PATH_SEPARATOR).reduce(
        (node, key) => (isObject(node)
            ? node[key]
            : undefined),
        source,
    );
    return found ?? fallback;
}

/** The names of the settings files of one environment, base first. */
export function SettingsFileNames(environmentId)
{
    return [
        settingsFiles.base,
        settingsFiles.environment.replace(ENVIRONMENT_TOKEN, environmentId),
    ];
}

function fileUrl(name)
{
    return new URL(`${settingsFiles.relativeUrl}${name}`, import.meta.url);
}

async function fetchJson(name)
{
    const response = await fetch(fileUrl(name));
    if (!response.ok)
    {
        throw new Error(`${name}: ${response.status}`);
    }
    return response.json();
}

async function fetchOptional(name, read)
{
    try
    {
        return await read(name);
    }
    catch
    {
        return {};
    }
}

/** Loads the base file and the environment's file; a missing file adds nothing. */
export async function LoadAppSettings(environmentId = CurrentEnvironment(), read = fetchJson)
{
    const [baseName, environmentName] = SettingsFileNames(environmentId);
    const base = await fetchOptional(baseName, read);
    const override = await fetchOptional(environmentName, read);
    settings = MergeSettings(base, override);
    return settings;
}

/** Replaces the loaded settings (tests and the loader). */
export function SetAppSettings(next)
{
    settings = next;
}

/** One setting by dotted path, such as banner.enabled. */
export function AppSetting(path, fallback)
{
    return ReadSettingPath(settings, path, fallback);
}
