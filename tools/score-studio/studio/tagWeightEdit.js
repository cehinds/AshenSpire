// Edits a tag's weight from its Active features row: the same weight the Weights view edits,
// staged the same way until Apply. Enter or leaving the box stages; Escape cancels.
import { state } from './studioState.js';
import { DomEvent, KeyName } from './kit/dom.js';
import {
    ApplyWeightEdit,
    ShownScoring,
} from './weightStaging.js';
import { SetTagValue, TagValueOf } from './tagWeightRows.js';
import { RenderWeights } from './weightsPanel.js';

const EDIT_SELECTOR = '[data-tag-weight]';
const NUMBER_TYPE = 'number';
const INPUT_CLASS = 'tag-weight-input';
const STEP_ANY = 'any';
const WEIGHTS_CONTAINER_ID = 'weights-container';
const NEW_TAG_WEIGHT = 0;

function currentTagEntry(tag)
{
    return ShownScoring().tags?.[tag] ?? { weight: NEW_TAG_WEIGHT };
}

function createWeightInput(tag)
{
    const input = document.createElement('input');
    input.type = NUMBER_TYPE;
    input.step = STEP_ANY;
    input.className = INPUT_CLASS;
    input.value = TagValueOf(currentTagEntry(tag));
    return input;
}

/** Stages the weight like a Weights edit; Apply makes it live across cards. */
export function CommitTagWeight(tag, value)
{
    ApplyWeightEdit(() =>
    {
        const scoring = state.scoring.tags;
        scoring[tag] ??= { weight: NEW_TAG_WEIGHT };
        SetTagValue(tag, value);
    });
    if (typeof document !== 'undefined' && document.getElementById(WEIGHTS_CONTAINER_ID))
    {
        RenderWeights({ shifts: false });
    }
}

/** Swaps the clicked chip for a number box holding the tag's weight. */
export function StartTagWeightEdit(event)
{
    const holder = event.target.closest(EDIT_SELECTOR);
    if (!holder || holder.querySelector(`.${INPUT_CLASS}`))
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
