// A status keeps its count in `stacks`, or in its meter for build-up statuses (Bleed, Frost,
// Insanity), so every read of a total goes through the engine's accessor.
import { getStacks } from '../engine/statuses.js';

/** The total of each status the entity holds: { statusId: total }. */
export function StatusTotals(entity)
{
    return Object.fromEntries(
        Object.keys(entity?.statuses ?? {}).map((status) => [status, getStacks(entity, status)]),
    );
}

/** The record with each held status's `stacks` set to its total, for display only. */
export function WithStatusTotals(record)
{
    if (!record?.statuses)
    {
        return record;
    }
    const totals = StatusTotals(record);
    return {
        ...record,
        statuses: Object.fromEntries(
            Object.entries(record.statuses).map(([status, held]) => [
                status,
                {
                    ...held,
                    stacks: totals[status],
                },
            ]),
        ),
    };
}
