// The weight chip beside a Card basics value: the signed number the Weights view holds for it.
// A click opens Studio's weight popover; while it is open the chip follows each edit.
import layout from '../config/propertyLayout.json' with { type: 'json' };
import polish from './propertyBar.json' with { type: 'json' };
import { FormatScore } from '../../inspectorScore.js';
import { CardScoreSnapshot, ContributionText, FieldContribution } from './fieldContribution.js';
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

function updateChip(
    chip,
    row,
    weight,
    snapshot,
)
{
    const text = ContributionText(
        row,
        snapshot,
        weight,
    );
    const { value, per } = FieldContribution(row, snapshot);
    const rate = per > 1
        ? [weight, per].join(polish.slash)
        : weight;
    const total = FormatScore(value);
    chip.classList.add(polish.classes.chip);
    chip.replaceChildren(
        El(
            DomTag.Span,
            polish.classes.unit,
            rate,
        ),
        El(
            DomTag.Strong,
            polish.classes.point,
            total,
        ),
    );
    const tip = StudioText(WEIGHT_TIP_TEXT, { field: row.label, weight });
    chip.title = [tip, text].join(layout.line);
    chip.setAttribute(DomAttr.ariaLabel, chip.title);
    return text;
}

function openEditor(
    chip,
    row,
    card,
)
{
    const preview = Feedback();
    preview.className = layout.classes.preview;
    const refresh = () =>
    {
        const entry = ShownWeightEntry(row.weight.key);
        if (entry)
        {
            const weight = WeightChipText(entry);
            const snapshot = CardScoreSnapshot(card);
            preview.textContent = updateChip(
                chip,
                row,
                weight,
                snapshot,
            );
            UpdateScoreSummary(chip.closest(polish.selectors.props), snapshot);
        }
    };
    refresh();
    popover.Open(
        chip,
        row.weight.key,
        preview,
    );
    const surface = preview.parentElement;
    surface?.addEventListener(DomEvent.Change, refresh);
    surface?.addEventListener(DomEvent.Click, refresh);
}

/**
 * Refresh the score and rank after the user stages a change to a weight.
 * @param {HTMLElement} body Inspector content.
 * @param {object} snapshot Calculated score from the active or staged scoring model.
 */
export function UpdateScoreSummary(body, snapshot)
{
    const summary = body?.parentElement?.querySelector(polish.selectors.summary);
    if (summary)
    {
        const {
            words,
            space,
            separator,
        } = polish;
        const { cp, rank } = snapshot.scored;
        const value = [[words.score, cp].join(space), [words.rank, rank].join(space)];
        if (snapshot.pending)
        {
            value.unshift(words.pending);
        }
        summary.textContent = value.join(separator);
        summary.classList.toggle(polish.classes.pending, snapshot.pending);
    }
}

/**
 * A field weight with the engine contribution for the current card.
 * @param {object} row Property definition.
 * @param {object} card Card being inspected.
 * @param {object} snapshot Scored card and active settings.
 * @returns {HTMLElement} Interactive weight and contribution.
 */
export function FieldWeightChip(
    row,
    card,
    snapshot,
)
{
    const chip = El(DomTag.Span, classes.weight);
    updateChip(
        chip,
        row,
        row.weight.text,
        snapshot,
    );
    MakeActivatable(chip);
    chip.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        openEditor(
            chip,
            row,
            card,
        );
    });
    return chip;
}
