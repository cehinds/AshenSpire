// Which parts of row B show and in what order: the model behind Customize toolbar, and the
// choice kept in this browser. Pure apart from the storage calls.
import rowB from '../config/rowB.json' with { type: 'json' };
import workspaceConfig from '../config/workspace.json' with { type: 'json' };
import { ReadStoredJson, WriteStoredJson } from '../../studioEnv.js';
import { ReorderSubset } from '../kit/reorder.js';

const { customize, toolbarOrder } = rowB;
const STORAGE_KEY = `${workspaceConfig.storageKey}${customize.storageSuffix}`;

function unique(keys)
{
    return [...new Set(keys)];
}

/** The mockup's arrangement, every part shown. */
export function DefaultToolbarPrefs()
{
    return {
        order: [...toolbarOrder.keys],
        hidden: [],
    };
}

/** Saved prefs made safe: unknown keys dropped, parts the order lacks added last. */
export function NormalizeToolbarPrefs(saved)
{
    const defaults = DefaultToolbarPrefs();
    if (!saved || typeof saved !== 'object')
    {
        return defaults;
    }
    const known = new Set(defaults.order);
    const savedOrder = Array.isArray(saved.order)
        ? unique(saved.order.filter(key => known.has(key)))
        : [];
    const missing = defaults.order.filter(key => !savedOrder.includes(key));
    const savedHidden = Array.isArray(saved.hidden)
        ? saved.hidden.filter(key => customize.parts.includes(key))
        : [];
    return {
        order: [...savedOrder, ...missing],
        hidden: unique(savedHidden),
    };
}

/** The saved prefs, or the defaults when nothing usable is saved. */
export function LoadToolbarPrefs()
{
    return NormalizeToolbarPrefs(ReadStoredJson(STORAGE_KEY, null));
}

/** Keeps the prefs in this browser. */
export function SaveToolbarPrefs(prefs)
{
    WriteStoredJson(STORAGE_KEY, prefs);
}

/** A copy of the prefs with one part shown or hidden. Other keys are left alone. */
export function WithPartShown(prefs, key, shown)
{
    if (!customize.parts.includes(key))
    {
        return prefs;
    }
    const others = prefs.hidden.filter(name => name !== key);
    return {
        order: [...prefs.order],
        hidden: shown
            ? others
            : [...others, key],
    };
}

/** The parts Customize lists, in the row's current order. */
export function CustomizableKeys(prefs)
{
    return prefs.order.filter(key => customize.parts.includes(key));
}

/** A copy of the prefs with the listed part moved from one place to another among the listed. */
export function WithPartMoved(prefs, from, to)
{
    const listed = CustomizableKeys(prefs);
    const order = [...prefs.order];
    ReorderSubset(order, key => key, listed, from, to);
    return {
        order,
        hidden: [...prefs.hidden],
    };
}

/** Whether the part is shown in the row. */
export function IsPartShown(prefs, key)
{
    return !prefs.hidden.includes(key);
}
