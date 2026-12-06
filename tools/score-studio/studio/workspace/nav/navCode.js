// Opens things in the Code view: a record's JSON, and a source file at a line.
import explorer from '../config/explorerConfig.js';
import { CurrentExplorerFiles } from '../explorer/explorerSource.js';
import { SelectEntry } from '../gallery/galleryActions.js';
import { OpenTab } from '../code/codeState.js';
import { RevealLine } from '../code/codeView.js';
import { RevealPane } from '../hosted/revealPane.js';
import { LoadSourceText, SourceFileRecord } from './sourceFiles.js';

const { panes } = explorer;

/** The explorer's file for a record, or undefined when the explorer lists none. */
export function RecordFile(kindId, id)
{
    return CurrentExplorerFiles()
        .find(file => file.kind === kindId && file.ref === id);
}

/** Selects the record and shows its JSON in the Code view; false when it has no JSON file. */
export function OpenRecordJson(kindId, id)
{
    const file = RecordFile(kindId, id);
    if (!file)
    {
        return false;
    }
    SelectEntry({
        kind: kindId,
        id,
    });
    OpenTab(file);
    RevealPane(panes.code);
    return true;
}

/** Opens a repository file read-only in the Code view with the line selected. */
export async function OpenSourceAt(file, line)
{
    const loaded = await LoadSourceText(file);
    if (!loaded)
    {
        return false;
    }
    const record = SourceFileRecord(file);
    RevealLine(record.path, line);
    OpenTab(record);
    RevealPane(panes.code);
    return true;
}
