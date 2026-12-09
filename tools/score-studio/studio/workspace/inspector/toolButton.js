// The small parts every section label is made of: a ghost button with an icon and a word, and
// the place chrome goes (before the pin the dock menu's drag adds last).
import inspector from '../config/inspector.json' with { type: 'json' };
import tools from '../config/sectionTools.json' with { type: 'json' };
import { El } from '../kit/el.js';
import { DomAttr, DomTag } from '../../kit/dom.js';

const { classes } = inspector;

/** Puts nodes in the label, before the pin the dock menu's drag adds last. */
export function AppendToLabel(label, ...nodes)
{
    const pin = label.querySelector(inspector.selectors.pin);
    if (pin)
    {
        pin.before(...nodes);
        return;
    }
    label.append(...nodes);
}

/** Gives a section label's button the pin's blue look; flashing adds the soft blue ground. */
export function AccentStyle(button, flashing = false)
{
    Object.assign(button.style, tools.toolStyle.rest);
    if (flashing)
    {
        Object.assign(button.style, tools.toolStyle.flashing);
    }
    return button;
}

/** A ghost button with an icon and a word; narrow panes keep only the icon. */
export function ToolButton(icon, word, extraClass)
{
    const button = El(DomTag.Button, `${classes.toolButton} ${extraClass}`.trim());
    button.append(
        El(DomTag.Span, classes.toolIcon, icon),
        El(DomTag.Span, classes.toolWord, ` ${word}`),
    );
    button.setAttribute(DomAttr.ariaLabel, word);
    return AccentStyle(button);
}
