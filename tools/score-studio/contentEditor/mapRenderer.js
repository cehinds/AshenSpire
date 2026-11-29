// The renderer for name to value pairs, such as room odds.
import { El } from './dom.js';
import { FieldRenderer, TEXT_TYPE } from './fieldRenderer.js';
import { ChildPath } from './formKit/fieldProblems.js';
import { UnusedKey } from './unusedKey.js';

const LIST_ATTRIBUTE = 'list';
const OBJECT_TYPE = 'object';
const STRING_TYPE = 'string';
const EMPTY_TEXT = '';
const BOX_TAG = 'div';
const NAME_TAG = 'span';
const INPUT_TAG = 'input';

function isObject(value)
{
    return Boolean(value) && typeof value === OBJECT_TYPE;
}

function isGroup(value)
{
    return isObject(value) && !Array.isArray(value);
}

// Keys a field lists in `skipKeys` are not drawn; edits write the object back, so they are kept.
function shownKeys(field, current)
{
    const skipped = new Set(field.skipKeys || []);
    return Object.keys(current).filter((key) => !skipped.has(key));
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

// `fixedKeys` shows the names as text with no add, rename or remove: a tool keeps that list.
// `keySuggest` is an option source the name box suggests from.
// `groupType` renders an object value, and `noteKey` names the key shown as the hint above rows.
// An object of name to value pairs, such as room odds; renaming keeps the line in place.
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
        const pairRows = shownKeys(field, current).map((key) =>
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
                BOX_TAG,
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
        return El(BOX_TAG, {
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
        const name = El(NAME_TAG, {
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
            BOX_TAG,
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
        const input = El(INPUT_TAG, {
            className: `${this.classes.control} ${this.classes.key}`,
            attributes: {
                type: TEXT_TYPE,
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
