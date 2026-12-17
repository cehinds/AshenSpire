// Studio's menu commands as a flat list, read from menuCommands.json. Pure: the menu map and its
// test use it to see which commands exist and what each is called.
import menuTable from '../../menuCommands.json' with { type: 'json' };

const KIND_LINK = 'link';
const KIND_INFO = 'info';
const NO_ENTRIES = [];

function flatten(entries)
{
    return entries.flatMap((entry) => [entry, ...flatten(entry.entries ?? NO_ENTRIES)]);
}

function entryId(entry)
{
    return entry.id ?? entry.fallbackId ?? entry.inputId ?? entry.buttonId;
}

const COMMANDS = new Map(
    flatten(menuTable.menus.flatMap((menu) => menu.entries))
        .filter((entry) => entryId(entry))
        .map((entry) => [entryId(entry), entry]),
);

/** Every id Studio's menus name: commands, moved buttons, links and the version line. */
export function StudioCommandIds()
{
    return [...COMMANDS.keys()];
}

/** The menuCommands.json entry for an id, or undefined. */
export function StudioCommand(id)
{
    return COMMANDS.get(id);
}

/** The text key of a command's name, or undefined when it has none. */
export function CommandLabelKey(id)
{
    return COMMANDS.get(id)?.labelKey;
}

/** The address of a link entry, or undefined. */
export function LinkHref(id)
{
    const entry = COMMANDS.get(id);
    return entry?.kind === KIND_LINK
        ? entry.href
        : undefined;
}

/** True for the version line, which shows text and runs nothing. */
export function IsInfoEntry(id)
{
    return COMMANDS.get(id)?.kind === KIND_INFO;
}
