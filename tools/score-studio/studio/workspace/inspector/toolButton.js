// The small parts every section label is made of: a ghost button with an icon and a word, and
// the place chrome goes (before the pin the dock menu's drag adds last).
import inspector from '../config/inspector.json' with { type: 'json' };
import { El } from '../kit/el.js';

const { classes, tags, attributes } = inspector;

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

/** A ghost button with an icon and a word; narrow panes keep only the icon. */
export function ToolButton(icon, word, extraClass)
{
    const button = El(tags.button, `${classes.toolButton} ${extraClass}`.trim());
    button.append(
        El(tags.span, classes.toolIcon, icon),
        El(tags.span, classes.toolWord, ` ${word}`),
    );
    button.setAttribute(attributes.ariaLabel, word);
    return button;
}
