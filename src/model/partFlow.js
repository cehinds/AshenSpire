// The flow of the text lines in a rules text box: their order, and which are detached to a frame
// of their own. Pure functions on plain data; a flow is { order: [partId], detached: { id: frame } }.
import config from './partFlow.json' with { type: 'json' };

const { none: NOT_FOUND, keys } = config;

/**
 * The part ids sorted by the flow order; ids the order does not name keep their place after it.
 * @param {string[]} ids The part ids in document order.
 * @param {string[]} order The flow order.
 * @returns {string[]} The ids in flow order.
 */
export function FlowOrdered(ids, order)
{
    const rank = (id) =>
    {
        const index = order.indexOf(id);

        return index === NOT_FOUND
            ? order.length + ids.indexOf(id)
            : index;
    };

    return [...ids].sort((first, second) => rank(first) - rank(second));
}

/** A flow with one part moved to a slot in the order; the order is first filled from the ids. */
export function FlowReorder(flow, ids, partId, index)
{
    const current = FlowOrdered(ids, flow[keys.order] ?? []);
    const without = current.filter((id) => id !== partId);
    const slot = Math.max(0, Math.min(index, without.length));
    const next = [...without.slice(0, slot), partId, ...without.slice(slot)];

    return {
        ...flow,
        [keys.order]: next,
    };
}

/** A flow with the part detached to a frame of its own, in percent of the text box. */
export function FlowDetach(flow, partId, frame)
{
    return {
        ...flow,
        [keys.detached]: {
            ...flow[keys.detached],
            [partId]: frame,
        },
    };
}

/** A flow with the part back in the stack at its order slot. */
export function FlowAttach(flow, partId)
{
    const { [partId]: dropped, ...rest } = flow[keys.detached] ?? {};

    return {
        ...flow,
        [keys.detached]: rest,
    };
}

/** True when the part is detached. */
export function IsDetached(flow, partId)
{
    return Boolean(flow[keys.detached]?.[partId]);
}
