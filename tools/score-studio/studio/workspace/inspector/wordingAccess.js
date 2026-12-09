// The Wording table of the Game rules store, opened on demand from the Inspector, so a card's
// text can read and edit the same rows the Wording section shows (and Save writes).
import cardTextLinks from '../config/cardTextLinks.json' with { type: 'json' };
import {
    ContentEditorStore,
    RedrawContentSection,
    ShowContentEntry,
} from '../../../contentEditor/contentEditor.js';
import { OpenGameRules } from '../../gameRulesHost.js';
import menuActions from '../menus/contentMenuActions.json' with { type: 'json' };
import { RevealPane } from '../hosted/revealPane.js';
import { NodeFoldKey } from '../panels/panelsContext.js';
import { SetFolded } from '../panels/panelsStore.js';
import { EditWordingCell, WordingTableFor } from './wordingEdit.js';

const {
    wordingFile: WORDING_FILE,
    wordingSectionId: WORDING_SECTION,
} = cardTextLinks;
const RULES_PANE = menuActions.panes.rules;
let opened = null;

async function openStore()
{
    return (await ContentEditorStore()) ?? (await OpenGameRules(), ContentEditorStore());
}

/** Opens the rules store if needed and loads the wording; resolves to { store, table } or null. */
export async function LoadWording()
{
    try
    {
        const store = await openStore();
        if (!store)
        {
            return null;
        }
        const value = await store.Load(WORDING_FILE);
        opened = {
            store,
            value,
            table: WordingTableFor(value),
        };
        return opened;
    }
    catch
    {
        return null;
    }
}

/** The wording already loaded, or null before LoadWording resolved or after a reload. */
export function LoadedWording()
{
    if (!opened)
    {
        return null;
    }
    const { value } = opened.store.File(WORDING_FILE);
    return value === opened.value
        ? opened
        : null;
}

/** Writes one cell, marks the file changed and redraws the Wording section if it is shown. */
export function EditWording(edit)
{
    const loaded = LoadedWording();
    if (!loaded)
    {
        return;
    }
    EditWordingCell(
        loaded.store,
        loaded.table,
        edit,
    );
    RedrawContentSection(WORDING_SECTION);
}

/** Reveals the Game rules pane with the Wording section open at this row. */
export async function OpenWordingRow(rowId)
{
    SetFolded(NodeFoldKey(RULES_PANE), false);
    RevealPane(RULES_PANE);
    await OpenGameRules();
    await ShowContentEntry(WORDING_SECTION, rowId);
}
