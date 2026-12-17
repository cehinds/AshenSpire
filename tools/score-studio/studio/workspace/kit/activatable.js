// A plain element that acts like a button: Tab reaches it, Enter or Space clicks it.
import kit from '../config/kit.json' with { type: 'json' };
import { DomEvent, KeyName } from '../../kit/dom.js';

const { activatable } = kit;
const ACTIVATE_KEYS = [KeyName.Enter, KeyName.Space];

/** Makes the element reachable by Tab and clickable from the keyboard; returns it. */
export function MakeActivatable(node, label)
{
    node.tabIndex = activatable.tabIndex;
    node.setAttribute(activatable.roleAttribute, activatable.role);
    if (label)
    {
        node.setAttribute(activatable.labelAttribute, label);
    }
    node.addEventListener(DomEvent.KeyDown, (event) =>
    {
        const isOwnKey = event.target === node && ACTIVATE_KEYS.includes(event.key);
        if (!isOwnKey)
        {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        node.click();
    });
    return node;
}
