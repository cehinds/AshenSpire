// Small render helpers for the entries of a VsMenu: heading, item, separator and check row.
import menuConfig from './vsMenu.json' with { type: 'json' };
import { Render } from '../../dialogKit.js';

const {
    tags: Tags,
    classes: Classes,
    attributes: Attribute,
    roles: Roles,
    values: Values,
} = menuConfig;

export function RenderMenuHead(label)
{
    return Render({
        tag: Tags.head,
        className: Classes.head,
        textContent: label,
    });
}

export function RenderMenuSeparator()
{
    return Render({
        tag: Tags.separator,
        className: Classes.separator,
    });
}

/** A menu button: `label`, an optional muted `hint` on the right, a selected mark. */
export function RenderMenuItem({
    label,
    hint = '',
    selected = false,
    disabled = false,
    title = '',
    onPick,
})
{
    const classNames = [Classes.item];
    if (selected)
    {
        classNames.push(Classes.selected);
    }
    const item = Render({
        tag: Tags.item,
        type: Values.buttonType,
        className: classNames.join(Values.classSeparator),
        disabled,
        title,
    });
    item.setAttribute(Attribute.role, Roles.item);
    item.append(
        Render({
            tag: Tags.span,
            textContent: label,
        }),
        Render({
            tag: Tags.span,
            className: Classes.muted,
            textContent: hint,
        }),
    );
    item.addEventListener(menuConfig.events.click, onPick);
    return item;
}

/** A labelled checkbox row; `onChange(checked)` runs on a change. */
export function RenderMenuCheck({
    label,
    checked,
    onChange,
})
{
    const input = Render({
        tag: Tags.input,
        type: Values.checkboxType,
        checked,
    });
    input.addEventListener(
        menuConfig.events.change,
        () => onChange(input.checked),
    );
    const row = Render(
        {
            tag: Tags.check,
            className: Classes.check,
        },
        [
            input,
            Render({
                tag: Tags.span,
                textContent: label,
            }),
        ],
    );
    row.setAttribute(Attribute.role, Roles.check);
    return row;
}
