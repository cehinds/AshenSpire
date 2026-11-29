// Expands a section with `filesIn` into one section per file in that folder, so a new file there
// shows up in the Content tab without a config edit. Labels fill `{name}` from the file name.
import { FillTemplate } from '../../../src/model/textTemplate.js';

const FILES_IN_KEY = 'filesIn';
const FILE_SUFFIX_KEY = 'fileSuffix';
const ID_SEPARATOR = '.';
const FOLDER_SEPARATOR = '/';
const WORD_START = /([A-Z])/g;
const WORD_GAP = ' $1';

// "combatExpansionNew" reads "Combat expansion new".
function wordsOf(stem)
{
    const lower = stem.replace(WORD_START, WORD_GAP).toLowerCase();
    return `${lower.charAt(0).toUpperCase()}${lower.slice(1)}`;
}

function fileSection(section, fileName)
{
    const stem = fileName.slice(0, fileName.length - section[FILE_SUFFIX_KEY].length);
    const expanded = {
        ...section,
        id: `${section.id}${ID_SEPARATOR}${stem}`,
        label: FillTemplate(section.label, { name: wordsOf(stem) }),
        file: `${section[FILES_IN_KEY]}${FOLDER_SEPARATOR}${fileName}`,
    };
    delete expanded[FILES_IN_KEY];
    delete expanded[FILE_SUFFIX_KEY];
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
