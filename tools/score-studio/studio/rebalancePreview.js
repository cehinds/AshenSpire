// The rebalance preview: before and after faces for a staged candidate, scored without touching
// the live cards, the commit hook that drops stale rank pins, and the status-effect choices.
import {
    CombatPower,
    RankOf,
    ScoreCard,
} from '../../../src/model/combatPower.js';
import { ScoreGeneratedItem } from '../../../src/model/itemGenerator.js';
import { ProjectCardMechanicalValues } from '../../../src/model/cardMechanicalProjection.js';
import { WithoutRankPin } from '../weightsStaging.js';
import { FocusedEffectOptions } from '../focusedRebalance.js';
import { state } from './studioState.js';
import {
    Clone,
    studioCardOverrides,
    studioRegistries,
} from './studioCore.js';
import { CardDefToFace, RefContextFor } from './cardModel.js';
import { RenderCardWithLayers } from './cardFace.js';
import { PrepareCardEdit } from './cardEdit.js';
import { RenderItemCardPreview } from './itemsGallery.js';
import { TextGroup } from './kit/text.js';
import { CardStanceChoices } from './stanceTags.js';
import {
    IsRiderEffectActiveInStudio,
    IsStatusActiveInStudio,
    IsTagActiveInStudio,
} from './activeTags.js';
import previewConfig from './rebalancePreview.json' with { type: 'json' };

const ITEMS_TARGET = previewConfig.targets.items;
const CARDS_TARGET = previewConfig.targets.cards;
const PREVIEW_LEVEL = previewConfig.previewLevel;
const EFFECT_OPTIONS_ID = previewConfig.ids.effectOptions;
const STATUS_OPTIONS_ID = previewConfig.ids.statusOptions;
const STANCE_OPTIONS_ID = previewConfig.ids.stanceOptions;
const STATUS_KIND = previewConfig.statusKind;
const dom = previewConfig.dom;
const statusText = TextGroup(previewConfig.statusTextGroup);

// Staged candidates share the authored art ID but never become the live card.
export function WithRebalancePreviewRegistry(action)
{
    const savedOverrides = new Map(studioCardOverrides);
    try
    {
        return action();
    }
    finally
    {
        studioCardOverrides.clear();
        for (const [id, definition] of savedOverrides)
        {
            studioCardOverrides.set(id, definition);
        }
    }
}

function renderItemPreview(before, after, beforeElement, afterElement)
{
    RenderItemCardPreview(before, beforeElement, PREVIEW_LEVEL, { preferEntry: true });
    RenderItemCardPreview(after, afterElement, PREVIEW_LEVEL, { preferEntry: true });
    return {
        before: ScoreGeneratedItem(before, state.scoring, state.itemRules),
        after: ScoreGeneratedItem(after, state.scoring, state.itemRules),
    };
}

function scoreCandidate(definition)
{
    const face = CardDefToFace(definition, state.scoring);
    const result = ScoreCard(face, state.scoring);
    const cp = CombatPower(result.raw, face.rarity, state.scoring);
    const mechanics = ProjectCardMechanicalValues(definition, {
        registries: studioRegistries,
        rules: RefContextFor(definition).run,
    });
    return {
        raw: result.raw,
        cp,
        rank: RankOf(cp, state.scoring),
        rarity: face.rarity,
        parts: result.parts,
        face,
        projectedEffects: mechanics.card.effects,
        faceTokens: mechanics.tokens,
        effectValues: mechanics.values,
        tokenBindings: mechanics.bindings,
    };
}

function renderCardPreview(before, after, beforeElement, afterElement)
{
    const beforeScore = scoreCandidate(before);
    const afterScore = scoreCandidate(after);
    RenderCardWithLayers(before, beforeElement, beforeScore);
    RenderCardWithLayers(after, afterElement, afterScore);
    return {
        before: beforeScore,
        after: afterScore,
    };
}

export function RenderRebalancePreview({ target, original, candidate, beforeElement, afterElement })
{
    if (!original)
    {
        beforeElement.replaceChildren();
        afterElement.replaceChildren();
        return null;
    }
    return WithRebalancePreviewRegistry(() =>
    {
        const before = Clone(original);
        const after = Clone(candidate || original);
        if (target === ITEMS_TARGET)
        {
            return renderItemPreview(before, after, beforeElement, afterElement);
        }
        return renderCardPreview(before, after, beforeElement, afterElement);
    });
}

function dropOverridePin(id)
{
    if (!state.scoring.overrides?.[id])
    {
        return;
    }
    const remaining = WithoutRankPin(state.scoring.overrides[id]);
    if (remaining)
    {
        state.scoring.overrides[id] = remaining;
    }
    else
    {
        delete state.scoring.overrides[id];
    }
}

function dropEntryPin(entry)
{
    if (!entry.scoringOverride)
    {
        return;
    }
    const remaining = WithoutRankPin(entry.scoringOverride);
    if (remaining)
    {
        entry.scoringOverride = remaining;
    }
    else
    {
        delete entry.scoringOverride;
    }
}

// The staged session has already taken its undo snapshot before this commit hook.
export function PrepareRebalanceCommit(entry, target = CARDS_TARGET)
{
    const id = target === ITEMS_TARGET
        ? entry.key
        : entry.id;
    dropOverridePin(id);
    dropEntryPin(entry);
    if (target === CARDS_TARGET)
    {
        PrepareCardEdit(entry);
    }
}

function createStatusGroup(effects)
{
    const heading = document.createElement(dom.paragraphTag);
    heading.className = dom.mutedClass;
    heading.textContent = statusText.heading();
    const statuses = document.createElement(dom.divTag);
    statuses.id = STATUS_OPTIONS_ID;
    statuses.className = dom.choicesClass;
    statuses.setAttribute(dom.roleAttribute, dom.groupRole);
    statuses.setAttribute(dom.ariaLabel, statusText.groupLabel());
    effects.append(heading, statuses);
    return statuses;
}

function statusChoice(option, checked)
{
    const label = document.createElement(dom.labelTag);
    label.className = dom.checkClass;
    const input = document.createElement(dom.inputTag);
    input.type = dom.checkboxType;
    input.dataset.rebalEffect = '';
    input.value = option.id;
    input.checked = checked.has(option.id);
    label.append(input, document.createTextNode(`${dom.labelSpace}${option.label}`));
    return label;
}

export function PopulateRebalanceStatusOptions()
{
    const effects = document.getElementById(EFFECT_OPTIONS_ID);
    if (!effects)
    {
        return;
    }
    const statuses = document.getElementById(STATUS_OPTIONS_ID) || createStatusGroup(effects);
    const checkedInputs = [...statuses.querySelectorAll(dom.checkedSelector)];
    const checked = new Set(checkedInputs.map(input => input.value));
    statuses.replaceChildren();
    const statusOptions = FocusedEffectOptions(state.scoring)
        .filter(row => row.kind === STATUS_KIND && IsStatusActiveInStudio(row.status || row.id.replace(/^status:/, '')));
    for (const option of statusOptions)
    {
        statuses.append(statusChoice(option, checked));
    }
}

/** Shows or hides the Rebalance modal's base effect checkboxes based on live active tags. */
export function PopulateRebalanceEffectOptions()
{
    const effects = document.getElementById(EFFECT_OPTIONS_ID);
    if (!effects)
    {
        return;
    }
    for (const input of effects.querySelectorAll('input[data-rebal-effect]'))
    {
        const value = input.value || '';
        if (value.startsWith('status:'))
        {
            continue;
        }
        const active = IsRiderEffectActiveInStudio(value);
        const label = input.closest(dom.labelTag);
        if (label)
        {
            label.hidden = !active;
        }
        if (!active)
        {
            input.checked = false;
        }
    }
}

function stanceChoice(option, checked)
{
    const label = document.createElement(dom.labelTag);
    label.className = dom.checkClass;
    const input = document.createElement(dom.inputTag);
    input.type = dom.checkboxType;
    input.dataset.rebalStance = '';
    input.value = option.value;
    input.checked = checked.has(option.value);
    label.append(input, document.createTextNode(`${dom.labelSpace}${option.label}`));
    return label;
}

/** Rebuilds the Rebalance modal's Stances checkboxes from the live approved stance list & active tags. */
export function PopulateRebalanceStanceOptions(choices = CardStanceChoices())
{
    const stances = document.getElementById(STANCE_OPTIONS_ID);
    if (!stances)
    {
        return;
    }
    const checkedInputs = [...stances.querySelectorAll(dom.checkedSelector)]
        .filter(input => input.checked);
    const checked = new Set(checkedInputs.map(input => input.value));
    stances.replaceChildren();
    const activeChoices = choices.filter(option => !option.tag || IsTagActiveInStudio(option.tag));
    for (const option of activeChoices)
    {
        stances.append(stanceChoice(option, checked));
    }
}
