// Core list ops: push, insert, remove, move (engine/runtime/SPEC.md section 8.1).
import catalog from './coreOps.json' with { type: 'json' };
import { CoreMessage, DeleteAt, PathText, ReadAt, WriteAt } from './coreOpState.js';
import { JsonEqual } from './jsonEqual.js';

const MESSAGES = catalog.settings.messages;
const NOT_FOUND = -1;

function readList(
    state,
    keys,
    op,
)
{
    const found = ReadAt(state, keys);
    const current = found === undefined
        ? []
        : found;

    if (Array.isArray(current))
    {
        return current;
    }

    throw new Error(CoreMessage(MESSAGES.notList, {
        op,
        path: PathText(keys),
        value: JSON.stringify(current),
    }));
}

function checkIndex(
    index,
    lastAllowed,
    keys,
    op,
)
{
    if (index >= 0 && index <= lastAllowed)
    {
        return;
    }

    throw new Error(CoreMessage(MESSAGES.badIndex, {
        op,
        path: PathText(keys),
        value: index,
    }));
}

function checkOneMode(params, op)
{
    if (params.index !== undefined && params.value !== undefined)
    {
        throw new Error(CoreMessage(MESSAGES.oneMode, { op }));
    }
}

function insertAt(
    state,
    keys,
    position,
    member,
    op,
)
{
    const list = readList(
        state,
        keys,
        op,
    );
    const index = position ?? list.length;

    checkIndex(
        index,
        list.length,
        keys,
        op,
    );

    return WriteAt(
        state,
        keys,
        list.toSpliced(
            index,
            0,
            member,
        ),
        op,
    );
}

function findMember(list, params)
{
    if (params.value !== undefined)
    {
        return list.findIndex((member) =>
        {
            return JsonEqual(member, params.value);
        });
    }

    const index = params.index ?? 0;

    return index >= 0 && index < list.length
        ? index
        : NOT_FOUND;
}

function moveOne(
    state,
    params,
    op,
)
{
    const source = readList(
        state,
        params.from,
        op,
    );
    const index = findMember(source, params);

    if (index === NOT_FOUND)
    {
        return null;
    }

    const taken = WriteAt(
        state,
        params.from,
        source.toSpliced(index, 1),
        op,
    );

    return insertAt(
        taken,
        params.to,
        params.at,
        source[index],
        op,
    );
}

function pushOp(
    state,
    params,
    api,
)
{
    return insertAt(
        state,
        params.path,
        undefined,
        params.value,
        api.op,
    );
}

function insertOp(
    state,
    params,
    api,
)
{
    return insertAt(
        state,
        params.path,
        params.index,
        params.value,
        api.op,
    );
}

function removeMember(
    state,
    params,
    op,
)
{
    const list = readList(
        state,
        params.path,
        op,
    );
    const index = findMember(list, params);

    if (params.index !== undefined)
    {
        checkIndex(
            params.index,
            list.length - 1,
            params.path,
            op,
        );
    }

    return index === NOT_FOUND
        ? state
        : WriteAt(
            state,
            params.path,
            list.toSpliced(index, 1),
            op,
        );
}

function removeOp(
    state,
    params,
    api,
)
{
    checkOneMode(params, api.op);

    if (params.index === undefined && params.value === undefined)
    {
        return DeleteAt(
            state,
            params.path,
            api.op,
        );
    }

    return removeMember(
        state,
        params,
        api.op,
    );
}

function moveOp(
    state,
    params,
    api,
)
{
    checkOneMode(params, api.op);
    checkIndex(
        params.index ?? 0,
        Infinity,
        params.from,
        api.op,
    );

    let current = state;

    for (let moved = 0; moved < (params.count ?? 1); moved++)
    {
        const next = moveOne(
            current,
            params,
            api.op,
        );

        if (next === null)
        {
            return current;
        }

        current = next;
    }

    return current;
}

/**
 * The list ops: each takes (state, params, api) and returns a new state.
 */
export const CoreListOps = {
    push: pushOp,
    insert: insertOp,
    remove: removeOp,
    move: moveOp,
};
