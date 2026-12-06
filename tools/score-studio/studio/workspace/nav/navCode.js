// Opens things in the Code view: a record's JSON, and a source file at a line.
import explorer from '../config/explorerConfig.js';
import { CurrentExplorerFiles } from '../explorer/explorerSource.js';
import { SelectEntry } from '../gallery/galleryActions.js';
import { FollowSelection } from '../code/codeFollow.js';
import { OpenTab } from '../code/codeState.js';
import { RevealLine } from '../code/codeView.js';
import { RevealPane } from '../hosted/revealPane.js';
import { LineOfPlace, LoadSourceText, SourceFileRecord } from './sourceFiles.js';

const TOP_LINE = 1;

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

/**
 * Opens an index place read-only in the Code view with its line selected; the line comes from
 * the file's current text. Resolves { opened, found }: found is false when the file opened at
 * its top because the anchor is gone.
 */
export async function OpenSourceAt(place)
{
    const loaded = await LoadSourceText(place.file);
    if (!loaded)
    {
        return {
            opened: false,
            found: false,
        };
    }
    // Settle any pending follow first, so showing the Code view does not replace this tab.
    FollowSelection();
    const line = LineOfPlace(place);
    const record = SourceFileRecord(place.file);
    RevealLine(record.path, line ?? TOP_LINE);
    OpenTab(record);
    RevealPane(panes.code);
    return {
        opened: true,
        found: line !== null,
    };
}
