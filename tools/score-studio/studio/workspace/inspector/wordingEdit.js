// Reading and editing one Wording cell through the Game rules store, the way the Wording section
// does: the loaded CSV is shared, so an edit here shows there. No DOM, so a node test loads it.
import cardTextLinks from '../config/cardTextLinks.json' with { type: 'json' };
import wordingConfig from '../../../contentEditor/wording.json' with { type: 'json' };
import { WordingTable } from '../../../contentEditor/wordingModel.js';

const tables = new WeakMap();

/** The wording form columns, each { column, label, hint }, in the order the section lists them. */
export const WORDING_FORMS = wordingConfig.forms;

/** The WordingTable over a loaded uiStrings value ({ columns, rows }); one per value. */
export function WordingTableFor(value, config = wordingConfig)
{
    if (!tables.has(value))
    {
        tables.set(value, new WordingTable(value, config));
    }
    return tables.get(value);
}

/** Sets one cell of the shared table and marks the file changed, so Save writes it. */
export function EditWordingCell(
    store,
    table,
    edit,
    file = cardTextLinks.wordingFile,
)
{
    const { id, form, text } = edit;
    table.SetCell(
        id,
        form,
        text,
    );
    store.MarkChanged(file);
}
