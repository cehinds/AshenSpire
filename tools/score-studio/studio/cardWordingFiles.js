// Reads the card wording lists out of the files the content editor holds.
import config from './cardWordingSync.json' with { type: 'json' };
import contentConfig from '../contentEditor/contentEditor.json' with { type: 'json' };
import contentSettings from '../contentEditor/contentConfig.json' with { type: 'json' };
import { GameRootOf } from '../contentEditor/contentConfig.js';

const { sections, keys, idField } = config;
const SECTION_FILE_SEPARATOR = config.fileKeySeparator;

function sectionFile(sectionId)
{
    const { file } = contentConfig.sections.find((section) => section.id === sectionId);

    return file
        .split(SECTION_FILE_SEPARATOR)[0]
        .replaceAll(contentSettings.gameRootToken, GameRootOf(contentConfig));
}

/** Where each wording list lives: { settings, events, conditions } each with { path, key }. */
export const WordingFiles = Object.fromEntries(
    Object.entries(sections).map(([list, sectionId]) => [
        list,
        {
            path: sectionFile(sectionId),
            key: keys[list],
        },
    ]),
);

// The content editor names a section's file "path#key" and holds only that key's value.
function parsedFile(changed, source)
{
    const keyed = `${source.path}${SECTION_FILE_SEPARATOR}${source.key}`;
    const found = changed.find((file) => file.path === source.path || file.path === keyed);
    if (!found)
    {
        return undefined;
    }
    try
    {
        const parsed = JSON.parse(found.text);

        return found.path === keyed
            ? parsed
            : parsed[source.key];
    }
    catch
    {
        return undefined;
    }
}

function entriesById(rows)
{
    return rows
        ? Object.fromEntries(rows.map((row) => [row[idField], row]))
        : undefined;
}

/** The lists the grammar reads from the files the content editor holds; none when unchanged. */
export function WordingFromFiles(changed)
{
    const lists = {
        settings: parsedFile(changed, WordingFiles.settings),
        events: entriesById(parsedFile(changed, WordingFiles.events)),
        conditions: entriesById(parsedFile(changed, WordingFiles.conditions)),
    };
    return Object.fromEntries(Object.entries(lists).filter(([, list]) => list !== undefined));
}

