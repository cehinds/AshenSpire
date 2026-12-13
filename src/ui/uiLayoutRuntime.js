// src/ui/uiLayoutRuntime.js — config-driven runtime projection of per-breakpoint UI layout
// overrides from `uiConfig.presentation.screenLayouts` onto `[data-component]` nodes,
// plus `window.uiLayout` programmatic API registration.
import { InstallScreenSections } from './screenSections.js';
import { uiConfig } from '../config/generated/ui.js';
import { CreateUiLayoutApi } from '../model/uiLayoutApi.js';

function runtimeSettings()
{
    return uiConfig.presentation.screenLayouts.behavior.runtime;
}

let activeObserver = null;
let runtimeApi = null;

function activeFormFactor()
{
    const cfg = runtimeSettings();
    if (typeof document === 'undefined')
    {
        return cfg.defaultBreakpoint;
    }
    return document.documentElement?.getAttribute(cfg.formFactorAttr) || cfg.defaultBreakpoint;
}

/** Clears all runtime layout overrides previously applied to `node`. */
export function ClearNodeLayoutOverride(node)
{
    if (!node?.style)
    {
        return;
    }
    const cfg = runtimeSettings();
    const descriptors = cfg.geometryDescriptors;
    for (const desc of descriptors)
    {
        node.style.removeProperty(desc.cssVar);
        if (node.dataset?.[desc.flag] === cfg.flagOn)
        {
            node.style.removeProperty(desc.styleProp);
        }
    }
    if (node.dataset?.[cfg.positionDatasetKey] === cfg.flagOn)
    {
        node.style.removeProperty(cfg.positionStyleProp);
    }
    for (const flag of new Set(descriptors.map(desc => desc.flag)))
    {
        if (node.dataset?.[flag] === cfg.flagOn)
        {
            delete node.dataset[flag];
        }
    }
    node.style.removeProperty(cfg.anchorCssVar);
    if (node.dataset?.[cfg.anchorDatasetKey] !== undefined)
    {
        delete node.dataset[cfg.anchorDatasetKey];
    }
    if (node.dataset?.[cfg.hiddenDatasetKey] === cfg.flagOn)
    {
        node.hidden = false;
        delete node.dataset[cfg.hiddenDatasetKey];
    }
}

/** Applies one component placement override onto a DOM node from config descriptors. */
export function ApplyNodeLayoutOverride(node, spec)
{
    if (!node?.style)
    {
        return;
    }
    if (!spec || typeof spec !== 'object')
    {
        ClearNodeLayoutOverride(node);
        return;
    }
    const cfg = runtimeSettings();
    const descriptors = cfg.geometryDescriptors;

    if (spec.visible === false)
    {
        node.hidden = true;
        node.dataset[cfg.hiddenDatasetKey] = cfg.flagOn;
    }
    else if (node.dataset?.[cfg.hiddenDatasetKey] === cfg.flagOn)
    {
        node.hidden = false;
        delete node.dataset[cfg.hiddenDatasetKey];
    }

    let needsAbsolute = false;
    const touchedFlags = new Set();
    for (const desc of descriptors)
    {
        const value = spec[desc.key];
        if (Number.isFinite(value))
        {
            const formatted = `${value}${desc.unit}`;
            node.style.setProperty(desc.cssVar, formatted);
            node.style.setProperty(desc.styleProp, formatted);
            node.dataset[desc.flag] = cfg.flagOn;
            touchedFlags.add(desc.flag);
            if (desc.requirePosition)
            {
                needsAbsolute = true;
            }
        }
        else if (node.dataset?.[desc.flag] === cfg.flagOn)
        {
            node.style.removeProperty(desc.cssVar);
            node.style.removeProperty(desc.styleProp);
        }
    }

    if (needsAbsolute)
    {
        node.style.setProperty(cfg.positionStyleProp, cfg.absolutePositionValue);
    }
    else if (node.dataset?.[cfg.positionDatasetKey] === cfg.flagOn)
    {
        node.style.removeProperty(cfg.positionStyleProp);
    }

    for (const flag of new Set(descriptors.map(desc => desc.flag)))
    {
        if (!touchedFlags.has(flag) && node.dataset?.[flag] === cfg.flagOn)
        {
            delete node.dataset[flag];
        }
    }

    if (typeof spec.anchor === 'string' && spec.anchor)
    {
        node.dataset[cfg.anchorDatasetKey] = spec.anchor;
        node.style.setProperty(cfg.anchorCssVar, spec.anchor);
    }
    else if (node.dataset?.[cfg.anchorDatasetKey] !== undefined)
    {
        node.style.removeProperty(cfg.anchorCssVar);
        delete node.dataset[cfg.anchorDatasetKey];
    }
}

/** Apply active breakpoint layout overrides for `screenId` onto mounted component nodes. */
export function ApplyRuntimeScreenLayout(screenId, root = document)
{
    if (!root || typeof root.querySelectorAll !== 'function')
    {
        return;
    }
    const cfg = runtimeSettings();
    const bp = activeFormFactor();
    const state = runtimeApi
        ? runtimeApi.exportState().screenLayouts
        : uiConfig?.presentation?.screenLayouts;
    const overrides = state?.positioning?.breakpoints?.[bp]?.[screenId] || {};
    const nodes = root.querySelectorAll(`[${cfg.componentAttr}]`);
    for (const node of nodes)
    {
        const compId = node.getAttribute(cfg.componentAttr);
        ApplyNodeLayoutOverride(node, overrides[compId]);
    }
}

/** Boot runtime UI layout projection & register `window.uiLayout`. */
export function InitUiLayoutRuntime(getActiveScreenId = null)
{
    if (typeof window === 'undefined' || typeof document === 'undefined')
    {
        return null;
    }
    const cfg = runtimeSettings();
    const resolveScreenId = typeof getActiveScreenId === 'function'
        ? getActiveScreenId
        : () => cfg.defaultScreenId;
    if (!runtimeApi)
    {
        runtimeApi = CreateUiLayoutApi({
            screenLayouts: uiConfig?.presentation?.screenLayouts || {
                positioning: {
                    breakpoints: {},
                },
            },
        });
        runtimeApi.subscribe(() => ApplyRuntimeScreenLayout(resolveScreenId()));
        window.uiLayout = runtimeApi;
    }
    if (!activeObserver && typeof MutationObserver !== 'undefined')
    {
        activeObserver = new MutationObserver(() => ApplyRuntimeScreenLayout(resolveScreenId()));
        activeObserver.observe(
            document.documentElement,
            {
                attributes: true,
                attributeFilter: [
                    cfg.formFactorAttr,
                    cfg.layoutAttr,
                ],
            },
        );
    }
    InstallScreenSections();
    ApplyRuntimeScreenLayout(resolveScreenId());
    return runtimeApi;
}
