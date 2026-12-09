// The Auto button and back / forward arrows of a field, over its value history. The arrows
// show once the field holds two values; Alt+Left and Alt+Right step while it has focus.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import config from './autoField.json' with { type: 'json' };
import { Button, El } from './dom.js';
import { FieldHistory } from './autoFieldHistory.js';
import { DomEvent, DomTag } from '../studio/kit/dom.js';

const ARIA_LABEL = config.ariaLabel;
const KEY_BACK = config.keyBack;
const KEY_FORWARD = config.keyForward;
const NEXT_POSITION = 1;

function iconButton(className, glyph, tip, onClick)
{
    const button = Button(glyph, className, onClick, tip);
    button.setAttribute(ARIA_LABEL, tip);
    return button;
}

/**
 * Wires `control` (an input or textarea) and returns the buttons to place beside its label.
 * `next()` gives the value an Auto press writes; `settings` holds classes, glyphs and words.
 */
export function AutoField({
    control,
    next,
    settings,
    onValue,
})
{
    const { classes, glyphs, words } = settings;
    const history = new FieldHistory(control.value);
    const show = (value) =>
    {
        control.value = value;
        control.dispatchEvent(new Event(DomEvent.Input, { bubbles: true }));
        onValue?.(value);
        sync();
    };
    const back = iconButton(classes.stepButton, glyphs.back, words.back, () => show(history.BackFrom(control.value)));
    const forward = iconButton(
        classes.stepButton,
        glyphs.forward,
        words.forward,
        () => show(history.ForwardFrom(control.value)),
    );
    const sync = () =>
    {
        back.hidden = !history.canStep;
        forward.hidden = !history.canStep;
        back.disabled = !history.canBack;
        forward.disabled = !history.canForward;
        const position = {
            position: history.index + NEXT_POSITION,
            count: history.count,
        };
        back.title = FillTemplate(words.back, position);
        forward.title = FillTemplate(words.forward, position);
    };
    const auto = iconButton(classes.autoButton, glyphs.auto, words.auto, () =>
    {
        history.Push(control.value);
        history.Push(next());
        show(history.value);
    });
    control.addEventListener(DomEvent.Change, () =>
    {
        history.Push(control.value);
        sync();
    });
    control.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (!event.altKey || ![KEY_BACK, KEY_FORWARD].includes(event.key))
        {
            return;
        }
        event.preventDefault();
        show(event.key === KEY_BACK
            ? history.BackFrom(control.value)
            : history.ForwardFrom(control.value));
    });
    sync();
    return El(DomTag.Span, { className: classes.autoButtons }, [back, auto, forward]);
}
