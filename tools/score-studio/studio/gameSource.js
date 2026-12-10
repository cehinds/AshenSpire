// The one seam between Score Studio and the game it edits: Studio asks for content by kind, and
// the game's own content map says where each kind lives. Nothing here names a game.
import { FillTemplate } from '../../../engine/foundation/textTemplate.js';
import { AppSetting } from './workspace/settings/appSettings.js';
import config from './gameSource.json' with { type: 'json' };

const {
    settingsKey,
    contentMapField,
    kindsField,
    exportSeparator,
    dataExtension,
    messages,
} = config;

const loadedContent = new Map();

function repoUrl(path)
{
    return new URL(path, document.baseURI).href;
}

async function fetchRepoJson(path)
{
    const response = await fetch(repoUrl(path));
    if (!response.ok)
    {
        throw new Error(FillTemplate(
            messages.fetchFailed,
            {
                path,
                status: response.status,
            },
        ));
    }

    return response.json();
}

function importRepoModule(path)
{
    return import(repoUrl(path));
}

function descriptorPathOf(settings)
{
    return settings
        ? settings[settingsKey]
        : AppSetting(settingsKey);
}

async function loadKind(spec, readers)
{
    if (spec.endsWith(dataExtension))
    {
        return readers.fetchJson(spec);
    }

    const [modulePath, exportName] = spec.split(exportSeparator);
    const loadedModule = await readers.importModule(modulePath);

    return loadedModule[exportName];
}

async function loadOneKind(kind, spec, readers)
{
    try
    {
        loadedContent.set(
            kind,
            await loadKind(spec, readers),
        );
    }
    catch (error)
    {
        console.warn(FillTemplate(
            messages.kindFailed,
            {
                kind,
                error: error.message,
            },
        ));
    }
}

async function readContentMap(readers, settings)
{
    try
    {
        const descriptor = await readers.fetchJson(descriptorPathOf(settings));
        const contentMap = await readers.fetchJson(descriptor[contentMapField]);

        return contentMap[kindsField] ?? {};
    }
    catch (error)
    {
        console.warn(FillTemplate(
            messages.descriptorFailed,
            { error: error.message },
        ));

        return {};
    }
}

/**
 * Loads every content kind the active game lists; a kind that fails is skipped.
 * @param {object} options Holds fetchJson, importModule and settings, each defaulting to the browser.
 * @returns {Promise<void>} Resolves once every kind has been tried.
 */
export async function LoadGameContent(options = {})
{
    const readers = {
        fetchJson: options.fetchJson ?? fetchRepoJson,
        importModule: options.importModule ?? importRepoModule,
    };
    const kinds = await readContentMap(readers, options.settings);

    await Promise.all(
        Object.entries(kinds).map(([kind, spec]) => loadOneKind(kind, spec, readers)),
    );
}

/**
 * Reads one kind of the game's content.
 * @param {string} kind The content kind.
 * @returns {*} The content, or undefined when it is not loaded.
 */
export function GameContent(kind)
{
    return loadedContent.get(kind);
}

/**
 * Sets one kind of content by hand (tests and hosts).
 * @param {string} kind The content kind.
 * @param {*} value The content.
 * @returns {void}
 */
export function RegisterGameContent(kind, value)
{
    loadedContent.set(kind, value);
}
