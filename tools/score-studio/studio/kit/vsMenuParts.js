// Small render helpers for the entries of a VsMenu: heading, item, separator and check row.
import menuConfig from './vsMenu.json' with { type: 'json' };
import { Render } from '../../dialogKit.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from './dom.js';

const {
    classes: Classes,
    roles: Roles,
    values: Values,
} = menuConfig;

export function RenderMenuHead(label)
{
    return Render({
        tag: DomTag.Div,
        className: Classes.head,
        textContent: label,
    });
}

export function RenderMenuSeparator()
{
    return Render({
        tag: DomTag.Div,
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
        tag: DomTag.Button,
        type: InputType.button,
        className: classNames.join(Values.classSeparator),
        disabled,
        title,
    });
    item.setAttribute(DomAttr.role, Roles.item);
    item.append(
        Render({
            tag: DomTag.Span,
            textContent: label,
        }),
        Render({
            tag: DomTag.Span,
            className: Classes.muted,
            textContent: hint,
        }),
    );
    item.addEventListener(DomEvent.Click, onPick);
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
        tag: DomTag.Input,
        type: InputType.checkbox,
        checked,
    });
    input.addEventListener(
        DomEvent.Change,
        () => onChange(input.checked),
    );
    const row = Render(
        {
            tag: DomTag.Label,
            className: Classes.check,
        },
        [
            input,
            Render({
                tag: DomTag.Span,
                textContent: label,
            }),
        ],
    );
    row.setAttribute(DomAttr.role, Roles.check);
    return row;
}
