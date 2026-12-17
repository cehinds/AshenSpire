import config from '../config/propertyLayout.json' with { type: 'json' };
import { DomAttr, DomEvent, DomTag, InputType } from '../../kit/dom.js';
import { Button, Feedback, Field, Report, Select } from '../authorControls.js';
import { El } from '../kit/el.js';
import { CustomModal } from '../kit/modal.js';
import { MoveGroup, PinPolicy } from './propertyLayoutModel.js';

const { classes, words, glyphs, pin } = config;

function moveButton(entry, direction, slot, list)
{
    const button = Button(glyphs[direction], () => list.move(entry, slot), classes.move);
    button.disabled = slot < 0 || slot >= list.rows.length;
    button.title = [words[direction], entry.label].join(config.space);
    button.setAttribute(DomAttr.ariaLabel, button.title);
    return button;
}

function bindDrag(row, list, entry, index)
{
    row.draggable = true;
    row.addEventListener(DomEvent.DragStart, event =>
    {
        event.stopPropagation();
        list.dragging = entry;
    });
    row.addEventListener(DomEvent.DragOver, event =>
    {
        if (list.dragging && list.dragging !== entry)
        {
            event.preventDefault();
            row.classList.add(classes.over);
        }
    });
    row.addEventListener(DomEvent.DragLeave, () => row.classList.remove(classes.over));
    row.addEventListener(DomEvent.DragEnd, () =>
    {
        list.dragging = null;
        [...row.parentElement?.children ?? []].forEach(node => node.classList.remove(classes.over));
    });
    row.addEventListener(DomEvent.Drop, event =>
    {
        if (list.dragging)
        {
            event.preventDefault();
            event.stopPropagation();
            list.move(list.dragging, index);
        }
    });
}

function groupRow(list, entry, index)
{
    const row = El(DomTag.Div, classes.row);
    const label = El(DomTag.Label, classes.name);
    const check = El(DomTag.Input, classes.check);
    check.type = InputType.checkbox;
    check.checked = !entry.hidden;
    check.addEventListener(DomEvent.Change, () =>
    {
        entry.hidden = !check.checked;
        list.validate();
    });
    label.append(check, El(DomTag.Span, '', entry.label));
    row.append(
        El(DomTag.Span, classes.drag, glyphs.drag),
        label,
        moveButton(entry, config.up, index - 1, list),
        moveButton(entry, config.down, index + 1, list),
    );
    bindDrag(row, list, entry, index);
    return row;
}

function drawList(view, scope, stack)
{
    const list = {
        rows: view.groups[scope],
        validate: view.validate,
        move(entry, target)
        {
            view.groups[scope] = MoveGroup(list.rows, list.rows.indexOf(entry), target);
            drawList(view, scope, stack);
            stack.children[target]?.querySelector(config.selectors.control)?.focus();
        },
    };
    stack.replaceChildren(...list.rows.map((entry, index) => groupRow(list, entry, index)));
}

function render(view)
{
    view.groupsNode.replaceChildren();
    for (const [scope, rows] of Object.entries(view.groups))
    {
        if (rows.length)
        {
            const stack = El(DomTag.Div, classes.stack);
            drawList(view, scope, stack);
            view.groupsNode.append(El(DomTag.Div, classes.overview, words[scope]), stack);
        }
    }
    view.validate();
}

function reset(view, context)
{
    view.reset = true;
    view.policy.value = pin.default;
    view.groups = structuredClone(context.defaults);
    if (view.columns)
    {
        view.columns.value = context.columns.initial;
    }
    render(view);
}

function validateLayout(view, feedback)
{
    const rows = Object.entries(view.groups)
        .filter(([scope]) => scope !== config.scopes.fields)
        .flatMap(([, entries]) => entries);
    const valid = !rows.length || rows.some(row => !row.hidden);
    Report(feedback, valid ? '' : words.invalid, !valid);
    if (view.confirm)
    {
        view.confirm.disabled = !valid;
    }
    return valid;
}

function fill(box, context)
{
    const feedback = Feedback();
    const view = {
        groups: structuredClone(context.groups),
        groupsNode: El(DomTag.Div, classes.list),
        policy: Select(pin.choices, PinPolicy()),
        validate: () => validateLayout(view, feedback),
    };
    const footer = El(DomTag.Div, classes.footer);
    footer.append(Button(words.reset, () => reset(view, context)), feedback);
    box.classList.add(classes.dialog);
    box.append(view.groupsNode);
    if (context.columns)
    {
        view.columns = Select(context.columns.choices, context.columns.value);
        box.append(Field(words.columns, view.columns));
    }
    box.append(Field(words.pinPolicy, view.policy), footer);
    render(view);
    return {
        read: () => ({
            pin: view.policy.value,
            groups: view.groups,
            reset: view.reset,
            columns: view.columns?.value,
        }),
        canClose: result => !result || view.validate(),
        focus(confirm)
        {
            view.confirm = confirm;
            (box.querySelector(config.selectors.control) ?? view.policy).focus();
        },
    };
}

/** Opens a personal, isolated layout draft. Escape and Cancel return null. */
export function EditLayout(context)
{
    return CustomModal({
        title: words.title,
        text: words.description,
        confirm: words.apply,
        fill: box => fill(box, context),
    });
}
