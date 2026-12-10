// The built-in records a non-default project has dropped, by record kind. A project starts
// with some dropped (Blank project); every list that shows records asks IsRemovedInProject, so no
// kind keeps a copy of the rule. The default project is the game itself and drops nothing.
import startOptions from '../projects/startOptions/startOptions.json' with { type: 'json' };
import handlerConfig from './tileActionHandlers.json' with { type: 'json' };
import { state } from './studioState.js';

export const RemovedRecordsField = startOptions.removedRecordsField;

let removed = new Map();

function asSets(saved)
{
    const entries = Object.entries(saved ?? {})
        .filter(([, ids]) => Array.isArray(ids))
        .map(([kind, ids]) => [kind, new Set(ids)]);
    return new Map(entries);
}

/** Sets what this project dropped from a saved { kind: [ids] }; missing means nothing. */
export function SetRemovedRecords(saved)
{
    removed = asSets(saved);
}

/** True when the project dropped the built-in record of that kind. */
export function IsRemovedInProject(kind, id)
{
    return Boolean(removed.get(kind)?.has(id));
}

/** The dropped ids as a plain { kind: [ids] }, or undefined when nothing is dropped. */
export function RemovedRecordsSnapshot()
{
    if (!removed.size)
    {
        return undefined;
    }
    return Object.fromEntries(
        [...removed].map(([kind, ids]) => [kind, [...ids]]),
    );
}

/** Takes the dropped items out of the item list; run after the list is built or rebuilt. */
export function ApplyRemovedItems()
{
    const itemKind = handlerConfig.kinds.item;
    if (!removed.has(itemKind))
    {
        return;
    }
    state.items = state.items.filter(item => !IsRemovedInProject(itemKind, item.key));
}
