import { DomAttr, DomEvent, DomTag, KeyName } from '../../kit/dom.js';
import { TriggerEventChoices } from '../inspector/triggersModel.js';
import { TriggerEffectChoices } from '../inspector/triggerEffectChoices.js';
import inspector from '../config/inspector.json' with { type: 'json' };
import { Button, Group, Select } from '../authorControls.js';
import { El } from '../kit/el.js';
import lab from '../ruleLab.json' with { type: 'json' };
import author from '../authoring.json' with { type: 'json' };

const {
    words,
    completion,
    classes,
} = lab;
const [operation, status] = inspector.triggersSection.addPrefixes;

function candidates(key)
{
    if (key === completion.on)
    {
        return TriggerEventChoices();
    }
    const prefix = key === completion.op
        ? operation
        : status;
    return TriggerEffectChoices()
        .filter(option => option.value.startsWith(prefix))
        .map(option => ({ ...option, value: option.value.slice(prefix.length) }));
}

/**
 * Find the quoted property value under the caret in a JSON draft, including incomplete drafts.
 * @param {string} source Trigger JSON.
 * @param {number} position Insertion point.
 * @returns {object|null} Candidate choices and the replacement span.
 */
export function CompletionAt(source, position)
{
    const pattern = new RegExp(completion.pattern, completion.flags);
    for (const match of source.matchAll(pattern))
    {
        const [
            token,
            key,
            valueText,
        ] = match;
        const end = match.index + token.length - 1;
        const start = end - valueText.length;
        if (position >= start && position <= end)
        {
            const choices = candidates(key).map(({
                value,
                label,
                tip,
            }) => ({
                value,
                tip,
                label: [label, value].join(author.separator),
            }));
            return {
                start,
                end,
                choices,
            };
        }
    }
    return null;
}

function missing(panel, cancel)
{
    panel.replaceChildren(
        El(
            DomTag.Span,
            classes.notice,
            words.noChoices,
        ),
        cancel,
    );
    cancel.focus();
}

function complete({
    code,
    picker,
    span,
})
{
    code.setRangeText(
        picker.value,
        span.start,
        span.end,
        completion.move,
    );
}

function draw(
    panel,
    code,
    close,
)
{
    const span = CompletionAt(code.value, code.selectionStart);
    const cancel = Button(words.escape, close);
    if (!span?.choices.length)
    {
        missing(panel, cancel);
        return;
    }

    const picker = Select(span.choices);
    picker.setAttribute(DomAttr.ariaLabel, words.choices);
    const description = El(DomTag.Span, classes.notice);
    const describe = () =>
    {
        description.textContent = span.choices[picker.selectedIndex]?.tip ?? '';
    };
    picker.addEventListener(DomEvent.Change, describe);
    const insert = Button(words.fill, apply);
    function apply()
    {
        complete({
            code,
            picker,
            span,
        });
        close();
        code.dispatchEvent(new Event(DomEvent.Input, { bubbles: true }));
    }
    panel.replaceChildren(
        Group(
            picker,
            insert,
            cancel,
        ),
        description,
    );
    describe();
    picker.focus();
}

/**
 * Offer the current project's event and action vocabulary without evaluating scripts.
 * @param {HTMLTextAreaElement} code JSON source.
 * @returns {object} Trigger and inline suggestions.
 */
export function SuggestionsFor(code)
{
    const panel = El(DomTag.Div, classes.suggest);
    const clear = () => panel.replaceChildren();
    const close = () =>
    {
        clear();
        code.focus();
    };
    const open = () =>
        draw(
            panel,
            code,
            close,
        );
    code.addEventListener(DomEvent.Input, clear);
    code.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.ctrlKey && event.key === KeyName.Space)
        {
            event.preventDefault();
            event.stopPropagation();
            open();
        }
    });
    panel.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.key === KeyName.Escape)
        {
            event.preventDefault();
            event.stopPropagation();
            close();
        }
    });
    return {
        panel,
        open,
        clear,
    };
}
