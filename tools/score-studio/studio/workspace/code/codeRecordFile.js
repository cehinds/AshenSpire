// The file the Code view shows for a record of any kind: the one the explorer lists, else (a
// built-in record, say) a read-only file made from the record. Follow, Go to JSON and Peek share it.
import { RecordFile } from '../explorer/explorerModel.js';
import { CurrentExplorerFiles } from '../explorer/explorerSource.js';
import { FindRecord, RecordName } from '../kinds/kindRecords.js';

// A record the explorer does not list still opens, as a read-only file.
function unlistedFile(kind, ref)
{
    return FindRecord(kind, ref)
        ? RecordFile(kind, ref, RecordName(kind, ref))
        : undefined;
}

/** The file of the record, or undefined when the record does not exist. */
export function FileOfRecord(kind, ref)
{
    const listed = CurrentExplorerFiles()
        .find((file) => file.kind === kind && file.ref === ref);
    return listed ?? unlistedFile(kind, ref);
}
