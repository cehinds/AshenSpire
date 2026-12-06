// The Code view follows what Studio has selected: selecting a record of any kind opens its JSON
// as the preview tab and marks the record's range, unless the shown file has edits not applied.
// With "JSON and related code", the files a code index relates to the record open beside it.
import { RecordFile } from '../explorer/explorerModel.js';
import { CurrentExplorerFiles } from '../explorer/explorerSource.js';
import { RecordPathOf } from '../kinds/kindCode.js';
import { FindRecord, RecordName } from '../kinds/kindRecords.js';
import { FollowMode, FollowModes } from './codeFollowMode.js';
import { MarkRecordRange } from './codeRange.js';
import { RelatedCodeFiles } from './codeRelated.js';
import { SelectedRecord } from './codeSelection.js';
import { OpenTab } from './codeState.js';
import { CodeHasEdits } from './codeView.js';

const PREVIEW = { preview: true };
const follow = {
    key: null,
};

function keyOf(record)
{
    return record && `${record.kind}\u0000${record.ref}`;
}

// A record the explorer does not list (a built-in one) still opens, as a read-only file.
function unlistedFile(record)
{
    return FindRecord(record.kind, record.ref)
        ? RecordFile(record.kind, record.ref, RecordName(record.kind, record.ref))
        : undefined;
}

function fileOf(record)
{
    const listed = CurrentExplorerFiles()
        .find((file) => file.kind === record.kind && file.ref === record.ref);
    return listed ?? unlistedFile(record);
}

function openRelatedCode(record, file)
{
    if (FollowMode() !== FollowModes.related)
    {
        return;
    }
    RelatedCodeFiles({
        ...record,
        file,
    }).forEach((related) => OpenTab(related));
    OpenTab(file, PREVIEW);
}

function openRecord(record)
{
    const file = fileOf(record);
    if (!file)
    {
        return;
    }
    MarkRecordRange(file.path, RecordPathOf(record.kind));
    OpenTab(file, PREVIEW);
    openRelatedCode(record, file);
}

/**
 * Opens the selected record's JSON when the selection changed since the last call (or always,
 * with force). Nothing opens while the follow setting is Off or the shown file has edits not
 * applied.
 */
export function FollowSelection(force = false)
{
    const selected = SelectedRecord();
    const key = keyOf(selected);
    const changed = key !== follow.key;
    follow.key = key;
    const wanted = selected && (changed || force);
    if (!wanted || FollowMode() === FollowModes.off || CodeHasEdits())
    {
        return;
    }
    openRecord(selected);
}

/** Test seam: forget the selection last followed. */
export function ResetFollow()
{
    follow.key = null;
}
