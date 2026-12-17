// A `filesIn` section becomes one section per file in its folder, so a new file needs no entry.
// Each label fills `{name}` from its file name.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import fileSectionKeys from './fileSections.json' with { type: 'json' };

const FILES_IN_KEY = fileSectionKeys.keys.filesIn;
const FILE_SUFFIX_KEY = fileSectionKeys.keys.fileSuffix;
const FILE_EXCLUDE_KEY = fileSectionKeys.keys.fileExclude;
const SIBLING_FOLDER_KEY = fileSectionKeys.keys.siblingFolder;
const ID_SEPARATOR = '.';
const FOLDER_SEPARATOR = '/';
const WORD_START = /([A-Z])/g;
const WORD_GAP = ' $1';

/** A camelCase name as words: "combatExpansionNew" reads "Combat expansion new". */
export function WordsOf(stem)
{
    const lower = stem.replace(WORD_START, WORD_GAP).toLowerCase();
    return `${lower.charAt(0).toUpperCase()}${lower.slice(1)}`;
}

function stemOf(section, fileName)
{
    return fileName.slice(0, fileName.length - section[FILE_SUFFIX_KEY].length);
}

/** The id the expanded section of `file` gets, for a `filesIn` section as written in config. */
export function SectionIdForFile(section, file)
{
    const fileName = file.slice(section[FILES_IN_KEY].length + FOLDER_SEPARATOR.length);
    return `${section.id}${ID_SEPARATOR}${stemOf(section, fileName)}`;
}

function fileSection(section, fileName)
{
    const stem = stemOf(section, fileName);
    const expanded = {
        ...section,
        id: `${section.id}${ID_SEPARATOR}${stem}`,
        label: FillTemplate(section.label, { name: WordsOf(stem) }),
        file: `${section[FILES_IN_KEY]}${FOLDER_SEPARATOR}${fileName}`,
        [SIBLING_FOLDER_KEY]: section[FILES_IN_KEY],
    };
    delete expanded[FILES_IN_KEY];
    delete expanded[FILE_SUFFIX_KEY];
    delete expanded[FILE_EXCLUDE_KEY];
    return expanded;
}

async function expandSection(section, listFolder)
{
    if (!section[FILES_IN_KEY])
    {
        return [section];
    }
    const names = await listFolder(section[FILES_IN_KEY]);
    return names
        .filter((name) => name.endsWith(section[FILE_SUFFIX_KEY]))
        .filter((name) => !(section[FILE_EXCLUDE_KEY] || []).includes(name))
        .map((name) => fileSection(section, name));
}

/** Resolved sections with each `filesIn` section replaced by one section per listed file. */
export async function ExpandFileSections(sections, listFolder)
{
    const expanded = await Promise.all(sections.map((section) =>
    {
        return expandSection(section, listFolder);
    }));
    return expanded.flat();
}
