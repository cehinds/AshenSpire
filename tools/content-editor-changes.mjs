// The Score Studio change list: each content file changed since dev, one row per changed field.
// Change wording comes from the owner tools (ownerDiff.json), so ship and Studio read the same.
import { CollectChanges, DescribeChange, DescribeFileChange } from './owner/contentDiff.mjs';
import { CHANGE_KIND } from './owner/contentWalk.mjs';
import {
    ContentFilesChangedSince,
    OWNER_TOOLS,
    ReadAtRef,
    ReadWorking,
} from './owner/ownerSteps.mjs';

const GIT = OWNER_TOOLS.git;
const FILE_STATE = Object.freeze({
    added: 'added',
    removed: 'removed',
    changed: 'changed',
});
const WHOLE_VALUE_KINDS = new Set([
    CHANGE_KIND.add,
    CHANGE_KIND.remove,
]);

function shownValue(value)
{
    if (value === undefined)
    {
        return '';
    }
    return typeof value === 'string'
        ? value
        : JSON.stringify(value);
}

// An added or removed entry is named by its line; its whole value would only fill the row.
function changeRow(change)
{
    const wholeValue = WHOLE_VALUE_KINDS.has(change.kind);
    return {
        entry: change.entity,
        field: change.field,
        kind: change.kind,
        before: wholeValue
            ? ''
            : shownValue(change.before),
        after: wholeValue
            ? ''
            : shownValue(change.after),
        line: DescribeChange(change),
    };
}

function fileState(before, after)
{
    if (before === null)
    {
        return FILE_STATE.added;
    }
    return after === null
        ? FILE_STATE.removed
        : FILE_STATE.changed;
}

function describeFile(
    path,
    baseRef,
    root,
)
{
    const before = ReadAtRef(
        baseRef,
        path,
        root,
    );
    const after = ReadWorking(path, root);
    const state = fileState(before, after);
    try
    {
        const changes = CollectChanges(
            path,
            before,
            after,
        );
        return {
            path,
            state,
            subject: DescribeFileChange(
                path,
                before,
                after,
            ).subject,
            rows: changes.map(changeRow),
        };
    }
    catch (error)
    {
        return {
            path,
            state,
            error: error.message,
            rows: [],
        };
    }
}

/** The dev ref the change list and ship compare against. */
export function ChangeBaseRef()
{
    return `${GIT.remote}/${GIT.baseBranch}`;
}

/** { base, files } where each file is { path, state, subject, rows } or carries an `error`. */
export function ListContentChanges(root, baseRef = ChangeBaseRef())
{
    const files = ContentFilesChangedSince(baseRef, root).map((path) => describeFile(
        path,
        baseRef,
        root,
    ));
    return {
        base: baseRef,
        files,
    };
}
