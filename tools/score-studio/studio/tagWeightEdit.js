// Edits a tag's weight from its Active features row: the same weight the Weights view edits,
// staged the same way. Enter or leaving the box commits; Escape cancels.
import { state } from './studioState.js';
import { KeyName } from './kit/dom.js';
import {
    ApplyPendingWeights,
    ApplyWeightEdit,
    PendingWeightCount,
} from './weightStaging.js';
import { SetTagValue, TagValueOf } from './tagWeightRows.js';

const EDIT_SELECTOR = '[data-tag-weight]';
const NUMBER_TYPE = 'number';
const INPUT_CLASS = 'tag-weight-input';
const STEP_ANY = 'any';
const BLUR_EVENT = 'blur';
const KEYDOWN_EVENT = 'keydown';
const NEW_TAG_WEIGHT = 0;

function ensureTag(tag)
{
    state.scoring.tags[tag] ??= { weight: NEW_TAG_WEIGHT };
    return state.scoring.tags[tag];
}

/** Stages the weight like a Weights edit, and applies it at once when nothing else is staged. */
export function CommitTagWeight(tag, value)
{
    const nothingElseStaged = PendingWeightCount() === 0;
    ApplyWeightEdit(() =>
    {
        const scoring = state.scoring.tags;
        scoring[tag] ??= { weight: NEW_TAG_WEIGHT };
        SetTagValue(tag, value);
    });
    if (nothingElseStaged)
    {
        ApplyPendingWeights();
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
    const input = document.createElement('input');
    input.type = NUMBER_TYPE;
    input.step = STEP_ANY;
    input.className = INPUT_CLASS;
    input.value = TagValueOf(ensureTag(tag));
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
            return;
        }
        holder.innerHTML = original;
    };
    input.addEventListener(BLUR_EVENT, () => finish(true));
    input.addEventListener(KEYDOWN_EVENT, keyEvent =>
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
