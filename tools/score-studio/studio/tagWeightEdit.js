// Edits a tag's weight from its Active features row: the same weight the Weights view edits,
// staged the same way until Apply. Enter or leaving the box stages; Escape cancels.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { StudioText } from '../studioText.js';
import { EscapeHtml } from './studioCore.js';
import { state } from './studioState.js';
import { DomEvent, KeyName } from './kit/dom.js';
import {
    ApplyWeightEdit,
    ShownScoring,
} from './weightStaging.js';
import { SetTagValue, TagValueOf } from './tagWeightRows.js';
import { RenderWeights } from './weightsPanel.js';
import config from './tagWeightEdit.json' with { type: 'json' };

const {
    chipClass,
    chipTemplate,
    chipTipKey,
    defaultWeight,
    inputClass,
    inputSelector,
    inputTag,
    inputType,
    selector,
    step,
    weightsContainerId,
} = config;

function currentTagEntry(tag)
{
    return ShownScoring().tags?.[tag] ?? { weight: defaultWeight };
}

function createWeightInput(tag)
{
    const input = document.createElement(inputTag);
    input.type = inputType;
    input.step = step;
    input.className = inputClass;
    input.value = TagValueOf(currentTagEntry(tag));
    return input;
}

/** Wraps a tag's CP chip HTML in the clickable weight-editor trigger span. */
export function WrapTagWeightChipHtml(tag, chip)
{
    return FillTemplate(chipTemplate, {
        className: chipClass,
        tag: EscapeHtml(tag),
        tip: EscapeHtml(StudioText(chipTipKey)),
        chip,
    });
}

/** Stages the weight like a Weights edit; Apply makes it live across cards. */
export function CommitTagWeight(tag, value)
{
    ApplyWeightEdit(() =>
    {
        const scoring = state.scoring.tags;
        scoring[tag] ??= { weight: defaultWeight };
        SetTagValue(tag, value);
    });
    if (globalThis.document?.getElementById(weightsContainerId))
    {
        RenderWeights({ shifts: false });
    }
}

/** Swaps the clicked chip for a number box holding the tag's weight. */
export function StartTagWeightEdit(event)
{
    const holder = event.target.closest(selector);
    if (!holder || holder.querySelector(inputSelector))
    {
        return;
    }
    const tag = holder.dataset.tagWeight;
    const original = holder.innerHTML;
    const input = createWeightInput(tag);
    holder.replaceChildren(input);
    input.focus();
    input.select();
    let finished = false;
    const finish = commit =>
    {
        if (finished)
        {
            return;
        }
        finished = true;
        const value = Number(input.value);
        if (commit && Number.isFinite(value))
        {
            CommitTagWeight(tag, value);
        }
        holder.innerHTML = original;
    };
    input.addEventListener(DomEvent.Blur, () => finish(true));
    input.addEventListener(DomEvent.KeyDown, keyEvent =>
    {
        if (keyEvent.key === KeyName.Enter)
        {
            finish(true);
        }
        else if (keyEvent.key === KeyName.Escape)
        {
            finish(false);
        }
    });
}
