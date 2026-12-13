// The weight chip beside a Card basics value: the signed number the Weights view holds for it.
// A click opens Studio's weight popover; while it is open the chip follows each edit.
import layout from '../config/propertyLayout.json' with { type: 'json' };
import { CardScoreSnapshot, ContributionText } from './fieldContribution.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomAttr, DomEvent, DomTag } from '../../kit/dom.js';
import { FieldWeightPopover } from '../../fieldWeightPopover.js';
import { ShownWeightEntry } from '../../fieldWeightEdit.js';
import { MakeActivatable } from '../kit/activatable.js';
import { Feedback } from '../authorControls.js';
import { El } from '../kit/el.js';
import { WeightChipText } from './cardViewModel.js';

const { classes } = inspector;
const WEIGHT_TIP_TEXT = 'workspaceInspector.basics.weightTip';
const popover = new FieldWeightPopover();

function updateChip(chip, row, weight, text)
{
    chip.textContent = weight;
    const tip = StudioText(WEIGHT_TIP_TEXT, { field: row.label, weight });
    chip.title = [tip, text].join(layout.line);
    chip.setAttribute(DomAttr.ariaLabel, chip.title);
}

function openEditor(chip, row, card)
{
    const preview = Feedback();
    preview.className = layout.classes.preview;
    const refresh = () =>
    {
        const entry = ShownWeightEntry(row.weight.key);
        if (entry)
        {
            const weight = WeightChipText(entry);
            const text = ContributionText(row, CardScoreSnapshot(card), weight);
            preview.textContent = text;
            updateChip(chip, row, weight, text);
        }
    };
    refresh();
    popover.Open(chip, row.weight.key, preview);
    const surface = preview.parentElement;
    surface?.addEventListener(DomEvent.Change, refresh);
    surface?.addEventListener(DomEvent.Click, refresh);
}

/** A field weight with the engine contribution for the current card. */
export function FieldWeightChip(row, card, snapshot)
{
    const chip = El(DomTag.Span, classes.weight);
    const text = ContributionText(row, snapshot, row.weight.text);
    updateChip(chip, row, row.weight.text, text);
    MakeActivatable(chip);
    chip.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        openEditor(chip, row, card);
    });
    return chip;
}
