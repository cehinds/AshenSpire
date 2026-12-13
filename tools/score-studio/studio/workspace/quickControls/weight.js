import config from './config.json' with { type: 'json' };
import { DomAttr, DomEvent, DomTag, InputType, KeyName } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { Button, Field } from '../authorControls.js';
import { OpenAnchoredSurface, SurfaceKinds } from '../../kit/floatingSurface.js';

const {
    classes,
    weights: words,
    symbols,
    aria,
    selectors,
} = config;
let release;

function mount(anchor, panel)
{
    release?.();
    const layer = anchor.closest(selectors.layer) || document.body;
    layer.append(panel);
    anchor.setAttribute(aria.expanded, String(true));
    function close()
    {
        stop();
        panel.remove();
        anchor.setAttribute(aria.expanded, String(false));
        release = null;
    }
    const stop = OpenAnchoredSurface(
        anchor,
        panel,
        { variant: SurfaceKinds.editor, close },
    );
    release = close;
    return () =>
    {
        close();
        anchor.focus({ preventScroll: true });
    };
}

function save(
    input,
    draft,
    original,
    close,
)
{
    if (!input.isConnected || input.disabled || input.value !== original)
    {
        draft.setCustomValidity(words.stale);
    }
    if (!draft.reportValidity())
    {
        return;
    }
    close();
    if (draft.valueAsNumber !== input.valueAsNumber)
    {
        input.value = draft.value;
        input.dispatchEvent(new Event(DomEvent.Change, { bubbles: true }));
    }
}

function header(row)
{
    return [
        El(
            DomTag.Strong,
            classes.header,
            row.label,
        ),
        El(
            DomTag.Div,
            classes.note,
            row.note || words.description,
        ),
    ];
}

function editor(
    anchor,
    input,
    row,
)
{
    const panel = El(DomTag.Div, classes.form);
    panel.setAttribute(DomAttr.role, aria.dialog);
    panel.setAttribute(DomAttr.ariaLabel, anchor.getAttribute(DomAttr.ariaLabel));
    const original = input.value;
    const draft = input.cloneNode(false);
    draft.removeAttribute(aria.shortcut);
    draft.title = '';
    draft.required = true;
    draft.className = classes.value;
    draft.value = original;
    const actions = El(DomTag.Div, classes.actions);
    const confirm = () =>
        save(
            input,
            draft,
            original,
            close,
        );
    actions.append(Button(words.cancel, () => close()), Button(words.confirm, confirm));
    panel.append(
        ...header(row),
        Field(words.title, draft),
        actions,
    );
    const close = mount(anchor, panel);
    bindConfirm(draft, confirm);
}

function bindConfirm(draft, confirm)
{
    draft.onkeydown = event =>
    {
        if (event.key === KeyName.Enter)
        {
            event.preventDefault();
            confirm();
        }
    };
    draft.focus();
    draft.select();
}

/**
 * Pair an inline signed input with a cancellable editor using the same change handler.
 * @param {HTMLInputElement} input Bound value.
 * @param {object} row Display label and units for the underlying scoring input.
 * @returns {HTMLElement} Compact weight control.
 */
export function WeightEditor(input, row)
{
    const wrapper = El(DomTag.Div, classes.weight);
    const button = El(
        DomTag.Button,
        classes.button,
        symbols.weight,
    );
    button.type = InputType.button;
    button.title = [words.edit, row.label].join(symbols.label);
    button.setAttribute(DomAttr.ariaLabel, button.title);
    button.setAttribute(aria.popup, aria.dialog);
    button.setAttribute(aria.expanded, String(false));
    input.setAttribute(aria.shortcut, words.shortcut);
    bind(
        button,
        input,
        row,
    );
    wrapper.append(input, button);
    return wrapper;
}

function bind(
    button,
    input,
    row,
)
{
    const open = () =>
    {
        if (!input.disabled && !input.readOnly)
        {
            editor(
                button,
                input,
                row,
            );
        }
    };
    button.onclick = event =>
    {
        event.preventDefault();
        event.stopPropagation();
        open();
    };
    input.addEventListener(DomEvent.KeyDown, event =>
    {
        if (event.altKey && event.key === KeyName.Enter)
        {
            event.preventDefault();
            event.stopPropagation();
            open();
        }
    });
}
