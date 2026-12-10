// The calculator's formula numbers (`35 +10 constitution`) edited where they are: a click turns a
// number into an input of the same size, Enter or leaving commits, Esc cancels. What is written,
// and the live total, come from the page through the handlers.
import config from './calcInlineEdit.json' with { type: 'json' };
import editConfig from './calcEditModel.json' with { type: 'json' };
import { ParseCalcValue } from './calcEditModel.js';
import { SystemsText } from './kit/systemsText.js';
import { EscapeHtml } from './studioCore.js';
import { SpanHtml } from './kit/components/pane.js';
import {
    DomEvent,
    DomTag,
    InputType,
    KeyName,
} from './kit/dom.js';

const CLASSES = config.classes;
const DATA = config.dataKeys;
const NAMES = config.datasetNames;
const SELECTORS = config.selectors;

function tipOf(key, label)
{
    const name = key === editConfig.baseField
        ? config.texts.baseTip
        : config.texts.weightTip;
    return SystemsText(
        [config.textPath, name].join(config.pathJoin),
        { [config.tokens.label]: label },
    );
}

function partHtml({ statId, key, text, editable, label })
{
    if (!editable)
    {
        return EscapeHtml(text);
    }
    return SpanHtml({
        className: CLASSES.part,
        title: tipOf(key, label),
        data: {
            [DATA.stat]: statId,
            [DATA.key]: key,
        },
        content: EscapeHtml(text),
    });
}

/**
 * The formula line of a stat card. Each part is { key, number, prefix, suffix, editable, label }:
 * only the number can be edited; the prefix ("+") and suffix (" might") stay as text.
 */
export function CalcFormulaHtml({ statId, parts })
{
    return SpanHtml({
        className: CLASSES.formula,
        content: parts.map(part => [
            EscapeHtml(part.prefix),
            partHtml({
                statId,
                key: part.key,
                text: String(part.number),
                editable: part.editable,
                label: part.label,
            }),
            EscapeHtml(part.suffix),
        ].join('')).join(config.partJoin),
    });
}

function buildInput(part, weight)
{
    const input = part.ownerDocument.createElement(DomTag.Input);
    input.type = InputType.number;
    input.className = CLASSES.input;
    input.value = String(weight);
    input.style.width = `${part.offsetWidth + config.widthPad}${config.unit}`;
    return input;
}

function startEdit(part, handlers)
{
    const statId = part.dataset[NAMES.stat];
    const key = part.dataset[NAMES.key];
    const current = handlers.current(statId, key);
    const input = buildInput(part, current);
    const card = part.closest(SELECTORS.card);
    let isDone = false;
    const finish = (isCommit) =>
    {
        if (isDone)
        {
            return;
        }
        isDone = true;
        const parsed = ParseCalcValue(input.value);
        if (isCommit && parsed.ok && parsed.value !== current)
        {
            handlers.commit(statId, key, parsed.value);
            return;
        }
        handlers.preview(card, statId, key, current);
        input.replaceWith(part);
    };
    input.addEventListener(DomEvent.Input, () =>
    {
        const parsed = ParseCalcValue(input.value);
        if (parsed.ok)
        {
            handlers.preview(card, statId, key, parsed.value);
        }
    });
    input.addEventListener(DomEvent.Blur, () => finish(true));
    input.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.key === KeyName.Enter)
        {
            finish(true);
        }
        if (event.key === KeyName.Escape)
        {
            finish(false);
        }
    });
    part.replaceWith(input);
    input.focus();
    input.select();
}

/**
 * Makes the editable numbers under host editable. handlers: current(statId, key) is the stored
 * value, preview(card, statId, key, value) shows the total for it, commit(statId, key, value) writes it.
 */
export function BindCalcEdit(host, handlers)
{
    host.querySelectorAll(SELECTORS.part).forEach(part =>
    {
        part.addEventListener(DomEvent.Click, () => startEdit(part, handlers));
    });
}

/** Writes a total into the card the number sits in (or sat in). */
export function ShowCalcTotal(card, total)
{
    const value = card?.querySelector(SELECTORS.value);
    if (value)
    {
        value.textContent = String(total);
    }
}
