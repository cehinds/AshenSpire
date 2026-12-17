import { Button, CreateElement } from './dom.js';
import { GetFieldValue, SetFieldValue } from './fieldPaths.js';
import { TakePendingItem } from './pendingItem.js';
import { FieldRenderer, NUMBER_TYPE } from './fieldRenderer.js';
import { ChildPath } from './formKit/fieldProblems.js';
import { IsTagsField, TagChipsControl } from './formKit/tagChipsField.js';
import { FillTemplate } from '../../../src/model/textTemplate.js';
import {
    DomTag,
    InputType,
    DomAttr,
} from '../studio/kit/dom.js';

const JSON_ACCEPT = '.json,application/json';
const CARDS_ARRAY_KEY = 'cards';
const CARD_ID_KEY = 'id';

function extractListFromJson(parsed, isObjects)
{
    if (Array.isArray(parsed))
    {
        return parsed;
    }
    if (!isObjects && Array.isArray(parsed?.[CARDS_ARRAY_KEY]))
    {
        return parsed[CARDS_ARRAY_KEY]
            .map((card) =>
            {
                return typeof card === 'string'
                    ? card
                    : card?.[CARD_ID_KEY];
            })
            .filter(Boolean);
    }
    return null;
}

function createListLoadButton(
    renderer,
    context,
    isObjects,
)
{
    const {
        listLoadJson,
        listLoadJsonTitle,
        listNotArray,
        loadJsonError,
    } = renderer.ui.text;
    const fileInput = CreateElement(DomTag.Input, {
        attributes: {
            type: InputType.file,
            accept: JSON_ACCEPT,
            hidden: '',
        },
        on: {
            change: async () =>
            {
                const file = fileInput.files?.[0];
                fileInput.value = '';
                if (!file)
                {
                    return;
                }
                try
                {
                    const parsed = JSON.parse(await file.text());
                    const next = extractListFromJson(parsed, isObjects);
                    if (!next)
                    {
                        context.setStatus?.(listNotArray, true);
                        return;
                    }
                    context.onChange(next);
                    context.refresh();
                }
                catch (error)
                {
                    context.setStatus?.(
                        FillTemplate(loadJsonError, { error: error.message }),
                        true,
                    );
                }
            },
        },
    });
    const loadButton = Button(
        listLoadJson,
        renderer.classes.loadJson,
        () => fileInput.click(),
        listLoadJsonTitle,
    );
    return CreateElement(
        DomTag.Span,
        {},
        [
            loadButton,
            fileInput,
        ],
    );
}

function createListExtraActions(
    renderer,
    context,
    items,
    isObjects,
)
{
    const actions = [
        createListLoadButton(
            renderer,
            context,
            isObjects,
        ),
    ];
    if (items.length > 0)
    {
        const { listClear, listClearTitle } = renderer.ui.text;
        const onClear = () =>
        {
            renderer.Change(
                context,
                items,
                () => items.splice(0, items.length),
            );
        };
        actions.push(Button(
            listClear,
            renderer.classes.clear,
            onClear,
            listClearTitle,
        ));
    }
    return actions;
}

// With `omitEmpty`, a list left with no items removes its key, as an unset criteria list means all.
function listContext(field, context)
{
    if (!field.omitEmpty)
    {
        return context;
    }
    return {
        ...context,
        onChange: (items) =>
        {
            const kept = items.length > 0
                ? items
                : undefined;
            context.onChange(kept);
        },
    };
}

function listItems(value)
{
    return Array.isArray(value)
        ? value
        : [];
}

function removeAction(
    renderer,
    context,
    items,
    index,
)
{
    return () =>
        renderer.Change(
            context,
            items,
            () => items.splice(index, 1),
        );
}

function addAction(
    renderer,
    context,
    items,
    makeBlank,
)
{
    return () =>
        renderer.Change(
            context,
            items,
            () => items.push(makeBlank()),
        );
}

export class ListRenderer extends FieldRenderer
{
    Control(
        field,
        value,
        fieldContext,
    )
    {
        const context = listContext(field, fieldContext);
        const items = listItems(value);
        const chips = IsTagsField(field)
            ? TagChipsControl(
                items,
                (mutate) => this.Change(context, items, mutate),
            )
            : null;
        if (chips)
        {
            return chips;
        }
        const rows = items.map((item, index) =>
        {
            const input = this.ItemControl(
                field,
                items,
                index,
                context,
            );
            const remove = removeAction(
                this,
                context,
                items,
                index,
            );
            return this.Row([input], remove);
        });
        const blank = field.itemType === NUMBER_TYPE
            ? 0
            : '';
        return this.RowList(
            rows,
            addAction(
                this,
                context,
                items,
                () => blank,
            ),
            createListExtraActions(
                this,
                context,
                items,
                false,
            ),
        );
    }

    ItemControl(
        field,
        items,
        index,
        context,
    )
    {
        const itemField = {
            ...field,
            type: field.itemType,
        };
        const itemContext = {
            ...context,
            path: ChildPath(context.path, index),
            onChange: (itemValue) =>
            {
                items[index] = itemValue;
                context.onChange(items);
            },
        };
        return this.registry[field.itemType].Control(
            itemField,
            items[index],
            itemContext,
        );
    }
}

export class ObjectsRenderer extends FieldRenderer
{
    Control(
        field,
        value,
        fieldContext,
    )
    {
        const context = listContext(field, fieldContext);
        const items = listItems(value);
        const rows = items.map((item, index) =>
        {
            const inputs = this.ItemInputs(
                field,
                items,
                index,
                context,
            );
            const remove = removeAction(
                this,
                context,
                items,
                index,
            );
            const row = this.Row(
                inputs,
                remove,
                JSON.stringify(item),
            );
            row.classList.add(this.classes.objectRow);
            return row;
        });
        return this.RowList(
            rows,
            addAction(
                this,
                context,
                items,
                () => TakePendingItem(context.path) ?? {},
            ),
            createListExtraActions(
                this,
                context,
                items,
                true,
            ),
        );
    }

    ItemInputs(
        field,
        items,
        index,
        context,
    )
    {
        const itemContext = {
            ...context,
            path: ChildPath(context.path, index),
        };
        return field.fields.map((subField) =>
        {
            return this.SubControl(
                subField,
                items[index],
                items,
                itemContext,
            );
        });
    }

    SubControl(
        subField,
        item,
        items,
        context,
    )
    {
        const compactField = {
            ...subField,
            compact: true,
            omitEmpty: true,
        };
        const subContext = {
            ...context,
            path: ChildPath(context.path, subField.path),
            onChange: (subValue) =>
            {
                SetFieldValue(
                    item,
                    subField.path,
                    subValue,
                );
                context.onChange(items);
            },
        };
        const renderer = this.registry[subField.type];
        const control = renderer.Control(
            compactField,
            GetFieldValue(item, subField.path),
            subContext,
        );
        control.title = subField.label;
        control.setAttribute(DomAttr.ariaLabel, subField.label);
        context.slots.Add({
            path: subContext.path,
            control,
        });
        const cellClass = subField.type === NUMBER_TYPE
            ? this.classes.subcellNumber
            : this.classes.subcell;
        return CreateElement(
            this.classes.tags.div,
            { className: cellClass },
            [
                CreateElement(this.classes.tags.span, {
                    className: this.classes.sublabel,
                    text: subField.label,
                }),
                control,
            ],
        );
    }
}
