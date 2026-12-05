// Lets a label control that is not a button (the + Add link) be reached with Tab and pressed with
// Enter or Space, as a button is.
import tools from '../config/sectionTools.json' with { type: 'json' };
import { DomEvent } from '../../kit/dom.js';

const { keyboard } = tools;

/** Makes the node focusable, announced as a button, and pressed by Enter or Space. */
export function MakeKeyboardOperable(node)
{
    const alreadyOperable = node.getAttribute(keyboard.roleAttribute) === keyboard.role;
    if (alreadyOperable || node.dataset[keyboard.boundDataKey])
    {
        return node;
    }
    node.dataset[keyboard.boundDataKey] = keyboard.boundValue;
    node.tabIndex = keyboard.tabIndex;
    node.setAttribute(keyboard.roleAttribute, keyboard.role);
    node.addEventListener(DomEvent.KeyDown, (event) =>
    {
        if (event.target !== node || !keyboard.keys.includes(event.key))
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        node.click();
    });
    return node;
}
