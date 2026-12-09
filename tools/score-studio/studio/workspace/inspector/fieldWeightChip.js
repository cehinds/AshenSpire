// The weight chip beside a Card basics value: the signed number the Weights view holds for it.
// A click opens Studio's weight popover; while it is open the chip follows each edit.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { FieldWeightPopover } from '../../fieldWeightPopover.js';
import { ShownWeightEntry } from '../../fieldWeightEdit.js';
import { MakeActivatable } from '../kit/activatable.js';
import { El } from '../kit/el.js';
import { WeightChipText } from './cardViewModel.js';

const { classes } = inspector;
const WEIGHT_TIP_TEXT = 'workspaceInspector.basics.weightTip';
const popover = new FieldWeightPopover();

// Listens in the bubble phase: the popover's own change handler stages the edit first.
function refreshWhileOpen(chip, weightKey)
{
    const refresh = () =>
    {
        const entry = ShownWeightEntry(weightKey);
        if (entry && chip.isConnected)
        {
            chip.textContent = WeightChipText(entry);
        }
        if (!popover.IsOpen || !chip.isConnected)
        {
            document.removeEventListener(DomEvent.Change, refresh);
        }
    };
    document.addEventListener(DomEvent.Change, refresh);
}

/** The chip for one Card basics row: row.weight is { key, text }. */
export function FieldWeightChip(row)
{
    const chip = El(DomTag.Span, classes.weight, row.weight.text);
    chip.title = StudioText(WEIGHT_TIP_TEXT, {
        field: row.label,
        weight: row.weight.text,
    });
    MakeActivatable(chip, chip.title);
    chip.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        popover.Open(chip, row.weight.key);
        refreshWhileOpen(chip, row.weight.key);
    });
    return chip;
}
