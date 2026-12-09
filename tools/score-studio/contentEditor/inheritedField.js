// One form line of a templated entry: an inherited value shows greyed and locked, with an Override
// box that makes it the entry's own. Entries without a template never come here.
import { El } from './dom.js';
import { RenderField } from './fieldRenderers.js';
import { InheritedFieldState } from './inheritedValue.js';
import { DomTag, InputType } from '../studio/kit/dom.js';

const CONTROL_SELECTOR = 'input, select, textarea, button';

function lockControls(control)
{
    const controls = [
        control,
        ...control.querySelectorAll(CONTROL_SELECTOR),
    ];
    for (const element of controls)
    {
        element.disabled = true;
    }
}

function overrideBox(ui, own, onOverride)
{
    const checkbox = El(DomTag.Input, {
        attributes: { type: InputType.checkbox },
        on: {
            change: () => onOverride(checkbox.checked),
        },
    });
    checkbox.checked = own;
    const { override, overrideTitle } = ui.text.templates;
    return El(DomTag.Label, { className: ui.classes.override, title: overrideTitle }, [
        checkbox,
        El(DomTag.Span, { text: override }),
    ]);
}

// `onOverride(ticked)` switches the field between inherited and own.
export function RenderInheritedField({
    registry,
    ui,
    field,
    entryValue,
    inherited,
    context,
    onOverride,
})
{
    const state = InheritedFieldState(entryValue, inherited, field.path);
    if (!state.canOverride)
    {
        return RenderField(registry, ui, field, state.value, context);
    }
    const wrapControl = (control) =>
    {
        if (!state.own)
        {
            lockControls(control);
        }
        return El(DomTag.Div, { className: ui.classes.inheritCell }, [
            control,
            overrideBox(ui, state.own, onOverride),
        ]);
    };
    const line = RenderField(registry, ui, field, state.value, context, wrapControl);
    line.classList.toggle(ui.classes.inherited, !state.own);
    return line;
}
