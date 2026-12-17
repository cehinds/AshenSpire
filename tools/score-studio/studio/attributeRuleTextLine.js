// The one-line text of a triggered rule, shown under its name. The line is the rule's clauses
// written as a sentence; editing it rewrites the bands, and editing a band rewrites the line (the
// card is drawn again from the rule). A rule the sentence cannot write in full is shown read-only.
import config from './attributeRuleTextLine.json' with { type: 'json' };
import {
    FormatRuleText,
    NormalizeTriggerRule,
    ParseRuleText,
    RuleTextGaps,
    SuggestRuleTokens,
    TriggerRuleVocab,
} from '../../../src/model/triggerRuleText.js';
import { AttachCaretSuggest } from './kit/components/formulaSuggest.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    KeyName,
} from './kit/dom.js';
import { SystemsText } from './kit/systemsText.js';

const CLS = config.classes;
const RULE_KEYS = config.ruleKeys;
const EMPTY = '';
const FIRST = 0;

function lineText(word)
{
    return SystemsText([config.textPath, word].join(config.pathJoin));
}

function sameJson(left, right)
{
    return JSON.stringify(left) === JSON.stringify(right);
}

function clausesOnly(rule)
{
    return Object.fromEntries(RULE_KEYS.clauses
        .filter(key => key in rule)
        .map(key => [key, rule[key]]));
}

/** The rule with the parsed clauses in place of its own; id, name, enabled and text stay. */
export function MergeParsedRule(rule, parsedRule)
{
    const kept = Object.fromEntries(Object.entries(rule)
        .filter(([key]) => !RULE_KEYS.clauses.includes(key)));
    return {
        ...kept,
        ...parsedRule,
    };
}

/** The parts of the rule the sentence cannot say and would lose; harmless gaps are left out. */
export function BlockingGaps(rule, vocab)
{
    return RuleTextGaps(rule, vocab).filter(gap => !gap.harmless);
}

/** True when editing the sentence cannot drop anything the rule holds. */
export function IsTextEditable(rule, vocab)
{
    return BlockingGaps(rule, vocab).length === FIRST;
}

function gapTip(gaps)
{
    const reasons = [...new Set(gaps.map(gap => gap.reason))]
        .map(reason => lineText([config.words.gaps, reason].join(config.pathJoin)));
    return SystemsText(
        [config.textPath, config.words.readOnlyTip].join(config.pathJoin),
        { reasons: reasons.join(config.listJoin) },
    );
}

function paintMirror(doc, mirror, text, failure)
{
    const from = failure
        ? failure.at
        : text.length;
    const to = failure
        ? Math.max(failure.end, failure.at + config.minBadWidth)
        : text.length;
    const bad = doc.createElement(DomTag.Span);
    bad.className = CLS.bad;
    bad.textContent = text.slice(from, to);
    mirror.replaceChildren(text.slice(FIRST, from), bad, text.slice(to));
}

function suggestions(vocab)
{
    return (text, caret) =>
    {
        const found = SuggestRuleTokens(text, caret, vocab);
        return {
            ...found,
            items: found.items.map(item => (
                {
                    insert: item.insert,
                    label: item.label,
                    detail: item.detail ?? EMPTY,
                    title: item.detail ?? EMPTY,
                }
            )),
        };
    };
}

/**
 * Builds the line for one rule. commit(parsedRule) is called with the clauses to apply; templates
 * (optional) puts a button beside the box that offers whole rule sentences to start from.
 */
function buildLine({
    doc,
    rule,
    vocab,
    commit,
    templates,
})
{
    const line = doc.createElement(DomTag.Div);
    line.className = CLS.line;
    const row = doc.createElement(DomTag.Div);
    row.className = CLS.row;
    const box = doc.createElement(DomTag.Div);
    box.className = CLS.box;
    const mirror = doc.createElement(DomTag.Div);
    mirror.className = CLS.mirror;
    const field = doc.createElement(DomTag.TextArea);
    field.className = CLS.field;
    field.rows = config.rows;
    field.setAttribute(DomAttr.ariaLabel, lineText(config.words.ariaLabel));
    const error = doc.createElement(DomTag.Div);
    error.className = CLS.error;
    const original = FormatRuleText(rule, vocab);
    field.value = original;
    const gaps = BlockingGaps(rule, vocab);
    const editable = gaps.length === FIRST;
    const paint = failure =>
    {
        paintMirror(doc, mirror, field.value, failure);
        field.classList.toggle(CLS.invalid, Boolean(failure));
        error.textContent = failure
            ? failure.message
            : EMPTY;
    };
    box.append(mirror, field);
    row.append(box);
    line.append(row, error);
    paint(null);
    if (!editable)
    {
        field.readOnly = true;
        line.classList.add(CLS.readOnly);
        line.title = gapTip(gaps);
        return line;
    }
    line.setPreview = text =>
    {
        field.value = text ?? original;
        field.classList.toggle(CLS.previewing, text !== null);
        paint(null);
    };
    const button = templates?.build({
        doc,
        rule,
        vocab,
        commit,
        showError: message =>
        {
            error.textContent = message;
        },
    });
    if (button)
    {
        row.append(button);
    }
    bindLine({
        field,
        line: box,
        vocab,
        original,
        paint,
        commit,
        rule,
    });
    return line;
}

function bindLine({
    field,
    line,
    vocab,
    original,
    paint,
    commit,
    rule,
})
{
    let timer = null;
    const check = () => paint(parseFailure(field.value, vocab));
    const schedule = () =>
    {
        clearTimeout(timer);
        timer = setTimeout(check, config.liveCheckMs);
    };
    const restore = () =>
    {
        clearTimeout(timer);
        field.value = original;
        paint(null);
    };
    const apply = () =>
    {
        clearTimeout(timer);
        const parsed = ParseRuleText(field.value, vocab);
        if (!parsed.ok)
        {
            paint(parsed);
            return;
        }
        const unchanged = sameJson(
            NormalizeTriggerRule(parsed.rule),
            NormalizeTriggerRule(clausesOnly(rule)),
        );
        if (unchanged)
        {
            restore();
            return;
        }
        commit(MergeParsedRule(rule, parsed.rule));
    };
    AttachCaretSuggest({
        input: field,
        host: line,
        suggest: suggestions(vocab),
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

function parseFailure(text, vocab)
{
    const parsed = ParseRuleText(text, vocab);
    return parsed.ok
        ? null
        : parsed;
}

/**
 * The rule text line for an attribute whose formulas may name any of attributes: { build({ doc, rule, commit }) }. templates, when given,
 * is { build({ doc, rule, vocab, commit, showError }) } and returns the template button.
 */
export function CreateRuleTextLine(attribute, attributes, templates = null)
{
    const vocab = TriggerRuleVocab(attribute, attributes);
    return {
        build: ({
            doc,
            rule,
            commit,
        }) => buildLine({
            doc,
            rule,
            vocab,
            commit,
            templates,
        }),
    };
}
