// One weight row's markup: its label, the sentence with the number box, and the per, multiply,
// surcharge and reset controls.
import { weightSentence } from '../weightExamples.js';
import { EscapeHtml, SafeNum } from './studioCore.js';
import { FeatureTitleText, InfoButtonHtml } from './featureText.js';

const MULT_TITLE = 'Off: add the number as flat points. '
    + "On: use it as a multiplier of the card's positive score.";
const SURCHARGE_TITLE = 'On: apply this CP surcharge. Off: disable it (0 CP).';

function checkedAttribute(on)
{
    return on
        ? 'checked'
        : '';
}

// "multiply instead" switch for category, keyword and multiplier-tag rows: off adds the number
// flat, on multiplies.
function multControlHtml(entry)
{
    if (!entry.mult)
    {
        return '';
    }
    const label = EscapeHtml(`${entry.label} is a multiplier`);
    return `<label class="weight-per-label weight-mult-label" title="${MULT_TITLE}">`
        + `<input type="checkbox" class="weight-mult" ${checkedAttribute(entry.mult.value)} `
        + `aria-label="${label}" /> multiply instead</label>`;
}

// "surcharge" switch for upgrade tags, keywords, categories, weighted tags and multi-effect bonus:
// off disables the CP surcharge (0 pts).
function surchargeControlHtml(entry)
{
    if (!entry.surcharge)
    {
        return '';
    }
    const label = EscapeHtml(`${entry.label} surcharge enabled`);
    return `<label class="weight-per-label weight-surcharge-label" title="${SURCHARGE_TITLE}">`
        + `<input type="checkbox" class="weight-surcharge" `
        + `${checkedAttribute(entry.surcharge.value)} aria-label="${label}" /> surcharge</label>`;
}

function perOptionHtml(option, selected)
{
    const selectedAttribute = option === selected
        ? 'selected'
        : '';
    const value = EscapeHtml(option);
    return `<option value="${value}" ${selectedAttribute}>${value}</option>`;
}

// The per box for effects (a whole number of at least 1) and the per select for damage-type tags;
// the row's words say "per".
function perControlHtml(entry)
{
    if (!entry.per)
    {
        return '';
    }
    const label = EscapeHtml(`${entry.label} per`);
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

function resetTitleFor(entry, baseNum, numVal)
{
    const per = entry.per
        ? ` per ${entry.per.base ?? entry.per.value}`
        : '';
    return `Reset to ${baseNum ?? numVal}${per}`;
}

// The row reads as a sentence: "[1] pts per [3] damage", with a worked example under it.
export function WeightRowHtml(group, entry, { info, baseNum, numVal, compact, scoring })
{
    const resetTitle = resetTitleFor(entry, baseNum, numVal);
    const words = weightSentence(group.key, entry.id, scoring, entry.label);
    const weightBox = `<input type="number" class="weight-input" `
        + `step="${EscapeHtml(SafeNum(entry.step, 1))}" value="${EscapeHtml(numVal)}" `
        + `aria-label="${EscapeHtml(`${entry.label} points`)}" />`;
    const resetButton = `<button type="button" class="weight-reset-btn" `
        + `title="${EscapeHtml(resetTitle)}" `
        + `aria-label="${EscapeHtml(`${entry.label}: ${resetTitle}`)}">↺</button>`;
    const example = compact
        ? ''
        : '<div class="weight-example"></div>';
    return [
        labelHtml(entry, info),
        '<span class="weight-sentence">',
        wordsHtml('before', words.before),
        weightBox,
        wordsHtml('mid', words.mid),
        perControlHtml(entry),
        wordsHtml('after', words.after),
        multControlHtml(entry),
        surchargeControlHtml(entry),
        resetButton,
        '</span>',
        example,
    ].join('');
}

export function RowClassName(entry, compact)
{
    const hasPer = entry.per || entry.mult || entry.surcharge
        ? ' has-per'
        : '';
    const compactClass = compact
        ? ' is-compact'
        : '';
    return 'weight-row' + hasPer + compactClass;
}
