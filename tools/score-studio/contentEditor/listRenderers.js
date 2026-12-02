import { Button, CreateElement } from './dom.js';
import { GetFieldValue, SetFieldValue } from './fieldPaths.js';
import { DuplicateCollectionRow, MoveCollectionRow } from './collectionRows.js';
import {
    ARIA_LABEL,
    FieldRenderer,
    NUMBER_TYPE,
} from './fieldRenderer.js';
import { ChildPath } from './formKit/fieldProblems.js';
import { FillTemplate } from '../../../src/model/textTemplate.js';

const JSON_ACCEPT = '.json,application/json';
const FILE_INPUT_TYPE = 'file';
const CARDS_ARRAY_KEY = 'cards';
const CARD_ID_KEY = 'id';
const expandedCollections = new Map();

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
    const fileInput = CreateElement('input', {
        attributes: {
            type: FILE_INPUT_TYPE,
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
        'span',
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

function rowActions(renderer, field, context, items, index, row)
{
    if (!field.collectionActions)
    {
        return row;
    }
    const words = renderer.ui.text.collection;
    const change = (action) => renderer.Change(context, items, action);
    const move = (target) => change(() =>
    {
        MoveCollectionRow(items, index, target);
    });
    const duplicate = Button(words.duplicate, renderer.classes.collectionAction,
        () => change(() => DuplicateCollectionRow(items, index, field.uniqueKey, words.copySuffix)), words.duplicateTitle);
    const up = Button(words.up, renderer.classes.collectionAction, () => move(index - 1), words.upTitle);
    const down = Button(words.down, renderer.classes.collectionAction, () => move(index + 1), words.downTitle);
    up.disabled = index === 0;
    down.disabled = index === items.length - 1;
    const grip = Button(words.grip, renderer.classes.collectionAction,
        () => {}, words.gripTitle);
    grip.draggable = true;
    const actions = CreateElement('span', { className: renderer.classes.collectionActions },
        [grip, duplicate, up, down]);
    actions.addEventListener('click', event => event.stopPropagation());
    row.append(actions);
    grip.addEventListener('dragstart', (event) =>
    {
        event.stopPropagation();
        event.dataTransfer.setData('application/x-studio-row', String(index));
        event.dataTransfer.effectAllowed = 'move';
    });
    row.addEventListener('dragover', (event) =>
    {
        event.preventDefault();
        event.stopPropagation();
    });
    row.addEventListener('drop', (event) =>
    {
        event.preventDefault();
        event.stopPropagation();
        const raw = event.dataTransfer.getData('application/x-studio-row');
        const source = raw === '' ? -1 : Number(raw);
        if (!Number.isInteger(source) || source < 0 || source >= items.length || source === index)
        {
            return;
        }
        change(() =>
        {
            MoveCollectionRow(items, source, index);
        });
    });
    return row;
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
            return rowActions(this, field, context, items, index, this.Row([input], remove));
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
            const heading = field.summaryKey || field.uniqueKey || field.fields[0]?.path;
            const title = String(GetFieldValue(item, heading) || item.id || index + 1);
            const summary = CreateElement('summary',
                { className: this.classes.collectionSummary },
                [CreateElement('span', { text: title, title }),
                    CreateElement('span', { className: this.classes.collectionToggle,
                        text: this.ui.text.collection.toggle,
                        title: this.ui.text.collection.toggleTitle })]);
            const removeButton = Button(this.ui.text.remove, this.classes.remove,
                remove, this.ui.text.removeTitle);
            removeButton.addEventListener('click', event => event.stopPropagation());
            rowActions(this, field, context, items, index, summary);
            summary.append(removeButton);
            const details = CreateElement('details',
                { className: this.classes.collectionObject },
                [summary, CreateElement('div',
                    { className: this.classes.collectionFields }, inputs)]);
            const expansionKey = JSON.stringify([context.path, field.fields.map(row => row.path)]);
            const expanded = expandedCollections.get(expansionKey);
            details.open = expanded ? expanded.has(index) : index === 0;
            details.addEventListener('toggle', () =>
            {
                const indices = expandedCollections.get(expansionKey) || new Set([0]);
                if (details.open)
                {
                    indices.add(index);
                }
                else
                {
                    indices.delete(index);
                }
                expandedCollections.set(expansionKey, indices);
            });
            return details;
        });
        return this.RowList(
            rows,
            addAction(
                this,
                context,
                items,
                () => ({}),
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
        control.setAttribute(ARIA_LABEL, subField.label);
        context.slots.Add({
            path: subContext.path,
            control,
        });
        return CreateElement('label',
            { className: this.classes.collectionField, title: subField.hint || subField.label },
            [CreateElement('span', { text: subField.label }), control]);
    }
}
