// Go to code: the menu of the places in the code that run a record, built from the code index.
// Each group is a head (what was looked up) and a row per place; a row opens the file at its line.
import nav from '../config/nav.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { ShowMenu } from '../kit/menu.js';
import { WorkspaceToast } from '../kit/toast.js';
import { FindRecord } from '../kinds/kindRecords.js';
import { RecordCodeGroups } from './codeIndex.js';
import { GroupsWithoutRepeats } from './navData.js';
import { NavAnchor } from './navAnchor.js';
import { OpenSourceAt } from './navCode.js';

const TEXT_ROOT = nav.textRoot;
const PATH_SEPARATOR = '/';
const LAST = -1;

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

// A word for an index or role id; an id with no word shows as itself.
function wordFor(group, id)
{
    const key = `${TEXT_ROOT}.${group}.${id}`;
    const word = StudioText(key);
    return word === key
        ? id
        : word;
}

function fileName(file)
{
    return file.split(PATH_SEPARATOR).at(LAST);
}

async function openPlace(place)
{
    const opened = await OpenSourceAt(place.file, place.line);
    if (!opened)
    {
        WorkspaceToast(words('toasts.noSource', { file: place.file }), null);
    }
}

function placeEntry(place)
{
    const role = wordFor('roles', place.role);
    const label = place.symbol
        ? words('place.label', {
            role,
            symbol: place.symbol,
        })
        : words('place.labelNoSymbol', {
            role,
            file: fileName(place.file),
        });
    return {
        icon: nav.menu.icon,
        label,
        hint: words('place.hint', {
            name: fileName(place.file),
            line: place.line,
        }),
        tip: words('place.tip', {
            file: place.file,
            line: place.line,
        }),
        run: () => openPlace(place),
    };
}

function groupEntries(group)
{
    return [
        {
            head: `${wordFor('indexes', group.index)}: ${group.key}`,
        },
        ...group.places.map(placeEntry),
    ];
}

/** The menu entries of a record's code places: a head and rows per lookup. */
export function GoToCodeEntries(kindId, record)
{
    const groups = GroupsWithoutRepeats(RecordCodeGroups(kindId, record));
    return groups.length
        ? groups.flatMap(groupEntries)
        : [{ head: words('menu.noCode') }];
}

/** Opens the Go to code menu for a record at the tile (or the pointer); false for no record. */
export function ShowGoToCode(kindId, id, tile)
{
    const record = FindRecord(kindId, id);
    if (!record)
    {
        return false;
    }
    ShowMenu(
        NavAnchor(tile),
        GoToCodeEntries(kindId, record),
    );
    return true;
}
