// The workspace's dialogs: one for confirm, rename and pick-many, and one form dialog with
// text, long text, dropdown and checkbox rows. Each resolves with the answer, or the cancel value.
import { Documents } from '../documents/host.js';
import kit from '../config/kit.json' with { type: 'json' };
import { ConfigureSurface, policySelectors } from '../systems/surfaces.js';
import { StudioText } from '../../../studioText.js';
import {
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import { BehaviourOf, MakeComponent } from './components.js';
import { El } from './el.js';
import { KitFrame } from './kitHost.js';
import { CloseMenu, ReturnFocusTo } from './menu.js';

const { modal, textKeys } = kit;
const { classes, rowTypes } = modal;
const NONE = 0;
const FIRST = 0;
const NEXT = 1;
const PREVIOUS = -1;
const NOT_FOUND = -1;
const LAST = -1;
const REMOVE_ONE = 1;
const openBoxes = [];
const NONE_OPEN = 0;

function createShell(title, text)
{
    const backdrop = El(DomTag.Div, classes.backdrop);
    const box = MakeComponent(kit.componentNames.modal);
    box.setAttribute(modal.roleAttribute, modal.role);
    box.append(El(DomTag.Heading3, '', title));
    if (text)
    {
        box.append(El(DomTag.Paragraph, classes.paragraph, text));
    }
    return { backdrop, box };
}

function buildButtons(spec, finish, content)
{
    const dangerClass = spec.danger
        ? ` ${classes.danger}`
        : '';
    const style = content.actions ? classes.button : classes.primary + dangerClass;
    const confirm = El(DomTag.Button, style, spec.confirm);
    confirm.addEventListener(DomEvent.Click, () => finish(content.read()));
    const buttons = El(DomTag.Div, classes.buttons);
    if (content.feedback)
    {
        buttons.append(content.feedback);
    }
    if (spec.cancelLabel)
    {
        const cancel = El(DomTag.Button, classes.button, spec.cancelLabel);
        cancel.addEventListener(DomEvent.Click, () => finish(spec.cancelValue));
        buttons.append(cancel);
    }
    if (spec.alternateLabel)
    {
        const alternate = El(DomTag.Button, classes.button, spec.alternateLabel);
        alternate.addEventListener(DomEvent.Click, () => finish(spec.alternateValue));
        buttons.append(alternate);
    }
    buttons.append(confirm);
    if (content.actions)
    {
        buttons.append(content.actions);
    }
    return { buttons, confirm };
}

function focusablesOf(box)
{
    return [...box.querySelectorAll(modal.focusableSelector)].filter((node) =>
        !node.disabled && node.getAttribute(modal.tabIndexAttribute) !== modal.skippedTabIndex
        && (!node.getClientRects || node.getClientRects().length > 0)
        && !node.closest?.(policySelectors.inactive));
}

// Tab and Shift+Tab stay inside the dialog: past either end they wrap to the other.
function trapTab(box, event)
{
    const focusables = focusablesOf(box);
    event.preventDefault();
    if (focusables.length === NONE)
    {
        return;
    }
    const at = focusables.indexOf(document.activeElement);
    const step = event.shiftKey
        ? PREVIOUS
        : NEXT;
    const next = at === NOT_FOUND
        ? FIRST
        : (at + step + focusables.length) % focusables.length;
    focusables[next].focus();
}

function submitsOnEnter(event)
{
    return modal.enterSubmitTags.includes(event.target?.tagName);
}

function keyHandler(content, finish, confirm, box)
{
    const behaviour = BehaviourOf(kit.componentNames.modal);
    return event =>
    {
        if (event.defaultPrevented || event.isComposing || openBoxes.at(LAST) !== box)
        {
            return;
        }
        if (event.key === KeyName.Escape && behaviour.closeOnEsc)
        {
            event.preventDefault();
            finish(null);
        }
        if (event.key === modal.tabKey)
        {
            trapTab(box, event);
        }
        if (event.key === KeyName.Enter && content.enterConfirms && submitsOnEnter(event))
        {
            confirm.click();
        }
    };
}

function bindBackdrop(backdrop, finish, policy)
{
    const behaviour = BehaviourOf(kit.componentNames.modal);
    backdrop.addEventListener(DomEvent.Click, event =>
    {
        if (event.target === backdrop && behaviour.closeOnBackdrop && policy.dismiss)
        {
            finish(null);
        }
    });
}

/** True while any dialog of the kit is open, so a floating popup leaves the keys to it. */
export function IsModalOpen()
{
    return openBoxes.length > NONE_OPEN;
}

// Opens a dialog: spec.fill(box) adds the content and returns { read, focus, enterConfirms }.
function runDialog(spec)
{
    return new Promise(resolve =>
    {
        CloseMenu();
        const host = spec.documentKey ? Documents() : null;
        if (host?.entries.has(spec.documentKey))
        {
            host.Select(spec.documentKey);
            resolve(null);
            return;
        }
        const opener = document.activeElement;
        const shell = createShell(spec.title, spec.text);
        const content = spec.fill(shell.box);
        const policy = host ? null : ConfigureSurface(shell, spec.title);
        const finish = value =>
        {
            if (content.canClose && !content.canClose(value))
            {
                return;
            }
            if (host)
            {
                content.dispose?.();
                host.Remove(spec.documentKey);
                if (!host.entries.size)
                {
                    ReturnFocusTo(opener);
                }
                resolve(value);
                return;
            }
            const at = openBoxes.indexOf(shell.box);
            if (at !== NOT_FOUND)
            {
                openBoxes.splice(at, REMOVE_ONE);
            }
            shell.backdrop.remove();
            document.removeEventListener(DomEvent.KeyDown, onKey);
            ReturnFocusTo(opener);
            resolve(value);
        };
        const { buttons, confirm } = buildButtons(spec, finish, content);
        const onKey = keyHandler(content, finish, confirm, shell.box);
        shell.box.append(buttons);
        if (host)
        {
            host.Add(spec.documentKey, spec.title, shell.box, () => finish(spec.cancelValue));
            content.focus(confirm, () => finish(spec.cancelValue));
            return;
        }
        openBoxes.push(shell.box);
        shell.backdrop.append(shell.box);
        bindBackdrop(shell.backdrop, finish, policy);
        document.addEventListener(DomEvent.KeyDown, onKey);
        KitFrame().append(shell.backdrop);
        content.focus(confirm, () => finish(spec.cancelValue));
    });
}

function dialogDefaults(options)
{
    return {
        confirm: StudioText(textKeys.modalOk),
        danger: false,
        cancelLabel: StudioText(textKeys.modalCancel),
        cancelValue: null,
        ...options,
    };
}

function buildInput(box, value)
{
    const field = El(DomTag.Input, classes.control);
    field.value = value;
    box.append(field);
    return field;
}

function buildFieldRows(box, fields)
{
    const rows = [];
    for (const [name, value] of fields || [])
    {
        const row = El(DomTag.Label, classes.row);
        const field = El(DomTag.Input, classes.control);
        field.value = value;
        rows.push([name, field]);
        row.append(El(DomTag.Span, classes.key, name), field);
        box.append(row);
    }
    return rows;
}

function buildPicks(box, choices)
{
    const picks = [];
    for (const choice of choices || [])
    {
        const row = El(DomTag.Label, classes.item);
        const check = El(DomTag.Input);
        check.type = modal.checkboxType;
        check.checked = true;
        picks.push([choice, check]);
        row.append(check, El(DomTag.Span, '', choice));
        box.append(row);
    }
    return picks;
}

function modalAnswer(options, field, fieldRows, picks)
{
    if (field)
    {
        return field.value.trim();
    }
    if (fieldRows.length > 0)
    {
        return Object.fromEntries(fieldRows.map(([name, row]) => [name, row.value]));
    }
    return options.choices
        ? picks.filter(([, check]) => check.checked).map(([name]) => name)
        : true;
}

function fillModal(options)
{
    return box =>
    {
        if (options.pre)
        {
            box.classList.add(classes.wide);
            box.append(El(DomTag.Pre, classes.pre, options.pre));
        }
        const field = options.input === undefined
            ? null
            : buildInput(box, options.input);
        if (options.fields)
        {
            box.classList.add(classes.wide);
        }
        const fieldRows = buildFieldRows(box, options.fields);
        const picks = buildPicks(box, options.choices);
        return {
            enterConfirms: Boolean(field) || fieldRows.length > 0,
            read: () => modalAnswer(options, field, fieldRows, picks),
            focus: confirm =>
            {
                (field || fieldRows[0]?.[1] || confirm).focus();
                field?.select?.();
            },
        };
    };
}

/**
 * One dialog for confirm, rename and pick-many. options: title, text, pre, input, choices, fields,
 * confirm, danger, cancelLabel, cancelValue, and an optional third button alternateLabel that
 * resolves alternateValue. Resolves with the answer, or the cancel value.
 */
export function Modal(options)
{
    const spec = dialogDefaults(options);
    return runDialog({ ...spec, fill: fillModal(spec) });
}

function buildFormInput(row)
{
    if (row.type === rowTypes.select)
    {
        const select = El(DomTag.Select, classes.control);
        row.options.forEach(option => select.append(El(DomTag.Option, '', option)));
        select.value = row.value;
        return select;
    }
    if (row.type === rowTypes.textarea)
    {
        const area = El(DomTag.TextArea, classes.control);
        area.value = row.value;
        return area;
    }
    const isCheck = row.type === rowTypes.check;
    const input = El(DomTag.Input, isCheck ? '' : classes.control);
    if (isCheck)
    {
        input.type = modal.checkboxType;
        input.checked = Boolean(row.value);
        return input;
    }
    input.type = modal.textType;
    input.value = row.value;
    return input;
}

/** One form row: its label element and a read() for its value. */
export function FormRow(row)
{
    const isCheck = row.type === rowTypes.check;
    const checkClass = isCheck
        ? ` ${classes.checkRow}`
        : '';
    const line = El(DomTag.Label, classes.row + checkClass);
    if (row.tip)
    {
        line.title = row.tip;
    }
    const input = buildFormInput(row);
    line.append(El(DomTag.Span, classes.key, row.label), input);
    return {
        line,
        read: () => isCheck
            ? input.checked
            : input.value,
    };
}

function fillForm(rows)
{
    return box =>
    {
        box.classList.add(classes.wide, classes.formModal);
        const readers = [];
        for (const row of rows)
        {
            if (row.type === rowTypes.head)
            {
                box.append(El(DomTag.Div, classes.sectionLabel, row.label));
                continue;
            }
            const built = FormRow(row);
            box.append(built.line);
            readers.push([row.key, built.read]);
        }
        return {
            enterConfirms: true,
            read: () => Object.fromEntries(readers.map(([key, read]) => [key, read()])),
            focus: confirm => confirm.focus(),
        };
    };
}

/** A form dialog: options title, text, rows, confirm, danger. Resolves to the values, or null. */
export function FormModal(options)
{
    const spec = dialogDefaults(options);
    return runDialog({ ...spec, fill: fillForm(spec.rows) });
}

/**
 * A dialog whose content is yours: options title, text, confirm, danger and fill(box), which adds
 * the content and returns { read, focus, enterConfirms }. An empty cancelLabel hides Cancel.
 */
export function CustomModal(options)
{
    return runDialog(dialogDefaults(options));
}
