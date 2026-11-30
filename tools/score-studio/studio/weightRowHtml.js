// One weight row's markup: its label, its sentence with the number box, and its controls.
import { weightSentence } from '../weightExamples.js';
import { EscapeHtml, SafeNum } from './studioCore.js';
import { FeatureTitleText, InfoButtonHtml } from './featureText.js';
import { StudioText } from '../studioText.js';

const ControlText = Object.freeze({
    multTitle: 'weightsTab.rowControls.multTitle',
    multLabel: 'weightsTab.rowControls.multLabel',
    multAria: 'weightsTab.rowControls.multAria',
    surchargeTitle: 'weightsTab.rowControls.surchargeTitle',
    surchargeLabel: 'weightsTab.rowControls.surchargeLabel',
    surchargeAria: 'weightsTab.rowControls.surchargeAria',
    perAria: 'weightsTab.rowControls.perAria',
    pointsAria: 'weightsTab.rowControls.pointsAria',
    reset: 'weightsTab.rowControls.reset',
    resetPer: 'weightsTab.rowControls.resetPer',
    resetAria: 'weightsTab.rowControls.resetAria',
    resetGlyph: 'weightsTab.rowControls.resetGlyph',
});
const SentencePart = Object.freeze({
    before: 'before',
    mid: 'mid',
    after: 'after',
});
const STUB_PER = 1;
const COST_PER_TITLE_TEXT = 'weightsTab.rowControls.costPerTitle';
const CHECKED_ATTRIBUTE = 'checked';
const SELECTED_ATTRIBUTE = 'selected';
const ROW_CLASS = 'weight-row';
const HAS_PER_CLASS = ' has-per';
const HAS_PER_BOX_CLASS = ' has-per-box';
const COMPACT_CLASS = ' is-compact';
const SENTENCE_OPEN_HTML = '<span class="weight-sentence">';
const SENTENCE_CLOSE_HTML = '</span>';
const EXAMPLE_HTML = '<div class="weight-example"></div>';

// One control text, filled with the row's label and escaped for the markup.
function controlHtml(key, tokens)
{
    return EscapeHtml(StudioText(key, tokens));
}

function checkedAttribute(on)
{
    return on
        ? CHECKED_ATTRIBUTE
        : '';
}

// The multiply switch of category, keyword and multiplier-tag rows: off adds flat, on multiplies.
function multControlHtml(entry)
{
    if (!entry.mult)
    {
        return '';
    }
    const label = controlHtml(ControlText.multAria, { label: entry.label });
    const title = controlHtml(ControlText.multTitle);
    return `<label class="weight-per-label weight-mult-label" title="${title}">`
        + `<input type="checkbox" class="weight-mult" ${checkedAttribute(entry.mult.value)} `
        + `aria-label="${label}" /></label>`;
}

// "surcharge" switch for upgrade tags, keywords, categories, weighted tags and multi-effect bonus:
// off disables the CP surcharge (0 pts).
function surchargeControlHtml(entry)
{
    if (!entry.surcharge)
    {
        return '';
    }
    const label = controlHtml(ControlText.surchargeAria, { label: entry.label });
    const title = controlHtml(ControlText.surchargeTitle);
    return `<label class="weight-per-label weight-surcharge-label" title="${title}">`
        + `<input type="checkbox" class="weight-surcharge" `
        + `${checkedAttribute(entry.surcharge.value)} aria-label="${label}" /></label>`;
}

// Rows with no per amount show the default 1 as a disabled box, so the columns line up.
function perStubHtml(entry)
{
    const label = controlHtml(ControlText.perAria, { label: entry.label });
    const value = EscapeHtml(entry.perFixed ?? STUB_PER);
    const title = entry.perFixed === undefined
        ? ''
        : `title="${controlHtml(COST_PER_TITLE_TEXT)}"`;
    return `<label class="weight-per-label weight-per-stub" ${title}><input type="number" disabled `
        + `tabindex="-1" value="${value}" aria-label="${label}" /></label>`;
}

function perOptionHtml(option, selected)
{
    const selectedAttribute = option === selected
        ? SELECTED_ATTRIBUTE
        : '';
    const value = EscapeHtml(option);
    return `<option value="${value}" ${selectedAttribute}>${value}</option>`;
}

// The per box for effects (a whole number from 1) or the per select for damage-type tags.
function perControlHtml(entry)
{
    if (!entry.per)
    {
        return '';
    }
    const label = controlHtml(ControlText.perAria, { label: entry.label });
    if (entry.per.options)
    {
        const options = [...new Set([
            ...entry.per.options,
            entry.per.value,
        ])];
        const optionHtml = options.map((option) => perOptionHtml(option, entry.per.value));
        const optionsHtml = optionHtml.join('');
        return `<label class="weight-per-label"><select class="weight-per" aria-label="${label}">`
            + `${optionsHtml}</select></label>`;
    }
    const value = EscapeHtml(SafeNum(entry.per.value, 1));
    return `<label class="weight-per-label"><input type="number" class="weight-per" min="1" `
        + `step="1" value="${value}" aria-label="${label}" /></label>`;
}

function labelHtml(entry, info)
{
    if (!info)
    {
        return `<span>${EscapeHtml(entry.label)}</span>`;
    }
    const title = EscapeHtml(FeatureTitleText(info));
    return `<span class="feature-label" title="${title}">`
        + `${EscapeHtml(entry.label)} ${InfoButtonHtml()}</span>`;
}

function wordsHtml(part, text)
{
    return `<span class="weight-words" data-part="${part}">${EscapeHtml(text)}</span>`;
}

function resetTitleFor(
    entry,
    baseNum,
    numVal,
)
{
    const value = baseNum ?? numVal;
    if (!entry.per)
    {
        return StudioText(ControlText.reset, { value });
    }
    return StudioText(ControlText.resetPer, {
        value,
        per: entry.per.base ?? entry.per.value,
    });
}

function weightBoxHtml(entry, numVal)
{
    const label = controlHtml(ControlText.pointsAria, { label: entry.label });
    return `<input type="number" class="weight-input" `
        + `step="${EscapeHtml(SafeNum(entry.step, 1))}" value="${EscapeHtml(numVal)}" `
        + `aria-label="${label}" />`;
}

function resetButtonHtml(
    entry,
    baseNum,
    numVal,
)
{
    const resetTitle = resetTitleFor(
        entry,
        baseNum,
        numVal,
    );
    const resetAria = controlHtml(ControlText.resetAria, {
        label: entry.label,
        title: resetTitle,
    });
    return `<button type="button" class="weight-reset-btn" `
        + `title="${EscapeHtml(resetTitle)}" `
        + `aria-label="${resetAria}">${controlHtml(ControlText.resetGlyph)}</button>`;
}

// The row reads as a sentence: "[1] pts per [3] damage", with a worked example under it.
export function WeightRowHtml(
    group,
    entry,
    {
        info,
        baseNum,
        numVal,
        compact,
        scoring,
    },
)
{
    const words = weightSentence(
        group.key,
        entry.id,
        scoring,
        entry.label,
    );
    const example = compact
        ? ''
        : EXAMPLE_HTML;
    return [
        labelHtml(entry, info),
        SENTENCE_OPEN_HTML,
        wordsHtml(SentencePart.before, words.before),
        weightBoxHtml(entry, numVal),
        wordsHtml(SentencePart.mid, words.mid),
        perControlHtml(entry) || perStub(entry, compact),
        wordsHtml(SentencePart.after, words.after),
        multControlHtml(entry),
        surchargeControlHtml(entry),
        resetButtonHtml(
            entry,
            baseNum,
            numVal,
        ),
        SENTENCE_CLOSE_HTML,
        example,
    ].join('');
}

function perStub(entry, compact)
{
    return compact
        ? ''
        : perStubHtml(entry);
}

export function RowClassName(entry, compact)
{
    const hasPer = entry.per || entry.mult || entry.surcharge
        ? HAS_PER_CLASS
        : '';
    const compactClass = compact
        ? COMPACT_CLASS
        : '';
    const perBox = entry.per
        ? HAS_PER_BOX_CLASS
        : '';
    return ROW_CLASS + hasPer + perBox + compactClass;
}
