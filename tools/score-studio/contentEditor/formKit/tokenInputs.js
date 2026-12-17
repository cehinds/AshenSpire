// Inputs that take {tokens}: a number or a picked token, and wording with a token picker and a
// live filled preview. The token list is a config source (`tokens`, see optionSource.js).
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import { El, Option, TextInput } from '../dom.js';
import { FormatFieldInput, GetFieldValue, ParseFieldInput } from '../fieldPaths.js';
import { FieldRenderer, NUMBER_TYPE } from '../fieldRenderer.js';
import { TextRenderer } from '../scalarRenderers.js';
import { KitText } from './fieldChecks.js';
import {
    DomTag,
    DomEvent,
    DomAttr,
} from '../../studio/kit/dom.js';

const TOKEN_PATTERN = /\{[^{}]+\}/g;
const EMPTY_VALUE = '';

function tokensOf(field, context)
{
    return field.tokens
        ? context.options(field.tokens)
        : [];
}

function readResult(ok, value)
{
    return {
        ok,
        value,
    };
}

// A number, a listed token, or blank when the field may be left out; anything else is refused.
function readNumberOrToken({ field, text, tokens })
{
    const trimmed = String(text).trim();
    if (trimmed === EMPTY_VALUE)
    {
        return readResult(Boolean(field.omitEmpty), undefined);
    }
    const number = ParseFieldInput(NUMBER_TYPE, trimmed);
    if (number !== undefined)
    {
        return readResult(true, number);
    }
    return readResult(tokens.includes(trimmed), trimmed);
}

function unknownTokens(text, tokens)
{
    const found = String(text).match(TOKEN_PATTERN) || [];
    return found.filter((token) => !tokens.includes(token));
}

// Puts `token` into the editor where the cursor is, replacing any selection.
export function InsertToken(editor, token)
{
    if (!token)
    {
        return;
    }
    const text = editor.value;
    const start = editor.selectionStart ?? text.length;
    const end = editor.selectionEnd ?? start;
    editor.value = `${text.slice(0, start)}${token}${text.slice(end)}`;
    const cursor = start + token.length;
    editor.setSelectionRange?.(cursor, cursor);
    editor.focus?.();
}

// A select of {tokens} that inserts the picked one into `editor`, then runs `onInsert`.
// Any text field with tokens can use it: kit wording fields and the Wording section.
export function TokenPicker({
    kit,
    controlClass,
    editor,
    tokens,
    onInsert,
})
{
    const title = KitText(kit, 'insertTokenTitle');
    const options = [
        Option(KitText(kit, 'insertToken'), EMPTY_VALUE),
        ...tokens.map((token) => Option(token, token)),
    ];
    const onPick = () =>
    {
        InsertToken(editor, picker.value);
        picker.value = EMPTY_VALUE;
        onInsert();
    };
    const picker = El(
        DomTag.Select,
        {
            className: `${controlClass} ${kit.classes.tokenPicker}`,
            title,
            on: {
                change: onPick,
            },
        },
        options,
    );
    picker.setAttribute(DomAttr.ariaLabel, title);
    return picker;
}

export class NumberOrTokenRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const tokens = tokensOf(field, context);
        const options = {
            className: this.classes.control,
            list: field.tokens
                ? context.listId(field.tokens)
                : EMPTY_VALUE,
        };
        const onText = (text) =>
        {
            this.Accept({
                field,
                text,
                tokens,
                context,
            });
        };
        const input = TextInput(
            FormatFieldInput(value),
            onText,
            options,
        );
        input.placeholder = field.compact
            ? field.label
            : EMPTY_VALUE;
        this.ReportStored(value, tokens, context);
        return input;
    }

    Accept({ field, text, tokens, context })
    {
        const { ok, value } = readNumberOrToken({
            field,
            text,
            tokens,
        });
        const message = ok
            ? null
            : KitText(context.kit, 'notNumberOrToken');
        context.problems.ReportField(context.path, message);
        if (ok)
        {
            context.problems.ReportStored(context.path, null);
            context.onChange(value);
        }
    }

    ReportStored(value, tokens, context)
    {
        const isUnknownToken = typeof value === 'string' && !tokens.includes(value);
        const message = isUnknownToken
            ? KitText(
                context.kit,
                'unknownToken',
                { value },
            )
            : null;
        context.problems.ReportStored(context.path, message);
    }
}

// Wording: a text field plus a token picker that inserts at the cursor and a filled preview.
export class WordingRenderer extends TextRenderer
{
    Control(field, value, context)
    {
        const kit = context.kit;
        const editor = super.Control(field, value, context);
        editor.setAttribute(DomAttr.ariaLabel, field.label);
        const parts = {
            field,
            editor,
            tokens: tokensOf(field, context),
            filled: El(DomTag.Span, { className: kit.classes.previewText }),
            context,
        };
        editor.addEventListener(DomEvent.Input, () => this.AfterText(parts));
        this.AfterText(parts);
        const children = [
            editor,
            this.Picker(parts),
            this.Preview(parts),
        ];
        return El(
            DomTag.Div,
            { className: kit.classes.wording },
            children,
        );
    }

    Picker(parts)
    {
        const { field, editor, tokens, context } = parts;
        if (!field.tokens)
        {
            return null;
        }
        return TokenPicker({
            kit: context.kit,
            controlClass: this.classes.control,
            editor,
            tokens,
            onInsert: () =>
            {
                this.Accept(
                    field,
                    editor,
                    editor.value,
                    context,
                );
                this.AfterText(parts);
            },
        });
    }

    Preview({ field, filled, context })
    {
        if (field.preview === false)
        {
            return null;
        }
        const kit = context.kit;
        const label = El(DomTag.Span, {
            className: kit.classes.previewLabel,
            text: KitText(kit, 'previewLabel'),
        });
        const children = [
            label,
            filled,
        ];
        return El(
            DomTag.Div,
            { className: kit.classes.preview },
            children,
        );
    }

    // Refreshes the preview and, for `strictTokens`, flags any {token} not in the list.
    AfterText({ field, editor, tokens, filled, context })
    {
        const entryValue = context.entryValue();
        const values = GetFieldValue(entryValue, field.previewFrom || EMPTY_VALUE);
        filled.textContent = FillTemplate(editor.value, values || {});
        if (!field.strictTokens)
        {
            return;
        }
        const unknown = unknownTokens(editor.value, tokens);
        const words = {
            value: unknown.join(context.kit.text.listJoiner),
        };
        const message = unknown.length > 0
            ? KitText(
                context.kit,
                'unknownToken',
                words,
            )
            : null;
        context.problems.ReportStored(context.path, message);
    }
}
