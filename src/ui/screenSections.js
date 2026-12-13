import config from '../../games/ashenspire/ui/settings/screenSections.json' with { type: 'json' };
import style from './screenSections.json' with { type: 'json' };

let observer;

function changed(region)
{
    return region.visible === false || region.order !== 0;
}

function projectOrder(parent, priorities)
{
    const original = [...parent.children].filter(child => priorities.has(child));
    const ordered = [...original].sort((left, right) => priorities.get(left) - priorities.get(right));
    for (const [index, current] of original.entries())
    {
        const next = ordered[index];
        if (next !== current)
        {
            const later = original.indexOf(next);
            parent.insertBefore(next, current);
            original.splice(later, 1);
            original.splice(index, 0, next);
        }
    }
}

function applyGroup(root, regions)
{
    const byParent = new Map();
    for (const region of regions)
    {
        for (const node of root.querySelectorAll(region.selector))
        {
            if (region.visible === false)
            {
                node.style.setProperty(style.display, style.none, style.priority);
            }
            const parent = node.parentNode;
            if (!parent)
            {
                continue;
            }
            const priorities = byParent.get(parent) ?? new Map();
            priorities.set(node, region.order);
            byParent.set(parent, priorities);
        }
    }
    for (const [parent, priorities] of byParent)
    {
        if (priorities.size > 1)
        {
            projectOrder(parent, priorities);
        }
    }
}

/**
 * Apply only configured departures from the game's built-in order and visibility.
 * @param {Document} root Mounted game document.
 * @param {object} screens Region lists for each screen.
 */
export function ApplyScreenSections(root, screens = config.screens)
{
    for (const regions of Object.values(screens))
    {
        if (regions.some(changed))
        {
            applyGroup(root, regions);
        }
    }
}

/** Apply authored regions to new screen mounts and modal replacements. */
export function InstallScreenSections()
{
    const active = Object.fromEntries(Object.entries(config.screens)
        .filter(([, regions]) => regions.some(changed)));
    if (!Object.keys(active).length || observer)
    {
        return;
    }
    const refresh = () => ApplyScreenSections(document, active);
    refresh();
    if (globalThis.MutationObserver)
    {
        observer = new MutationObserver(refresh);
        observer.observe(document.documentElement, { childList: true, subtree: true });
    }
}
