import { Button, CreateElement } from './dom.js';
import { DomAttr } from '../studio/kit/dom.js';

export const NUMBER_TYPE = 'number';
export const TEXT_TYPE = 'text';
export const ARIA_LABEL = DomAttr.ariaLabel;
const NEWLINE = '\n';

export class FieldRenderer
{
    constructor(ui, registry)
    {
        this.ui = ui;
        this.classes = ui.classes;
        this.registry = registry;
    }

    Control()
    {
        throw new Error('Each field type renders its own control.');
    }

    TextRows(text)
    {
        return Math.min(this.ui.sizes.maxTextRows, String(text).split(NEWLINE).length + 1);
    }

    InputOptions(field, context)
    {
        return {
            className: this.classes.control,
            list: field.suggest
                ? context.listId(field.suggest)
                : '',
        };
    }

    Change(
        context,
        current,
        edit,
    )
    {
        edit();
        context.onChange(current);
        context.refresh();
    }

    RowList(
        rows,
        onAdd,
        extraActions = [],
    )
    {
        const addButton = Button(
            this.ui.text.add,
            this.classes.add,
            onAdd,
        );
        const headAdd = extraActions.length === 0;
        addButton.className = headAdd
            ? this.classes.addHead
            : addButton.className;
        const footer = extraActions.length
            ? CreateElement(
                'div',
                { className: this.classes.rowActions },
                [
                    addButton,
                    ...extraActions,
                ],
            )
            : null;
        const list = CreateElement(
            'div',
            { className: this.classes.rows },
            [
                ...rows,
                footer,
            ],
        );
        if (headAdd)
        {
            list.headAction = addButton;
        }
        return list;
    }

    Row(
        children,
        onRemove,
        title = '',
    )
    {
        const { remove, removeTitle } = this.ui.text;
        const removeButton = Button(
            remove,
            this.classes.remove,
            onRemove,
            removeTitle,
        );
        return CreateElement(
            'div',
            {
                className: this.classes.row,
                title,
            },
            [
                ...children,
                removeButton,
            ],
        );
    }
}
