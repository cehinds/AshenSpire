// Adaptive "..." overflow dropdown for horizontal tab strips (Code tabs and center Well tabs):
// when the center pane narrows (for example when a side dock is expanded and pinned), excess
// non-active tabs fold into a "..." menu instead of being clipped or covered by the neighbour.
import config from './tabStripOverflow.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { El } from '../kit/el.js';
import { BindMenu } from '../kit/menu.js';

const { textKeys, zero, one } = config;

function hideOrderOf(tabs)
{
    const activeIndex = tabs.findIndex((tab) => tab.classList.contains(config.activeClass));
    const pivot = activeIndex >= zero
        ? activeIndex
        : zero;
    const after = tabs.slice(pivot + one).reverse();
    const before = tabs.slice(zero, pivot);
    return [...after, ...before];
}

function defaultMenuItem(tab)
{
    const labelNode = tab.querySelector(config.labelSelector);
    const label = labelNode?.textContent || tab.title || config.emptyText;
    return {
        label,
        hint: tab.title && tab.title !== label
            ? tab.title
            : undefined,
        run: () => tab.click(),
    };
}

/**
 * Measures `strip` and hides non-active tabs (rightmost first, then leftmost, never the active
 * tab) until `strip.scrollWidth <= strip.clientWidth`, unhiding `overflowButton` whenever at least
 * one tab is folded. Returns the hidden tabs in their natural strip order.
 */
export function FitTabStrip(strip, { tabSelector, overflowButton })
{
    strip.classList?.remove(config.tightClass);
    const tabs = [...strip.querySelectorAll(tabSelector)];
    tabs.forEach((tab) =>
    {
        tab.hidden = false;
    });
    if (overflowButton)
    {
        overflowButton.hidden = true;
    }
    if (!tabs.length || strip.clientWidth <= zero || strip.scrollWidth <= strip.clientWidth)
    {
        return [];
    }
    if (overflowButton)
    {
        overflowButton.hidden = false;
    }
    const hiddenSet = new Set();
    for (const candidate of hideOrderOf(tabs))
    {
        if (strip.scrollWidth <= strip.clientWidth)
        {
            break;
        }
        candidate.hidden = true;
        hiddenSet.add(candidate);
    }
    const hidden = tabs.filter((tab) => hiddenSet.has(tab));
    if (overflowButton)
    {
        overflowButton.hidden = hidden.length === zero;
        if (hidden.length > zero)
        {
            overflowButton.title = StudioText(textKeys.tip, { count: hidden.length });
        }
    }
    if (strip.scrollWidth > strip.clientWidth)
    {
        strip.classList?.add(config.tightClass);
    }
    return hidden;
}

/**
 * Mounts a "..." overflow button on `strip` before `insertBefore` (or at the end) and keeps the
 * strip fitted automatically on resize via ResizeObserver.
 */
export function InstallTabStripOverflow(
    strip,
    {
        tabSelector,
        insertBefore = null,
        menuItemFor = defaultMenuItem,
    },
)
{
    const button = El(config.buttonTag, config.buttonClass, config.glyph);
    button.type = config.buttonType;
    button.hidden = true;
    button.setAttribute(config.ariaLabelAttr, StudioText(textKeys.label));
    if (insertBefore && insertBefore.parentElement === strip)
    {
        strip.insertBefore(button, insertBefore);
    }
    else
    {
        strip.append(button);
    }
    let hiddenTabs = [];
    BindMenu(button, () => hiddenTabs.map(menuItemFor));
    const refit = () =>
    {
        if (!strip.isConnected)
        {
            return;
        }
        hiddenTabs = FitTabStrip(strip, {
            tabSelector,
            overflowButton: button,
        });
    };
    if (typeof ResizeObserver !== typeof undefined)
    {
        const observer = new ResizeObserver(() =>
        {
            if (!strip.isConnected)
            {
                observer.disconnect();
                return;
            }
            refit();
        });
        observer.observe(strip);
    }
    if (typeof requestAnimationFrame !== typeof undefined)
    {
        requestAnimationFrame(refit);
    }
    return {
        button,
        refit,
    };
}
