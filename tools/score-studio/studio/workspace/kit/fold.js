// One fold behaviour for every section label and menu heading: click the label and its
// section hides; the look stays.
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { BehaviourOf } from './components.js';
import { AfterFold, FoldedKeys } from './kitHost.js';

const { fold, menu } = kit;
const FOCUSABLE_TAB_INDEX = 0;
const pendingFocus = { key: null };

function applyFold(label, targets, key)
{
    const folded = FoldedKeys().has(key);
    for (const target of targets)
    {
        target.hidden = folded;
    }
    label.setAttribute(fold.expandedAttribute, String(!folded));
}

function toggleFold(label, targets, key)
{
    const folded = FoldedKeys();
    if (folded.has(key))
    {
        folded.delete(key);
    }
    else
    {
        folded.add(key);
    }
    applyFold(label, targets, key);
    AfterFold();
}

// A key press folds through a redraw that replaces the label, so the label with the same fold
// key takes the focus back.
function keepFocusAcrossRedraw(key)
{
    pendingFocus.key = key;
    setTimeout(() =>
    {
        pendingFocus.key = null;
    }, fold.refocusMs);
}

function takeFocusBack(label, key)
{
    if (pendingFocus.key !== key)
    {
        return;
    }
    requestAnimationFrame(() =>
    {
        if (!label.isConnected)
        {
            return;
        }
        pendingFocus.key = null;
        label.focus();
    });
}

function bindFoldEvents(label, key, onToggle)
{
    const behaviour = BehaviourOf(kit.componentNames.collapsible);
    label.addEventListener(DomEvent.Click, event =>
    {
        if (event.target.closest(behaviour.ignore))
        {
            return;
        }
        pendingFocus.key = null;
        event.stopPropagation();
        onToggle();
    });
    label.addEventListener(DomEvent.KeyDown, event =>
    {
        const isOwnKey = event.target === label && behaviour.keys.includes(event.key);
        if (event.defaultPrevented || !isOwnKey)
        {
            return;
        }
        event.preventDefault();
        keepFocusAcrossRedraw(key);
        onToggle();
    });
}

/** Makes a label fold its targets; returns the key and an apply() that repaints the fold. */
export function BindFold(label, targets, key)
{
    const behaviour = BehaviourOf(kit.componentNames.collapsible);
    label.style.cursor = fold.cursor;
    label.title = StudioText(behaviour.tipKey);
    label.tabIndex = FOCUSABLE_TAB_INDEX;
    label.setAttribute(fold.roleAttribute, fold.role);
    bindFoldEvents(label, key, () => toggleFold(label, targets, key));
    takeFocusBack(label, key);
    applyFold(label, targets, key);
    return {
        key,
        apply: () => applyFold(label, targets, key),
    };
}

function headTargets(children, headIndex)
{
    const targets = [];
    for (const next of children.slice(headIndex + 1))
    {
        if (next.classList.contains(menu.classes.head) || next.tagName === fold.separatorTag)
        {
            break;
        }
        targets.push(next);
    }
    return targets;
}

/** In a menu, a heading folds everything up to the next heading or divider. */
export function FoldMenuHeads(menuNode, scope)
{
    const children = [...menuNode.children];
    children.forEach((child, index) =>
    {
        if (!child.classList.contains(menu.classes.head))
        {
            return;
        }
        const targets = headTargets(children, index);
        if (targets.length > 0)
        {
            const key = [fold.menuKeyPrefix + scope, child.textContent].join(fold.keySeparator);
            BindFold(child, targets, key);
        }
    });
}
