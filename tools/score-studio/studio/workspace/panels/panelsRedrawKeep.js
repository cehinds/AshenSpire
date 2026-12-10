// Keeps what the user was doing across an in-place redraw of one pane: the scroll position of
// every scrolled element inside it, and which element held focus. Elements are matched by their
// child-index path, so the fresh pane must be built the same way as the one it replaces.

function pathTo(root, target)
{
    const path = [];
    let node = target;
    while (node && node !== root)
    {
        const parent = node.parentElement;
        if (!parent)
        {
            return null;
        }
        path.unshift([...parent.children].indexOf(node));
        node = parent;
    }
    return node === root
        ? path
        : null;
}

function followPath(root, path)
{
    return path.reduce((node, index) => node?.children?.[index] ?? null, root);
}

function collectScrolls(node, path, found)
{
    if (node.scrollTop || node.scrollLeft)
    {
        found.push({
            path,
            top: node.scrollTop,
            left: node.scrollLeft,
        });
    }
    [...(node.children ?? [])].forEach((child, index) =>
    {
        collectScrolls(
            child,
            [...path, index],
            found,
        );
    });
    return found;
}

function focusState(root, activeElement)
{
    const path = activeElement
        ? pathTo(root, activeElement)
        : null;
    if (!path || !path.length)
    {
        return null;
    }
    return {
        path,
        selectionStart: activeElement.selectionStart,
        selectionEnd: activeElement.selectionEnd,
    };
}

/** Notes the scroll positions and the focused element inside a pane about to be redrawn. */
export function CaptureRedrawState(root, activeElement)
{
    return {
        scrolls: collectScrolls(
            root,
            [],
            [],
        ),
        focus: focusState(root, activeElement),
    };
}

function restoreFocus(root, focus)
{
    const element = focus && followPath(root, focus.path);
    if (!element?.focus)
    {
        return;
    }
    element.focus({ preventScroll: true });
    if (Number.isInteger(focus.selectionStart) && element.setSelectionRange)
    {
        element.setSelectionRange(focus.selectionStart, focus.selectionEnd);
    }
}

/** Puts the noted scroll positions and focus onto the fresh pane that replaced the old one. */
export function RestoreRedrawState(root, state)
{
    state.scrolls.forEach((entry) =>
    {
        const element = followPath(root, entry.path);
        if (!element)
        {
            return;
        }
        element.scrollTop = entry.top;
        element.scrollLeft = entry.left;
    });
    restoreFocus(root, state.focus);
}

