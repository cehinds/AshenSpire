// One weight row's behaviour: its worked example as the boxes are typed in, its staged and
// modified marks, its edits staged through ApplyWeightEdit, and its twin rows kept in sync.
import { ScoreCard } from '../../../src/model/combatPower.js';
import { weightExample, weightSentence } from '../weightExamples.js';
import { state } from './studioState.js';
import { Clone, SafeNum } from './studioCore.js';
import { DescribeFeature, InfoLineHtml } from './featureText.js';
import { CardDefToFace } from './cardModel.js';
import { SelectedCardDef } from './cardEdit.js';
import { BuildWeightGroups, COUNT_RULE_FALLBACKS, WeightEntryIn } from './weightRows.js';
import { ApplyWeightEdit, ShownScoring, StagedScoring, WithScoring } from './weightStaging.js';
import { RowClassName, WeightRowHtml } from './weightRowHtml.js';
import { StudioText } from '../studioText.js';

// Which feature kind each weight group's rows are, for their descriptions.
const WEIGHT_GROUP_KINDS = Object.freeze({
    costs: 'cost',
    effects: 'effect',
    statuses: 'status',
    keywords: 'keyword',
    tags: 'tag',
});
// Costs, effects and statuses switch between flat and multiplier form (P x weight per unit).
const WEIGHT_FORM_GROUPS = new Set([
    'costs',
    'effects',
    'statuses',
]);
const PENDING_TITLE_TEXT = 'weightsTab.rowControls.pendingTitle';
const COMPACT_TITLE_TEXT = 'weightsTab.rowControls.compactTitle';

// One row's elements and what it was drawn from, shared by its marking and edit helpers.
function createWeightRowView(
    group,
    entry,
    appliedGroups,
    compact,
)
{
    const numVal = SafeNum(entry.val, 0);
    const baseNum = entry.base !== undefined
        ? SafeNum(entry.base, 0)
        : undefined;
    const applied = WeightEntryIn(
        appliedGroups,
        group.key,
        entry.id,
    );
    const row = document.createElement('div');
    row.className = RowClassName(entry, compact);
    // Rows for the same weight (the main list and the one beside the card) share this key.
    row.dataset.weightKey = `${group.key}:${entry.id}`;
    const kind = WEIGHT_GROUP_KINDS[group.key];
    // A compact row (beside the card) leaves the description and worked example to the main list.
    const info = kind && !compact
        ? DescribeFeature(kind, entry.id)
        : null;
    row.innerHTML = WeightRowHtml(
        group,
        entry,
        {
            info,
            baseNum,
            numVal,
            compact,
            scoring: ShownScoring(),
        },
    );
    return {
        group,
        entry,
        applied,
        baseNum,
        compact,
        info,
        row,
        input: row.querySelector('.weight-input'),
        perInput: row.querySelector('.weight-per'),
        multInput: row.querySelector('.weight-mult'),
        surchargeInput: row.querySelector('.weight-surcharge'),
        resetBtn: row.querySelector('.weight-reset-btn'),
        exampleEl: row.querySelector('.weight-example'),
    };
}

// The example follows the boxes as they are typed in: a copy of the shown config with the boxes'
// values set.
function typedScoring(view)
{
    const {
        entry,
        input,
        perInput,
        surchargeInput,
    } = view;
    const typed = Clone(ShownScoring());
    WithScoring(typed, () =>
    {
        const value = Number(input.value);
        if (input.value !== '' && Number.isFinite(value))
        {
            entry.set(value);
        }
        if (entry.per && perInput && !entry.per.options)
        {
            const per = Math.round(Number(perInput.value));
            if (Number.isFinite(per) && per >= 1)
            {
                entry.per.set(per);
            }
        }
        if (entry.surcharge && surchargeInput)
        {
            entry.surcharge.set(surchargeInput.checked);
        }
    });
    return typed;
}

// Only a multiplier-form cost, effect, status, multi-effect bonus or tag reads the selected card's
// positive score.
function isMultiplierForm(
    groupKey,
    id,
    scoring,
)
{
    if (WEIGHT_FORM_GROUPS.has(groupKey))
    {
        return scoring[groupKey]?.[id]?.multiplier === true;
    }
    const countRule = groupKey === 'rank' && COUNT_RULE_FALLBACKS[id] !== undefined;
    if (countRule && scoring[id]?.multiplier === true)
    {
        return true;
    }
    return groupKey === 'tags' && scoring.tags?.[id]?.pMultiplier !== undefined;
}

// The selected card's name and positive score, for the multiplier-form examples; null with no card
// selected.
function exampleCard(scoringRef)
{
    const def = SelectedCardDef();
    if (!def)
    {
        return null;
    }
    try
    {
        return {
            name: def.name || def.id,
            positive: ScoreCard(CardDefToFace(def, scoringRef), scoringRef).positive,
        };
    }
    catch
    {
        return null;
    }
}

// Compact rows beside the card keep only the value on the line; the sentence and example are on
// hover.
function compactRowTitle(
    view,
    now,
    exampleText,
)
{
    const { entry, row } = view;
    const shownValue = row.querySelector('.weight-input')?.value ?? '';
    const sentence = StudioText(COMPACT_TITLE_TEXT, {
        label: entry.label,
        before: now.before,
        value: shownValue,
        mid: now.mid,
        after: now.after,
    })
        .replace(/\s+/g, ' ')
        .trim();
    return [
        sentence,
        exampleText,
    ].filter(Boolean).join('\n');
}

function showExample(view, scoring = ShownScoring())
{
    const {
        group,
        entry,
        row,
        exampleEl,
    } = view;
    const now = weightSentence(
        group.key,
        entry.id,
        scoring,
        entry.label,
    );
    for (const part of row.querySelectorAll('.weight-sentence > .weight-words'))
    {
        part.textContent = now[part.dataset.part];
    }
    const card = isMultiplierForm(
            group.key,
            entry.id,
            scoring,
        )
        ? exampleCard(scoring)
        : null;
    const exampleText = weightExample(
        group.key,
        entry.id,
        scoring,
        entry.label,
        card,
    );
    if (exampleEl)
    {
        exampleEl.textContent = exampleText;
    }
    if (view.compact)
    {
        row.firstElementChild.title = compactRowTitle(
            view,
            now,
            exampleText,
        );
    }
}

function perNow(view)
{
    return view.entry.per.options
        ? view.perInput.value
        : Number(view.perInput.value);
}

function perDiffers(view, other)
{
    return Boolean(view.entry.per) && other !== undefined && perNow(view) !== other;
}

function multDiffers(view, other)
{
    return Boolean(view.multInput) && other !== undefined && view.multInput.checked !== other;
}

function surchargeDiffers(view, other)
{
    const { surchargeInput } = view;
    return Boolean(surchargeInput) && other !== undefined && surchargeInput.checked !== other;
}

// Whether the row's controls differ from one copy of its entry (the repo's or the applied one).
function controlsDiffer(
    view,
    per,
    mult,
    surcharge,
)
{
    return perDiffers(view, per) || multDiffers(view, mult) || surchargeDiffers(view, surcharge);
}

// Staged edits update this row's marks in place, so focus and scroll stay where the owner left
// them.
function markRow(view)
{
    const {
        entry,
        applied,
        baseNum,
        row,
        input,
        surchargeInput,
        resetBtn,
    } = view;
    const value = Number(input.value);
    const modified = (baseNum !== undefined && value !== baseNum)
        || controlsDiffer(
            view,
            entry.per?.base,
            entry.mult?.base,
            entry.surcharge?.base,
        );
    const pending = !applied
        || value !== SafeNum(applied.val, 0)
        || controlsDiffer(
            view,
            applied.per?.value,
            applied.mult?.value,
            applied.surcharge?.value,
        );
    row.classList.toggle('is-modified', modified);
    row.classList.toggle('is-pending', pending);
    row.classList.toggle('is-surcharge-off', Boolean(surchargeInput && !surchargeInput.checked));
    row.title = pending
        ? StudioText(PENDING_TITLE_TEXT)
        : '';
    resetBtn.classList.toggle('is-clean', !modified);
}

// After an edit the row shows what its setter stored (Band Width 0 is stored as 1), then re-marks.
function showStored(view)
{
    const {
        group,
        entry,
        input,
        perInput,
        multInput,
        surchargeInput,
    } = view;
    const shownGroups = WithScoring(StagedScoring() || state.scoring, BuildWeightGroups);
    const stored = WeightEntryIn(
        shownGroups,
        group.key,
        entry.id,
    );
    if (stored)
    {
        input.value = String(SafeNum(stored.val, 0));
        input.step = String(SafeNum(stored.step, 1));
    }
    if (stored?.per && perInput)
    {
        perInput.value = String(stored.per.value);
    }
    if (stored?.mult && multInput)
    {
        multInput.checked = stored.mult.value;
    }
    if (stored?.surcharge && surchargeInput)
    {
        surchargeInput.checked = stored.surcharge.value;
    }
    markRow(view);
    showExample(view);
}

// After an edit in one row, every other row for the same weight shows the stored value too.
function syncWeightTwins(source)
{
    for (const row of document.querySelectorAll('.weight-row[data-weight-key]'))
    {
        if (row !== source && row.dataset.weightKey === source.dataset.weightKey)
        {
            row.weightSync?.();
        }
    }
}

function afterEdit(view)
{
    showStored(view);
    syncWeightTwins(view.row);
}

function stageRowEdit(view, apply)
{
    ApplyWeightEdit(apply);
    afterEdit(view);
}

function wireValueEdits(view)
{
    const {
        entry,
        input,
        perInput,
        multInput,
        surchargeInput,
    } = view;
    input.addEventListener('change', () =>
    {
        const value = Number(input.value);
        if (!Number.isFinite(value))
        {
            return;
        }
        stageRowEdit(view, () => entry.set(value));
    });
    perInput?.addEventListener('change', () =>
    {
        const next = entry.per.options
            ? perInput.value
            : Math.max(1, Math.round(Number(perInput.value)));
        if (!entry.per.options && !Number.isFinite(next))
        {
            return;
        }
        stageRowEdit(view, () => entry.per.set(next));
    });
    multInput?.addEventListener('change', () =>
    {
        stageRowEdit(view, () => entry.mult.set(multInput.checked));
    });
    surchargeInput?.addEventListener('change', () =>
    {
        stageRowEdit(view, () => entry.surcharge.set(surchargeInput.checked));
    });
}

function resetRow(view)
{
    const { entry, baseNum } = view;
    const perChanged = controlsDiffer(
        view,
        entry.per?.base,
        entry.mult?.base,
        entry.surcharge?.base,
    );
    if (baseNum === undefined && !perChanged)
    {
        return;
    }
    // Read the row's live controls: staged edits do not redraw it, so entry values can be stale.
    const resetMult = multDiffers(view, entry.mult?.base);
    const resetPer = perDiffers(view, entry.per?.base);
    const resetSurcharge = surchargeDiffers(view, entry.surcharge?.base);
    stageRowEdit(view, () =>
    {
        if (resetMult)
        {
            entry.mult.set(entry.mult.base);
        }
        if (resetSurcharge)
        {
            entry.surcharge.set(entry.surcharge.base);
        }
        if (baseNum !== undefined)
        {
            entry.set(baseNum);
        }
        if (resetPer)
        {
            entry.per.set(entry.per.base);
        }
    });
}

// One weight row: label, the number box and its per / multiply / surcharge controls, reset and a
// worked example. The main list and the rows beside the card share this code.
export function BuildWeightRow(
    group,
    entry,
    appliedGroups,
    { compact = false } = {},
)
{
    const view = createWeightRowView(
        group,
        entry,
        appliedGroups,
        compact,
    );
    const {
        row,
        input,
        perInput,
        resetBtn,
        info,
    } = view;
    showExample(view);
    input.addEventListener('input', () => showExample(view, typedScoring(view)));
    if (perInput && !entry.per.options)
    {
        perInput.addEventListener('input', () => showExample(view, typedScoring(view)));
    }
    row.weightSync = () => showStored(view);
    markRow(view);
    wireValueEdits(view);
    resetBtn.addEventListener('click', () => resetRow(view));
    if (info)
    {
        row.insertAdjacentHTML('beforeend', InfoLineHtml(info));
    }
    return row;
}
