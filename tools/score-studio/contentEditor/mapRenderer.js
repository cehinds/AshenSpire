// The renderer for name to value pairs, such as room odds.
import { El } from './dom.js';
import { FieldRenderer } from './fieldRenderer.js';
import { ChildPath } from './formKit/fieldProblems.js';
import { UnusedKey } from './unusedKey.js';
import { DomTag, InputType } from '../studio/kit/dom.js';

const LIST_ATTRIBUTE = 'list';
const OBJECT_TYPE = 'object';
const STRING_TYPE = 'string';
const EMPTY_TEXT = '';

function isObject(value)
{
    return Boolean(value) && typeof value === OBJECT_TYPE;
}

function isGroup(value)
{
    return isObject(value) && !Array.isArray(value);
}

// Keys a field lists in `skipKeys` are not drawn; edits write the object back, so they are kept.
function storedKeys(field, current)
{
    const skipped = new Set(field.skipKeys || []);
    return Object.keys(current).filter((key) => !skipped.has(key));
}

// `keysFrom` (a source) and `extraKeys` give a row to every name they list, stored or not, so
// a name added to the source gets its row; stored names outside them still show after.
function shownKeys(field, current, context)
{
    const stored = storedKeys(field, current);
    if (!field.keysFrom)
    {
        return stored;
    }
    const listed = [
        ...context.options(field.keysFrom),
        ...(field.extraKeys || []),
    ];
    return [...new Set([...listed, ...stored])];
}

function noteOf(field, current)
{
    const note = field.noteKey
        ? current[field.noteKey]
        : undefined;
    return typeof note === STRING_TYPE
        ? note
        : EMPTY_TEXT;
}

// Renaming a pair rebuilds the object so the renamed line keeps its place.
export class MapRenderer extends FieldRenderer
{
    Control(
        field,
        value,
        context,
    )
    {
        const current = isObject(value)
            ? value
            : {};
        const pairRows = shownKeys(field, current, context).map((key) =>
            this.PairRow(
                field,
                current,
                key,
                context,
            )
        );
        const rows = [
            this.Note(field, current),
            ...pairRows,
        ];
        if (field.fixedKeys)
        {
            return El(
                DomTag.Div,
                {
                    className: this.classes.rows,
                },
                rows,
            );
        }
        return this.RowList(rows, () => this.AddPair(context, current));
    }

    AddPair(context, current)
    {
        this.Change(
            context,
            current,
            () =>
            {
                current[UnusedKey(current, this.ui.newMapKey)] = EMPTY_TEXT;
            },
        );
    }

    Note(field, current)
    {
        const note = noteOf(field, current);
        if (!note)
        {
            return null;
        }
        return El(DomTag.Div, {
            className: this.classes.mapNote,
            text: note,
        });
    }

    PairRow(
        field,
        current,
        key,
        context,
    )
    {
        const valueInput = this.ValueInput(
            field,
            current,
            key,
            context,
        );
        if (field.fixedKeys)
        {
            return this.FixedRow(
                field,
                current,
                key,
                valueInput,
            );
        }
        return this.EditableRow(
            field,
            current,
            key,
            {
                context,
                valueInput,
            },
        );
    }

    EditableRow(
        field,
        current,
        key,
        { context, valueInput },
    )
    {
        const keyInput = this.KeyInput(key, (newKey) =>
        {
            context.onChange(this.Rename(
                current,
                key,
                newKey,
            ));
            context.refresh();
        });
        if (field.keySuggest)
        {
            keyInput.setAttribute(LIST_ATTRIBUTE, context.listId(field.keySuggest));
        }
        const remove = () =>
            this.Change(
                context,
                current,
                () =>
                {
                    delete current[key];
                },
            );
        return this.Row([keyInput, valueInput], remove);
    }

    // A group's name sits above its own rows, and its note shows when the name is hovered.
    FixedRow(
        field,
        current,
        key,
        valueInput,
    )
    {
        const name = El(DomTag.Span, {
            className: this.classes.fixedKey,
            text: key,
        });
        const isGroupLine = this.IsGroupValue(field, current[key]);
        const className = isGroupLine
            ? this.classes.mapGroup
            : this.classes.row;
        const title = isGroupLine
            ? noteOf(field, current[key]) || key
            : key;
        return El(
            DomTag.Div,
            {
                className,
                title,
            },
            [
                name,
                valueInput,
            ],
        );
    }

    IsGroupValue(field, value)
    {
        return Boolean(field.groupType) && isGroup(value);
    }

    ValueTypeOf(field, value)
    {
        return this.IsGroupValue(field, value)
            ? field.groupType
            : field.valueType;
    }

    ValueInput(
        field,
        current,
        key,
        context,
    )
    {
        const valueType = this.ValueTypeOf(field, current[key]);
        const valueField = {
            ...field,
            type: valueType,
        };
        const valueContext = {
            ...context,
            path: ChildPath(context.path, key),
            onChange: (entryValue) =>
            {
                current[key] = entryValue;
                context.onChange(current);
            },
        };
        const valueRenderer = this.registry[valueType];
        return valueRenderer.Control(
            valueField,
            current[key],
            valueContext,
        );
    }

    KeyInput(key, onRename)
    {
        const input = El(DomTag.Input, {
            className: `${this.classes.control} ${this.classes.key}`,
            attributes: {
                type: InputType.text,
            },
            on: {
                change: () => onRename(input.value.trim()),
            },
        });
        input.value = key;
        return input;
    }

    Rename(
        object,
        oldKey,
        newKey,
    )
    {
        if (!newKey || newKey === oldKey || newKey in object)
        {
            return object;
        }
        const pairs = Object.entries(object).map(([key, entryValue]) =>
        {
            return key === oldKey
                ? [newKey, entryValue]
                : [key, entryValue];
        });
        return Object.fromEntries(pairs);
    }
}
