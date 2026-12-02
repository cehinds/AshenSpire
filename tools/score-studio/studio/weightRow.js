// One weight row's behaviour: its live worked example, its staged and modified marks.
// Its edits are staged through ApplyWeightEdit, and its twin rows are kept in sync.
import { ScoreCard } from '../../../src/model/combatPower.js';
import { weightExample, weightSentence } from '../weightExamples.js';
import { state } from './studioState.js';
import { Clone, SafeNum } from './studioCore.js';
import { DescribeFeature, InfoLineHtml } from './featureText.js';
import { CardDefToFace } from './cardModel.js';
import { SelectedCardDef } from './cardEdit.js';
import {
    BuildWeightGroups,
    COUNT_RULE_FALLBACKS,
    WeightEntryIn,
    WeightGroup,
    WeightKey,
} from './weightRows.js';
import {
    ApplyWeightEdit,
    ShownScoring,
    StagedScoring,
    WithScoring,
} from './weightStaging.js';
import { RowClassName, WeightRowHtml } from './weightRowHtml.js';
import { DecorateUsage } from './weightUsageUi.js';
import { StudioText } from '../studioText.js';

// Which feature kind each weight group's rows are, for their descriptions.
const WEIGHT_GROUP_KINDS = Object.freeze({
    [WeightGroup.costs]: 'cost',
    [WeightGroup.effects]: 'effect',
    [WeightGroup.statuses]: 'status',
    [WeightGroup.keywords]: 'keyword',
    [WeightGroup.tags]: 'tag',
});
// Costs, effects and statuses switch between flat and multiplier form (P x weight per unit).
const WEIGHT_FORM_GROUPS = new Set([
    WeightGroup.costs,
    WeightGroup.effects,
    WeightGroup.statuses,
]);
const PENDING_TITLE_TEXT = 'weightsTab.rowControls.pendingTitle';
const COMPACT_TITLE_TEXT = 'weightsTab.rowControls.compactTitle';
const RowSelector = Object.freeze({
    input: '.weight-input',
    per: '.weight-per',
    mult: '.weight-mult',
    surcharge: '.weight-surcharge',
    reset: '.weight-reset-btn',
    example: '.weight-example',
    words: '.weight-sentence > .weight-words',
    twins: '.weight-row[data-weight-key]',
});
const RowState = Object.freeze({
    modified: 'is-modified',
    pending: 'is-pending',
    surchargeOff: 'is-surcharge-off',
    clean: 'is-clean',
});
const ROW_ELEMENT = 'div';
const INFO_POSITION = 'beforeend';
const CHANGE_EVENT = 'change';
const INPUT_EVENT = 'input';
const CLICK_EVENT = 'click';
const TITLE_LINE_BREAK = '\n';
const RUN_OF_SPACES = /\s+/g;
const SINGLE_SPACE = ' ';

// A compact row (beside the card) leaves the description and worked example to the main list.
function rowInfo(
    group,
    entry,
    compact,
)
{
    const kind = WEIGHT_GROUP_KINDS[group.key];
    return kind && !compact
        ? DescribeFeature(kind, entry.id)
        : null;
}

// The row's shown value and its repo value (undefined when the repo has none).
function rowNumbers(entry)
{
    const baseNum = entry.base !== undefined
        ? SafeNum(entry.base, 0)
        : undefined;
    return {
        numVal: SafeNum(entry.val, 0),
        baseNum,
    };
}

function rowControls(row)
{
    return {
        input: row.querySelector(RowSelector.input),
        perInput: row.querySelector(RowSelector.per),
        multInput: row.querySelector(RowSelector.mult),
        surchargeInput: row.querySelector(RowSelector.surcharge),
        resetBtn: row.querySelector(RowSelector.reset),
        exampleEl: row.querySelector(RowSelector.example),
    };
}

// One row's elements and what it was drawn from, shared by its marking and edit helpers.
function createWeightRowView(
    group,
    entry,
    appliedGroups,
    compact,
)
{
    const { numVal, baseNum } = rowNumbers(entry);
    const info = rowInfo(
        group,
        entry,
        compact,
    );
    const row = rowElement(
        group,
        entry,
        {
            info,
            baseNum,
            numVal,
            compact,
        },
    );
    return {
        group,
        entry,
        applied: WeightEntryIn(
            appliedGroups,
            group.key,
            entry.id,
        ),
        baseNum,
        compact,
        info,
        row,
        ...rowControls(row),
    };
}

// Rows for the same weight (the main list and the one beside the card) share one weight key.
function rowElement(
    group,
    entry,
    rowOptions,
)
{
    const row = document.createElement(ROW_ELEMENT);
    row.className = RowClassName(entry, rowOptions.compact);
    row.dataset.weightKey = WeightKey(group.key, entry.id);
    row.innerHTML = WeightRowHtml(
        group,
        entry,
        {
            ...rowOptions,
            scoring: ShownScoring(),
        },
    );
    return row;
}

// The example follows the typed boxes: a copy of the shown config with the boxes' values set.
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

// Only a multiplier-form row reads the selected card's positive score.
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
    const countRule = groupKey === WeightGroup.rank && COUNT_RULE_FALLBACKS[id] !== undefined;
    if (countRule && scoring[id]?.multiplier === true)
    {
        return true;
    }
    return groupKey === WeightGroup.tags && scoring.tags?.[id]?.pMultiplier !== undefined;
}

// The selected card's name and positive score for multiplier examples, or null with no card.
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

// Compact rows beside the card keep only the value; the sentence and example show on hover.
function compactRowTitle(
    view,
    now,
    exampleText,
)
{
    const { entry, row } = view;
    const shownValue = row.querySelector(RowSelector.input)?.value ?? '';
    const sentence = StudioText(COMPACT_TITLE_TEXT, {
        label: entry.label,
        before: now.before,
        value: shownValue,
        mid: now.mid,
        after: now.after,
    })
        .replace(RUN_OF_SPACES, SINGLE_SPACE)
        .trim();
    return [
        sentence,
        exampleText,
    ].filter(Boolean).join(TITLE_LINE_BREAK);
}

function exampleCardFor(
    group,
    entry,
    scoring,
)
{
    const multiplierForm = isMultiplierForm(
        group.key,
        entry.id,
        scoring,
    );
    return multiplierForm
        ? exampleCard(scoring)
        : null;
}

function showSentence(row, now)
{
    for (const part of row.querySelectorAll(RowSelector.words))
    {
        part.textContent = now[part.dataset.part];
    }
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
    showSentence(row, now);
    const card = exampleCardFor(
        group,
        entry,
        scoring,
    );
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

// Staged edits update this row's marks in place, so focus and scroll stay put.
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
    row.classList.toggle(RowState.modified, modified);
    row.classList.toggle(RowState.pending, pending);
    row.classList.toggle(RowState.surchargeOff, Boolean(surchargeInput && !surchargeInput.checked));
    row.title = pending
        ? StudioText(PENDING_TITLE_TEXT)
        : '';
    resetBtn.classList.toggle(RowState.clean, !modified);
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
    for (const row of document.querySelectorAll(RowSelector.twins))
    {
        if (row !== source && row.dataset.weightKey === source.dataset.weightKey)
        {
            row.weightSync?.();
        }
    }
}

/** Redraws every row for one weight key from the stored value, after an edit made elsewhere. */
export function SyncWeightRows(weightKey)
{
    for (const row of document.querySelectorAll(RowSelector.twins))
    {
        if (row.dataset.weightKey === weightKey)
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
    input.addEventListener(CHANGE_EVENT, () =>
    {
        const value = Number(input.value);
        if (!Number.isFinite(value))
        {
            return;
        }
        stageRowEdit(view, () => entry.set(value));
    });
    perInput?.addEventListener(CHANGE_EVENT, () =>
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
    multInput?.addEventListener(CHANGE_EVENT, () =>
    {
        stageRowEdit(view, () => entry.mult.set(multInput.checked));
    });
    surchargeInput?.addEventListener(CHANGE_EVENT, () =>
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

// One weight row: label, number box, per, multiply and surcharge controls, reset and example.
// The main list and the rows beside the card share this code.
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
    input.addEventListener(INPUT_EVENT, () => showExample(view, typedScoring(view)));
    if (perInput && !entry.per.options)
    {
        perInput.addEventListener(INPUT_EVENT, () => showExample(view, typedScoring(view)));
    }
    row.weightSync = () => showStored(view);
    markRow(view);
    wireValueEdits(view);
    resetBtn.addEventListener(CLICK_EVENT, () => resetRow(view));
    if (!compact)
    {
        DecorateUsage(
            row,
            group,
            entry,
        );
    }
    if (info)
    {
        row.insertAdjacentHTML(INFO_POSITION, InfoLineHtml(info));
    }
    return row;
}
