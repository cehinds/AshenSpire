// The equipment inspector's edits, one table of action ids: a row names its action and its own
// arguments, and the picked value comes last. Each runs through Studio's own item edit functions
// (itemEdits.js), so history, the draft, the item's tile and its score stay in step.
import inspector from '../config/inspector.json' with { type: 'json' };
import { state } from '../../studioState.js';
import {
    SetItemField,
    SetItemOverride,
    SetItemTraitAmount,
} from '../../itemEdits.js';

const { enabled: ENABLED_KEY, rank: RANK_KEY } = inspector.item.overrideKeys;
const NO_RANK = 0;

function currentOverride()
{
    const selected = state.items.find((own) => own.key === state.selectedItemKey);
    return selected
        ? state.scoring.overrides?.[selected.key] || {}
        : null;
}

// The switch turns the override on with what it held (or nothing) or off; rank and CP change
// one number, and null takes it back to the scored one.
function setOverrideKey(key, value)
{
    const current = currentOverride();
    if (!current)
    {
        return;
    }
    if (key === ENABLED_KEY)
    {
        SetItemOverride(value
            ? current
            : null);
        return;
    }
    const next = { ...current };
    if (value === null)
    {
        delete next[key];
    }
    else
    {
        next[key] = key === RANK_KEY
            ? Math.max(NO_RANK, Math.round(Number(value)))
            : Math.round(Number(value));
    }
    SetItemOverride(next);
}

/** Edits of the selected item by action id; each takes the row's own arguments, then the value. */
export const ItemEdits = Object.freeze({
    field: SetItemField,
    traitAmount: SetItemTraitAmount,
    override: setOverrideKey,
});
