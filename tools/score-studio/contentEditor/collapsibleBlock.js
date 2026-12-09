// A foldable section of a dialog: a header with a caret, a title with its count, and actions on
// the right, over a body. Empty sections start folded; the count follows the body as it changes.
import names from './domNames.json' with { type: 'json' };
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { El } from './dom.js';
import { DomEvent, DomTag } from '../studio/kit/dom.js';

const ARIA_EXPANDED = names.ariaExpanded;
const ROLE = names.role;
const BUTTON_ROLE = names.buttonRole;
const TAB_INDEX = names.tabIndex;
const FOCUSABLE = names.focusable;
const TOGGLE_KEYS = names.toggleKeys;
const OBSERVED = {
    childList: true,
    subtree: true,
};

function stopOut(node, eventNames)
{
    for (const eventName of eventNames)
    {
        node.addEventListener(eventName, (event) => event.stopPropagation());
    }
}

/**
 * One foldable block. `getCount()` gives the number shown after the title; `settings` holds
 * the classes, glyphs and the title template from config.
 */
export function CollapsibleBlock({
    title,
    tooltip,
    getCount,
    actions,
    body,
    settings,
})
{
    const { classes, glyphs, titleTemplate } = settings;
    const caret = El(DomTag.Span, { className: classes.blockCaret });
    const label = El(DomTag.Span, { className: classes.blockTitle });
    const actionBar = El(DomTag.Span, { className: classes.blockActions }, actions);
    stopOut(actionBar, [DomEvent.Click, DomEvent.KeyDown]);
    const head = El(
        DomTag.Div,
        {
            className: classes.blockHead,
            title: tooltip,
            attributes: {
                [ROLE]: BUTTON_ROLE,
                [TAB_INDEX]: FOCUSABLE,
            },
        },
        [
            caret,
            label,
            actionBar,
        ],
    );
    const bodyHost = El(DomTag.Div, { className: classes.blockBody }, body);
    const refresh = () =>
    {
        label.textContent = FillTemplate(titleTemplate, {
            title,
            count: getCount(),
        });
    };
    const setOpen = (isOpen) =>
    {
        bodyHost.hidden = !isOpen;
        head.setAttribute(ARIA_EXPANDED, String(isOpen));
        caret.textContent = isOpen
            ? glyphs.open
            : glyphs.closed;
    };
    head.addEventListener(DomEvent.Click, () => setOpen(bodyHost.hidden));
    actionBar.addEventListener(DomEvent.Click, () => setOpen(true));
    head.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (TOGGLE_KEYS.includes(event.key))
        {
            event.preventDefault();
            setOpen(bodyHost.hidden);
        }
    });
    new MutationObserver(refresh).observe(bodyHost, OBSERVED);
    refresh();
    setOpen(getCount() > 0);
    return El(DomTag.Div, { className: classes.block }, [head, bodyHost]);
}
