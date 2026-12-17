// The user's order of the formula groups and of the stats in each group: how a saved order is
// applied to the configured groups, and how a move changes it. Pure; the storage is the view's.
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import { MoveItem } from './kit/listOrder.js';

const ORDER = systemsConfig.attributeDefaults.formulaView.order;
const KEYS = ORDER.keys;
const NOT_SAVED = -1;

/** The order of a user who moved nothing. */
export function EmptyOrderPrefs()
{
    return structuredClone(ORDER.empty);
}

/** The ids in the saved order; ids it does not list keep their own order after those it does. */
export function OrderIds(ids, savedOrder = [])
{
    const place = id => savedOrder.indexOf(id);
    const saved = ids.filter(id => place(id) !== NOT_SAVED);
    const unsaved = ids.filter(id => place(id) === NOT_SAVED);
    return [
        ...saved.sort((left, right) => place(left) - place(right)),
        ...unsaved,
    ];
}

/** The grouped entries with groups and stats in the saved order; the other group stays last. */
export function OrderGroupEntries(entries, prefs)
{
    const byId = new Map(entries.map(entry => [entry.id, entry]));
    const shown = entries.filter(entry => !entry.isOther);
    const ordered = OrderIds(shown.map(entry => entry.id), prefs[KEYS.groups]);
    const others = entries.filter(entry => entry.isOther);
    return [...ordered.map(id => byId.get(id)), ...others].map(entry => (
        {
            ...entry,
            ruleIds: OrderIds(entry.ruleIds, prefs[KEYS.stats]?.[entry.id]),
        }
    ));
}

/** The prefs after the shown group at `from` moves to `to`. */
export function WithGroupMoved(prefs, shownGroupIds, from, to)
{
    return {
        ...prefs,
        [KEYS.groups]: MoveItem(shownGroupIds, from, to),
    };
}

/** The prefs after the shown stat at `from` moves to `to` within its group. */
export function WithStatMoved(prefs, groupId, shownRuleIds, from, to)
{
    return {
        ...prefs,
        [KEYS.stats]: {
            ...prefs[KEYS.stats],
            [groupId]: MoveItem(shownRuleIds, from, to),
        },
    };
}
