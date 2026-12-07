// src/model/uiLayoutApi.js — validated Programmatic Layout API (`uiLayout.get`, `place`, `move`,
// `resize`, `setVisibility`, `applyPatch`) keeping Visual Canvas, Programmatic API, and JSON
// three-way synchronized with isolated per-breakpoint overrides and contract validation.

import { uiConfig } from '../config/generated/ui.js';

export const UI_BREAKPOINTS = Object.freeze({
    desktop: Object.freeze({ id: 'desktop', label: 'Desktop 16:9', width: 1280, height: 720, formFactor: 'desktop' }),
    widescreen: Object.freeze({ id: 'widescreen', label: 'Ultrawide', width: 1920, height: 800, formFactor: 'widescreen' }),
    mobile: Object.freeze({ id: 'mobile', label: 'Mobile Portrait', width: 390, height: 844, formFactor: 'mobile' }),
    tablet: Object.freeze({ id: 'tablet', label: 'Mobile Landscape', width: 844, height: 390, formFactor: 'tablet' }),
});

export const UI_ANCHORS = Object.freeze([
    'top-left',
    'top-center',
    'top-right',
    'center-left',
    'center',
    'center-right',
    'bottom-left',
    'bottom-center',
    'bottom-right',
    'stretch',
]);

const ASCII_PRINTABLE = /^[\x20-\x7E]*$/;
const GATED_ENEMY_FIELDS = ['sp', 'mp', 'cardCosts'];
const DEFAULT_GRID_SNAP = 8;

function checkAsciiRecursive(value, path, errors)
{
    if (typeof value === 'string')
    {
        if (!ASCII_PRINTABLE.test(value))
        {
            errors.push(`${path}: non-ASCII character violates ui-validate ASCII-only contract`);
        }
        return;
    }
    if (Array.isArray(value))
    {
        value.forEach((item, index) => checkAsciiRecursive(item, `${path}[${index}]`, errors));
        return;
    }
    if (value && typeof value === 'object')
    {
        for (const [key, item] of Object.entries(value))
        {
            if (!ASCII_PRINTABLE.test(key))
            {
                errors.push(`${path}.${key}: non-ASCII key violates ui-validate contract`);
            }
            checkAsciiRecursive(item, `${path}.${key}`, errors);
        }
    }
}

function defaultBoxForRegion(region, index, viewport)
{
    const slot = String(region?.slot || '');
    const vw = viewport.width;
    const vh = viewport.height;
    const margin = 16;
    if (slot === 'header' || slot.startsWith('top'))
    {
        return { x: margin, y: margin, width: vw - margin * 2, height: 64, anchor: 'top-left', zIndex: 80 };
    }
    if (slot === 'footer' || slot.startsWith('bottom'))
    {
        return { x: vw - 200 - margin, y: vh - 68 - margin, width: 200, height: 60, anchor: 'bottom-right', zIndex: 90 };
    }
    if (slot === 'hand')
    {
        return { x: Math.round(vw * 0.15), y: vh - 180, width: Math.round(vw * 0.7), height: 156, anchor: 'bottom-center', zIndex: 85 };
    }
    if (slot === 'formation.player')
    {
        return { x: Math.round(vw * 0.1), y: Math.round(vh * 0.25), width: Math.round(vw * 0.26), height: Math.round(vh * 0.38), anchor: 'center-left', zIndex: 40 };
    }
    if (slot === 'formation.enemies')
    {
        return { x: Math.round(vw * 0.56), y: Math.round(vh * 0.22), width: Math.round(vw * 0.34), height: Math.round(vh * 0.42), anchor: 'center-right', zIndex: 40 };
    }
    if (slot === 'targetLayer')
    {
        return { x: Math.round(vw * 0.36), y: 96, width: Math.round(vw * 0.28), height: 84, anchor: 'top-center', zIndex: 100 };
    }
    if (slot.startsWith('overlay'))
    {
        return { x: Math.round(vw * 0.65), y: 96 + (index % 3) * 44, width: Math.round(vw * 0.3), height: 180, anchor: 'top-right', zIndex: 500 };
    }
    const col = index % 2;
    const row = Math.floor(index / 2);
    return {
        x: margin + col * Math.round((vw - margin * 3) / 2),
        y: 96 + row * 120,
        width: Math.round((vw - margin * 3) / 2),
        height: 104,
        anchor: 'top-left',
        zIndex: 50 + index,
    };
}

/** Validate screens, components, and breakpoint overrides against AshenSpire UI contracts. */
export function ValidateUiLayoutState({ screens = {}, components = {}, screenLayouts = {}, commands = {} })
{
    const errors = [];
    const warnings = [];

    checkAsciiRecursive(screens, 'screens', errors);
    checkAsciiRecursive(components, 'components', errors);
    checkAsciiRecursive(screenLayouts, 'screenLayouts', errors);

    const compIds = new Set(Object.keys(components));
    const commandIds = new Set(Object.keys(commands));
    const referencedComponents = new Set();

    for (const [screenId, screen] of Object.entries(screens))
    {
        if (!screen || typeof screen !== 'object')
        {
            errors.push(`screens.${screenId}: must be an object`);
            continue;
        }
        if (screen.id !== screenId)
        {
            errors.push(`screens.${screenId}: id '${screen.id}' must match filename`);
        }
        if (!Array.isArray(screen.regions))
        {
            errors.push(`screens.${screenId}.regions: must be an array`);
        }
        else
        {
            const seenSlots = new Set();
            for (const [idx, region] of screen.regions.entries())
            {
                if (!region?.slot || typeof region.slot !== 'string')
                {
                    errors.push(`screens.${screenId}.regions[${idx}].slot: required non-empty slot`);
                }
                else if (seenSlots.has(region.slot))
                {
                    warnings.push(`screens.${screenId}.regions[${idx}]: duplicate slot '${region.slot}'`);
                }
                else
                {
                    seenSlots.add(region.slot);
                }
                if (compIds.size > 0 && !compIds.has(region?.component))
                {
                    errors.push(`screens.${screenId}.regions[${idx}].component: unknown component '${region?.component}'`);
                }
                else if (region?.component)
                {
                    referencedComponents.add(region.component);
                }
            }
        }
        if (commandIds.size > 0 && screen.events)
        {
            for (const [ev, cmd] of Object.entries(screen.events))
            {
                if (!commandIds.has(cmd))
                {
                    errors.push(`screens.${screenId}.events.${ev}: unknown command '${cmd}'`);
                }
            }
        }
    }

    for (const [compId, comp] of Object.entries(components))
    {
        if (!comp || typeof comp !== 'object')
        {
            errors.push(`components.${compId}: must be an object`);
            continue;
        }
        if (comp.layout?.ref && !String(comp.layout.ref).startsWith('content/config/ui/'))
        {
            errors.push(`components.${compId}.layout.ref: must reside under content/config/ui/`);
        }
        for (const child of comp.children || [])
        {
            if (child?.component && !compIds.has(child.component))
            {
                errors.push(`components.${compId}.children: unknown component '${child.component}'`);
            }
            else if (child?.component)
            {
                referencedComponents.add(child.component);
            }
        }
        // Enforce enemy_visibility contract on gated fields (`sp`, `mp`, `cardCosts`)
        const bindings = comp.viewModel?.bindings || {};
        const neededGated = new Set();
        for (const [key, val] of Object.entries(bindings))
        {
            if (GATED_ENEMY_FIELDS.includes(key))
            {
                neededGated.add(key);
            }
            const text = typeof val === 'string' ? val : JSON.stringify(val || '');
            if (/pools\.sp\b/.test(text))
            {
                neededGated.add('sp');
            }
            if (/pools\.mp\b/.test(text))
            {
                neededGated.add('mp');
            }
            if (/deck\.costs\b/.test(text))
            {
                neededGated.add('cardCosts');
            }
        }
        if (neededGated.size > 0 && comp.viewModel?.visibility?.appliesTo !== 'player')
        {
            if (comp.viewModel?.visibility?.query !== 'enemy_visibility.visibleFields')
            {
                errors.push(`components.${compId}: binds gated field(s) [${[...neededGated].join(', ')}] without viewModel.visibility.query === 'enemy_visibility.visibleFields'`);
            }
            else
            {
                const fields = comp.viewModel?.visibility?.fields || {};
                for (const field of neededGated)
                {
                    if (!Object.hasOwn(fields, field))
                    {
                        errors.push(`components.${compId}: enemy_visibility.fields missing '${field}'`);
                    }
                }
            }
        }
    }

    // Validate breakpoint placements
    const breakpoints = screenLayouts?.positioning?.breakpoints || {};
    for (const [bp, screenMap] of Object.entries(breakpoints))
    {
        if (!UI_BREAKPOINTS[bp])
        {
            errors.push(`screenLayouts.breakpoints.${bp}: unknown breakpoint`);
            continue;
        }
        for (const [screenId, compMap] of Object.entries(screenMap || {}))
        {
            for (const [compId, placement] of Object.entries(compMap || {}))
            {
                if (!placement || typeof placement !== 'object')
                {
                    continue;
                }
                for (const numKey of ['x', 'y', 'width', 'height', 'zIndex', 'padding'])
                {
                    if (placement[numKey] !== undefined && !Number.isFinite(placement[numKey]))
                    {
                        errors.push(`screenLayouts.${bp}.${screenId}.${compId}.${numKey}: must be finite number`);
                    }
                }
                if (placement.anchor !== undefined && !UI_ANCHORS.includes(placement.anchor))
                {
                    errors.push(`screenLayouts.${bp}.${screenId}.${compId}.anchor: unknown anchor '${placement.anchor}'`);
                }
            }
        }
    }

    return { ok: errors.length === 0, errors, warnings };
}

/**
 * Creates the three-way synced Programmatic Layout API (`uiLayout`).
 * Every mutation validates before committing, pushes an Undo snapshot, isolates per-breakpoint
 * overrides, and notifies subscribers (Visual Canvas & JSON Editor).
 */
export function CreateUiLayoutApi(initialState = {})
{
    const runtimeConfig = uiConfig?.presentation?.screenLayouts?.behavior?.runtime || {};
    const hudLayoutFormat = initialState.hudLayoutFormat || runtimeConfig.hudLayoutFormat;
    const hudLayoutSource = initialState.hudLayoutSource || runtimeConfig.hudLayoutSource;
    let baseline = structuredClone({
        screens: initialState.screens || {},
        components: initialState.components || {},
        screenLayouts: initialState.screenLayouts || {
            positioning: {
                breakpoints: { desktop: {}, widescreen: {}, mobile: {}, tablet: {} },
            },
        },
        hudLayout: initialState.hudLayout || {},
        hudTokenDefs: initialState.hudTokenDefs || [],
        commands: initialState.commands || {},
    });
    let current = structuredClone(baseline);
    const undoStack = [];
    const redoStack = [];
    const listeners = new Set();

    const notify = reason =>
    {
        for (const listener of listeners)
        {
            listener({ reason, state: current });
        }
    };

    const ensureBreakpointEntry = (stateObj, breakpoint, screenId, componentId) =>
    {
        stateObj.screenLayouts ||= { positioning: { breakpoints: {} } };
        stateObj.screenLayouts.positioning ||= { breakpoints: {} };
        stateObj.screenLayouts.positioning.breakpoints ||= {};
        stateObj.screenLayouts.positioning.breakpoints[breakpoint] ||= {};
        stateObj.screenLayouts.positioning.breakpoints[breakpoint][screenId] ||= {};
        stateObj.screenLayouts.positioning.breakpoints[breakpoint][screenId][componentId] ||= {};
        return stateObj.screenLayouts.positioning.breakpoints[breakpoint][screenId][componentId];
    };

    const resolvePlacement = (stateObj, screenId, componentId, breakpoint = 'desktop') =>
    {
        const bp = UI_BREAKPOINTS[breakpoint] ? breakpoint : 'desktop';
        const screen = stateObj.screens?.[screenId];
        const regionIndex = (screen?.regions || []).findIndex(r => r.component === componentId || r.slot === componentId);
        const region = regionIndex >= 0 ? screen.regions[regionIndex] : { slot: componentId, component: componentId };
        const baseBox = defaultBoxForRegion(region, Math.max(0, regionIndex), UI_BREAKPOINTS[bp]);
        const override = stateObj.screenLayouts?.positioning?.breakpoints?.[bp]?.[screenId]?.[region.component] || {};
        return {
            screenId,
            componentId: region.component,
            slot: override.slot ?? region.slot,
            breakpoint: bp,
            x: override.x ?? baseBox.x,
            y: override.y ?? baseBox.y,
            width: override.width ?? baseBox.width,
            height: override.height ?? baseBox.height,
            anchor: override.anchor ?? baseBox.anchor,
            zIndex: override.zIndex ?? baseBox.zIndex,
            padding: override.padding ?? 8,
            visible: override.visible !== false,
            when: override.when ?? region.when ?? '',
            flex: override.flex ?? '',
            hasOverride: Object.keys(override).length > 0,
        };
    };

    const commitMutation = (reason, mutator) =>
    {
        const next = structuredClone(current);
        mutator(next);
        const check = ValidateUiLayoutState(next);
        if (!check.ok)
        {
            throw new Error(`UI layout validation failed: ${check.errors.join('; ')}`);
        }
        undoStack.push(structuredClone(current));
        if (undoStack.length > 50)
        {
            undoStack.shift();
        }
        redoStack.length = 0;
        current = next;
        notify(reason);
        return check;
    };

    const api = {
        get(screenId, componentId = null, { breakpoint = 'desktop' } = {})
        {
            const bp = UI_BREAKPOINTS[breakpoint] ? breakpoint : 'desktop';
            if (componentId)
            {
                return resolvePlacement(current, screenId, componentId, bp);
            }
            const screen = current.screens?.[screenId];
            if (!screen)
            {
                return null;
            }
            return {
                screen: structuredClone(screen),
                breakpoint: bp,
                placements: (screen.regions || []).map(region => resolvePlacement(current, screenId, region.component, bp)),
            };
        },

        place(screenId, componentId, props = {})
        {
            const bp = UI_BREAKPOINTS[props.breakpoint] ? props.breakpoint : 'desktop';
            commitMutation('place', next =>
            {
                const entry = ensureBreakpointEntry(next, bp, screenId, componentId);
                for (const key of ['slot', 'x', 'y', 'width', 'height', 'anchor', 'zIndex', 'padding', 'flex', 'visible', 'when'])
                {
                    if (props[key] !== undefined)
                    {
                        entry[key] = props[key];
                    }
                }
                if (props.slot && next.screens?.[screenId]?.regions)
                {
                    const region = next.screens[screenId].regions.find(r => r.component === componentId);
                    if (region)
                    {
                        region.slot = props.slot;
                    }
                }
            });
            return api.get(screenId, componentId, { breakpoint: bp });
        },

        move(screenId, componentId, { x, y, dx = 0, dy = 0, snap = false, breakpoint = 'desktop' } = {})
        {
            const bp = UI_BREAKPOINTS[breakpoint] ? breakpoint : 'desktop';
            const before = resolvePlacement(current, screenId, componentId, bp);
            let nextX = Number.isFinite(x) ? x : before.x + (Number(dx) || 0);
            let nextY = Number.isFinite(y) ? y : before.y + (Number(dy) || 0);
            if (snap)
            {
                nextX = Math.round(nextX / DEFAULT_GRID_SNAP) * DEFAULT_GRID_SNAP;
                nextY = Math.round(nextY / DEFAULT_GRID_SNAP) * DEFAULT_GRID_SNAP;
            }
            return api.place(screenId, componentId, {
                breakpoint: bp,
                x: Math.round(nextX),
                y: Math.round(nextY),
            });
        },

        resize(screenId, componentId, { width, height, minSize = 32, breakpoint = 'desktop' } = {})
        {
            const bp = UI_BREAKPOINTS[breakpoint] ? breakpoint : 'desktop';
            const before = resolvePlacement(current, screenId, componentId, bp);
            const nextW = Math.max(minSize, Math.round(Number.isFinite(width) ? width : before.width));
            const nextH = Math.max(minSize, Math.round(Number.isFinite(height) ? height : before.height));
            return api.place(screenId, componentId, {
                breakpoint: bp,
                width: nextW,
                height: nextH,
            });
        },

        setVisibility(screenId, componentId, { visible, when, enemyVisibility, breakpoint = 'desktop' } = {})
        {
            const bp = UI_BREAKPOINTS[breakpoint] ? breakpoint : 'desktop';
            commitMutation('setVisibility', next =>
            {
                const entry = ensureBreakpointEntry(next, bp, screenId, componentId);
                if (typeof visible === 'boolean')
                {
                    entry.visible = visible;
                }
                if (when !== undefined)
                {
                    entry.when = when;
                    const region = next.screens?.[screenId]?.regions?.find(r => r.component === componentId);
                    if (region)
                    {
                        if (when)
                        {
                            region.when = when;
                        }
                        else
                        {
                            delete region.when;
                        }
                    }
                }
                if (enemyVisibility && next.components?.[componentId])
                {
                    next.components[componentId].viewModel ||= {};
                    next.components[componentId].viewModel.visibility = structuredClone(enemyVisibility);
                }
            });
            return api.get(screenId, componentId, { breakpoint: bp });
        },

        applyPatch(patch)
        {
            const ops = Array.isArray(patch) ? patch : (patch ? [patch] : []);
            commitMutation('applyPatch', next =>
            {
                for (const op of ops)
                {
                    if (!op || typeof op !== 'object')
                    {
                        continue;
                    }
                    const bp = UI_BREAKPOINTS[op.breakpoint] ? op.breakpoint : 'desktop';
                    if (op.op === 'place' || op.op === 'move' || op.op === 'resize' || op.op === 'setVisibility')
                    {
                        const before = resolvePlacement(next, op.screenId, op.componentId, bp);
                        const entry = ensureBreakpointEntry(next, bp, op.screenId, op.componentId);
                        if (op.op === 'move')
                        {
                            entry.x = Math.round(Number.isFinite(op.x) ? op.x : before.x + (Number(op.dx) || 0));
                            entry.y = Math.round(Number.isFinite(op.y) ? op.y : before.y + (Number(op.dy) || 0));
                        }
                        else if (op.op === 'resize')
                        {
                            entry.width = Math.max(32, Math.round(Number.isFinite(op.width) ? op.width : before.width));
                            entry.height = Math.max(32, Math.round(Number.isFinite(op.height) ? op.height : before.height));
                        }
                        else if (op.op === 'setVisibility')
                        {
                            if (typeof op.visible === 'boolean')
                            {
                                entry.visible = op.visible;
                            }
                            if (op.when !== undefined)
                            {
                                entry.when = op.when;
                            }
                        }
                        else
                        {
                            for (const key of ['slot', 'x', 'y', 'width', 'height', 'anchor', 'zIndex', 'padding', 'flex', 'visible', 'when'])
                            {
                                if (op[key] !== undefined)
                                {
                                    entry[key] = op[key];
                                }
                            }
                        }
                    }
                    else if (op.op === 'replaceJson' && op.target === 'screen' && op.screenId)
                    {
                        next.screens[op.screenId] = structuredClone(op.value);
                    }
                    else if (op.op === 'replaceJson' && op.target === 'component' && op.componentId)
                    {
                        next.components[op.componentId] = structuredClone(op.value);
                    }
                    else if (op.op === 'replaceJson' && op.target === 'screenLayouts')
                    {
                        next.screenLayouts = structuredClone(op.value);
                    }
                    else if (
                        op.op === runtimeConfig.patchOps.replaceJson
                        && op.target === runtimeConfig.patchTargets.hudLayout
                    )
                    {
                        next.hudLayout ||= {};
                        next.hudLayout[bp] = structuredClone(op.value);
                    }
                    else if (op.op === 'resetBreakpoint')
                    {
                        if (next.screenLayouts?.positioning?.breakpoints?.[bp])
                        {
                            next.screenLayouts.positioning.breakpoints[bp] = {};
                        }
                    }
                    else if (op.op === runtimeConfig.patchOps.setHudToken && op.token)
                    {
                        next.hudLayout ||= {};
                        next.hudLayout[bp] ||= {
                            format: hudLayoutFormat,
                            formFactor: bp,
                            source: hudLayoutSource,
                            tokens: {},
                        };
                        next.hudLayout[bp].tokens ||= {};
                        const emptyValue = op.value === null
                            || op.value === undefined
                            || String(op.value).trim() === '';
                        if (emptyValue)
                        {
                            delete next.hudLayout[bp].tokens[op.token];
                        }
                        else
                        {
                            next.hudLayout[bp].tokens[op.token] = String(op.value).trim();
                        }
                    }
                }
            });
            return api.validate();
        },

        getHudTokens(breakpoint = runtimeConfig.defaultBreakpoint)
        {
            const bp = UI_BREAKPOINTS[breakpoint]
                ? breakpoint
                : runtimeConfig.defaultBreakpoint;
            return structuredClone(current.hudLayout?.[bp]?.tokens || {});
        },

        setHudToken(
            breakpoint = runtimeConfig.defaultBreakpoint,
            token = '',
            value = null,
        )
        {
            if (!token)
            {
                return api.validate();
            }
            return api.applyPatch({
                op: runtimeConfig.patchOps.setHudToken,
                breakpoint,
                token,
                value,
            });
        },

        resetHudBreakpoint(breakpoint = runtimeConfig.defaultBreakpoint)
        {
            const bp = UI_BREAKPOINTS[breakpoint]
                ? breakpoint
                : runtimeConfig.defaultBreakpoint;
            commitMutation(
                runtimeConfig.historyActions.resetHudBreakpoint,
                next =>
                {
                    if (baseline.hudLayout?.[bp])
                    {
                        next.hudLayout[bp] = structuredClone(baseline.hudLayout[bp]);
                    }
                    else if (next.hudLayout?.[bp])
                    {
                        next.hudLayout[bp].tokens = {};
                    }
                },
            );
            return true;
        },

        validate()
        {
            return ValidateUiLayoutState(current);
        },

        undo()
        {
            if (undoStack.length === 0)
            {
                return false;
            }
            redoStack.push(structuredClone(current));
            current = undoStack.pop();
            notify('undo');
            return true;
        },

        redo()
        {
            if (redoStack.length === 0)
            {
                return false;
            }
            undoStack.push(structuredClone(current));
            current = redoStack.pop();
            notify('redo');
            return true;
        },

        resetBreakpoint(breakpoint = 'desktop')
        {
            return api.applyPatch({ op: 'resetBreakpoint', breakpoint });
        },

        resetToDefault()
        {
            commitMutation('resetToDefault', next =>
            {
                next.screens = structuredClone(baseline.screens);
                next.components = structuredClone(baseline.components);
                next.screenLayouts = structuredClone(baseline.screenLayouts);
                next.hudLayout = structuredClone(baseline.hudLayout);
            });
            return true;
        },

        diff()
        {
            const changed = [];
            const compareJson = (label, a, b) =>
            {
                const beforeText = JSON.stringify(a, null, 2);
                const afterText = JSON.stringify(b, null, 2);
                if (beforeText !== afterText)
                {
                    changed.push({ label, before: beforeText, after: afterText });
                }
            };
            compareJson('content/config/ui/presentation/screenLayouts.json', baseline.screenLayouts, current.screenLayouts);
            for (const bp of Object.keys(current.hudLayout || {}))
            {
                compareJson(
                    `content/hud-layout/${bp}.json`,
                    baseline.hudLayout?.[bp],
                    current.hudLayout?.[bp],
                );
            }
            for (const id of Object.keys(current.screens))
            {
                compareJson(`games/ashenspire/ui/screens/${id}.json`, baseline.screens[id], current.screens[id]);
            }
            for (const id of Object.keys(current.components))
            {
                compareJson(`engine/ui/components/${id}.json`, baseline.components[id], current.components[id]);
            }
            return changed;
        },

        exportState()
        {
            return structuredClone(current);
        },

        markSaved()
        {
            baseline = structuredClone(current);
            notify('saved');
        },

        canUndo: () => undoStack.length > 0,
        canRedo: () => redoStack.length > 0,

        subscribe(listener)
        {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };

    return api;
}
