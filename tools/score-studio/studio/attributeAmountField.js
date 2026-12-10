// The amount of an attribute action as one formula box, the same editor as the passive-stat
// formula pill. Enter or leaving the box saves it as the action's formula; Esc puts back what is
// saved; a text that does not parse shows its error under the box and saves nothing.
import config from './attributeAmountField.json' with { type: 'json' };
import formulaConfig from './triggerAmountFormula.json' with { type: 'json' };
import {
    ActionWithFormula,
    FormatAmountFormula,
    ParseAmountFormula,
} from './triggerAmountFormula.js';
import { SuggestFormulaTokens } from './attributeFormulaRows.js';
import {
    FormulaErrorText,
    FormulaVocabFor,
} from './attributeFormulaView.js';
import { AttachCaretSuggest } from './kit/components/formulaSuggest.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    KeyName,
} from './kit/dom.js';
import { SystemsText } from './kit/systemsText.js';

const CLS = config.classes;
const EMPTY = '';
const STEP = 1;

function amountText(word, tokens)
{
    return SystemsText([config.textPath, word].join(config.pathJoin), tokens);
}

function braceRange(text, found)
{
    const opensBrace = text[found.start - STEP] === config.braces.open;
    const closesBrace = text[found.end] === config.braces.close;
    return {
        start: opensBrace
            ? found.start - STEP
            : found.start,
        end: opensBrace && closesBrace
            ? found.end + STEP
            : found.end,
        opensBrace,
    };
}

function suggestions(context)
{
    return (text, caret, force) =>
    {
        const first = SuggestFormulaTokens(text, caret, context.vocab, force);
        const range = braceRange(text, first);
        const found = range.opensBrace
            ? SuggestFormulaTokens(text, caret, context.vocab, true)
            : first;
        return {
            ...found,
            start: range.start,
            end: range.end,
            items: found.items.map(item => (
                {
                    insert: item.insert,
                    label: item.label,
                    detail: item.name ?? EMPTY,
                    title: item.name ?? EMPTY,
                }
            )),
        };
    };
}

function bindField({
    field,
    wrap,
    error,
    action,
    context,
    commit,
})
{
    const original = field.value;
    let timer = null;
    const show = failure =>
    {
        field.classList.toggle(CLS.invalid, Boolean(failure));
        error.textContent = failure
            ? FormulaErrorText(failure)
            : EMPTY;
    };
    const check = () =>
    {
        const parsed = ParseAmountFormula(field.value, context);
        show(parsed.ok ? null : parsed);
    };
    const restore = () =>
    {
        clearTimeout(timer);
        field.value = original;
        show(null);
    };
    const apply = () =>
    {
        clearTimeout(timer);
        const parsed = ParseAmountFormula(field.value, context);
        if (!parsed.ok)
        {
            show(parsed);
            return;
        }
        const next = ActionWithFormula(action, parsed, context);
        if (FormatAmountFormula(next, context) === original)
        {
            restore();
            return;
        }
        commit(next);
    };
    const schedule = () =>
    {
        clearTimeout(timer);
        timer = setTimeout(check, config.liveCheckMs);
    };
    AttachCaretSuggest({
        input: field,
        host: wrap,
        suggest: suggestions(context),
        onAccept: schedule,
    });
    field.addEventListener(DomEvent.Input, schedule);
    field.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.key === KeyName.Enter && !event.shiftKey)
        {
            event.preventDefault();
            apply();
        }
        if (event.key === KeyName.Escape)
        {
            restore();
            field.blur();
        }
    });
    field.addEventListener(DomEvent.Change, apply);
}

function buildField({
    doc,
    action,
    context,
    commit,
})
{
    const wrap = doc.createElement(DomTag.Span);
    wrap.className = CLS.wrap;
    const field = doc.createElement(DomTag.TextArea);
    field.className = CLS.field;
    field.rows = config.rows;
    field.setAttribute(DomAttr.ariaLabel, amountText(config.words.ariaLabel));
    field.title = amountText(config.words.tip);
    const error = doc.createElement(DomTag.Span);
    error.className = CLS.error;
    wrap.append(field, error);
    const text = FormatAmountFormula(action, context);
    if (text === null)
    {
        field.value = JSON.stringify(action.formula);
        field.readOnly = true;
        wrap.classList.add(CLS.readOnly);
        wrap.title = amountText(config.words.readOnlyTip);
        return wrap;
    }
    field.value = text;
    bindField({
        field,
        wrap,
        error,
        action,
        context,
        commit,
    });
    return wrap;
}

// The passive-stat vocabulary with the derived stats added as terms, so a term may name Max HP
// as well as an attribute; each derived stat is { id, label, name } like an attribute.
function AmountVocab(attributes, derivedStats)
{
    const base = FormulaVocabFor(attributes);
    const levelKey = base.perLevelKey;
    return {
        ...base,
        attributes: [...base.attributes, ...derivedStats],
        termKeys: [
            ...base.termKeys.filter(key => key !== levelKey),
            ...derivedStats.map(stat => stat.id),
            levelKey,
        ],
    };
}

/**
 * The amount field for the actions of an attribute: { build({ doc, action, commit }) }, where
 * commit(action) is called with the action carrying the saved formula. attributes() lists the
 * attributes a term may name and derivedStats() the derived stats it may name; the attribute itself is the term the old Scale field scaled.
 */
export function CreateAmountField(attribute, attributes, derivedStats = () => [])
{
    return {
        replaces: formulaConfig.replacedKeys,
        build: ({
            doc,
            action,
            commit,
        }) => buildField({
            doc,
            action,
            commit,
            context: {
                vocab: AmountVocab(attributes(), derivedStats()),
                ownerId: attribute.id,
            },
        }),
    };
}
