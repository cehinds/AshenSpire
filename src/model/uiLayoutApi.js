// src/model/uiLayoutApi.js — validated Programmatic Layout API (`uiLayout.get`, `place`, `move`,
// `resize`, `setVisibility`, `applyPatch`) keeping Visual Canvas, Programmatic API, and JSON
// three-way synchronized with isolated per-breakpoint overrides and contract validation.

import { uiConfig } from '../config/generated/ui.js';
import { uiLayoutApiConfig } from '../content/generated/uiLayoutApiConfig.js';
import { EvaluateBoxRules } from './formulaEngine.js';
import {
    GetRepoFolder,
    GetRepoPath,
    JoinRepoPath,
    PathInFolder,
} from './pathRegistry.js';

export const UI_BREAKPOINTS = uiLayoutApiConfig.breakpoints;
export const UI_ANCHORS = uiLayoutApiConfig.anchors;

const {
    numbers: UIL_NUMS,
    flags: UIL_FLAGS,
    tokens: UIL_TOKENS,
    gridSnapPx: DEFAULT_GRID_SNAP,
    defaultBreakpoint: DEFAULT_BREAKPOINT,
    defaultPaddingPx: DEFAULT_PADDING_PX,
    minResizePx: MIN_RESIZE_PX,
    maxUndoHistory: MAX_UNDO_HISTORY,
    jsonIndent: JSON_INDENT,
    playerAppliesTo: PLAYER_APPLIES_TO,
    enemyVisibilityQuery: ENEMY_VISIBILITY_QUERY,
    asciiPrintablePattern: ASCII_PRINTABLE_PATTERN,
    gatedEnemyFields: GATED_ENEMY_FIELDS,
    gatedFieldPatterns: GATED_FIELD_PATTERNS,
    numericPlacementKeys: NUMERIC_PLACEMENT_KEYS,
    placeableKeys: PLACEABLE_KEYS,
    patchOps: PATCH_OPS,
    patchTargets: PATCH_TARGETS,
    historyEvents: HISTORY_EVENTS,
    pathKeys: PATH_KEYS,
    defaultRegionRules: REGION_RULES,
    fallbackRegionRule: FALLBACK_REGION_RULE,
    defaultRegionGeometry: REGION_GEO,
} = uiLayoutApiConfig;

const LAYOUT_REF_FOLDER_PATH = `${GetRepoFolder(PATH_KEYS.layoutRefFolder)}/`;
const SCREEN_LAYOUTS_PATH = GetRepoPath(PATH_KEYS.screenLayouts);

const ASCII_PRINTABLE = new RegExp(ASCII_PRINTABLE_PATTERN);
const GATED_FIELD_REGEXPS = Object.entries(GATED_FIELD_PATTERNS).map(
    ([field, pattern]) => [field, new RegExp(pattern)],
);
const PLACEMENT_MUTATION_OPS = Object.freeze([
    PATCH_OPS.place,
    PATCH_OPS.move,
    PATCH_OPS.resize,
    PATCH_OPS.setVisibility,
]);

function createEmptyBreakpointsMap()
{
    return Object.fromEntries(
        Object.keys(UI_BREAKPOINTS).map(bp => [bp, {}]),
    );
}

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
        value.forEach((item, index) =>
        {
            checkAsciiRecursive(
                item,
                `${path}[${index}]`,
                errors,
            );
        });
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
    return EvaluateBoxRules({
        rules: REGION_RULES,
        fallbackRule: FALLBACK_REGION_RULE,
        slot: region?.slot,
        vars: {
            vw: viewport.width,
            vh: viewport.height,
            margin: REGION_GEO.marginPx,
            index,
        },
    });
}

/** Validate screens, components, and breakpoint overrides against AshenSpire UI contracts. */
export function ValidateUiLayoutState({
    screens = {},
    components = {},
    screenLayouts = {},
    commands = {},
})
{
    const errors = [];
    const warnings = [];

    checkAsciiRecursive(screens, UIL_TOKENS.screensRoot, errors);
    checkAsciiRecursive(components, UIL_TOKENS.componentsRoot, errors);
    checkAsciiRecursive(screenLayouts, UIL_TOKENS.screenLayoutsRoot, errors);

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
                const regionPath = `screens.${screenId}.regions[${idx}]`;
                if (!region?.slot || typeof region.slot !== 'string')
                {
                    errors.push(`${regionPath}.slot: required non-empty slot`);
                }
                else if (seenSlots.has(region.slot))
                {
                    warnings.push(`${regionPath}: duplicate slot '${region.slot}'`);
                }
                else
                {
                    seenSlots.add(region.slot);
                }
                if (compIds.size > UIL_NUMS.zero && !compIds.has(region?.component))
                {
                    errors.push(
                        `${regionPath}.component: unknown component '${region?.component}'`,
                    );
                }
                else if (region?.component)
                {
                    referencedComponents.add(region.component);
                }
            }
        }
        if (commandIds.size > UIL_NUMS.zero && screen.events)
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
        if (comp.layout?.ref && !PathInFolder(String(comp.layout.ref), PATH_KEYS.layoutRefFolder))
        {
            errors.push(
                `components.${compId}.layout.ref: must reside under ${LAYOUT_REF_FOLDER_PATH}`,
            );
        }
        for (const child of comp.children || [])
        {
            if (child?.component && !compIds.has(child.component))
            {
                errors.push(
                    `components.${compId}.children: unknown component '${child.component}'`,
                );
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
            const text = typeof val === 'string'
                ? val
                : JSON.stringify(val || UIL_TOKENS.empty);
            for (const [field, pattern] of GATED_FIELD_REGEXPS)
            {
                if (pattern.test(text))
                {
                    neededGated.add(field);
                }
            }
        }
        const needsEnemyGate = neededGated.size > UIL_NUMS.zero
            && comp.viewModel?.visibility?.appliesTo !== PLAYER_APPLIES_TO;
        if (needsEnemyGate)
        {
            if (comp.viewModel?.visibility?.query !== ENEMY_VISIBILITY_QUERY)
            {
                const gatedList = [...neededGated].join(UIL_TOKENS.commaSpaced);
                errors.push(
                    `components.${compId}: binds gated field(s) [${gatedList}]`
                    + ` without viewModel.visibility.query === '${ENEMY_VISIBILITY_QUERY}'`,
                );
            }
            else
            {
                const fields = comp.viewModel?.visibility?.fields || {};
                for (const field of neededGated)
                {
                    if (!Object.hasOwn(fields, field))
                    {
                        errors.push(
                            `components.${compId}: enemy_visibility.fields missing '${field}'`,
                        );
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
                const placePath = `screenLayouts.${bp}.${screenId}.${compId}`;
                for (const numKey of NUMERIC_PLACEMENT_KEYS)
                {
                    if (placement[numKey] !== undefined && !Number.isFinite(placement[numKey]))
                    {
                        errors.push(`${placePath}.${numKey}: must be finite number`);
                    }
                }
                if (placement.anchor !== undefined && !UI_ANCHORS.includes(placement.anchor))
                {
                    errors.push(`${placePath}.anchor: unknown anchor '${placement.anchor}'`);
                }
            }
        }
    }

    return {
        ok: errors.length === UIL_NUMS.zero,
        errors,
        warnings,
    };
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
                breakpoints: createEmptyBreakpointsMap(),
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

    const ensureBreakpointEntry = (
        stateObj,
        breakpoint,
        screenId,
        componentId,
    ) =>
    {
        stateObj.screenLayouts ||= { positioning: { breakpoints: {} } };
        stateObj.screenLayouts.positioning ||= { breakpoints: {} };
        stateObj.screenLayouts.positioning.breakpoints ||= {};
        stateObj.screenLayouts.positioning.breakpoints[breakpoint] ||= {};
        stateObj.screenLayouts.positioning.breakpoints[breakpoint][screenId] ||= {};
        stateObj.screenLayouts.positioning.breakpoints[breakpoint][screenId][componentId] ||= {};
        return stateObj.screenLayouts.positioning.breakpoints[breakpoint][screenId][componentId];
    };

    const resolvePlacement = (
        stateObj,
        screenId,
        componentId,
        breakpoint = DEFAULT_BREAKPOINT,
    ) =>
    {
        const bp = UI_BREAKPOINTS[breakpoint] ? breakpoint : DEFAULT_BREAKPOINT;
        const screen = stateObj.screens?.[screenId];
        const regions = screen?.regions || [];
        const regionIndex = regions.findIndex(
            row => row.component === componentId || row.slot === componentId,
        );
        const region = regionIndex >= UIL_NUMS.zero
            ? screen.regions[regionIndex]
            : { slot: componentId, component: componentId };
        const baseBox = defaultBoxForRegion(
            region,
            Math.max(UIL_NUMS.zero, regionIndex),
            UI_BREAKPOINTS[bp],
        );
        const bpMap = stateObj.screenLayouts?.positioning?.breakpoints?.[bp];
        const override = bpMap?.[screenId]?.[region.component] || {};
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
            padding: override.padding ?? DEFAULT_PADDING_PX,
            visible: override.visible !== UIL_FLAGS.no,
            when: override.when ?? region.when ?? UIL_TOKENS.empty,
            flex: override.flex ?? UIL_TOKENS.empty,
            hasOverride: Object.keys(override).length > UIL_NUMS.zero,
        };
    };

    const commitMutation = (reason, mutator) =>
    {
        const next = structuredClone(current);
        mutator(next);
        const check = ValidateUiLayoutState(next);
        if (!check.ok)
        {
            const detail = check.errors.join(UIL_TOKENS.semicolonSpaced);
            throw new Error(`UI layout validation failed: ${detail}`);
        }
        undoStack.push(structuredClone(current));
        if (undoStack.length > MAX_UNDO_HISTORY)
        {
            undoStack.shift();
        }
        redoStack.length = UIL_NUMS.zero;
        current = next;
        notify(reason);
        return check;
    };

    const api = {
        get(screenId, componentId = null, { breakpoint = DEFAULT_BREAKPOINT } = {})
        {
            const bp = UI_BREAKPOINTS[breakpoint] ? breakpoint : DEFAULT_BREAKPOINT;
            if (componentId)
            {
                return resolvePlacement(
                    current,
                    screenId,
                    componentId,
                    bp,
                );
            }
            const screen = current.screens?.[screenId];
            if (!screen)
            {
                return null;
            }
            const placements = (screen.regions || []).map(
                region => resolvePlacement(
                    current,
                    screenId,
                    region.component,
                    bp,
                ),
            );
            return {
                screen: structuredClone(screen),
                breakpoint: bp,
                placements,
            };
        },

        place(screenId, componentId, props = {})
        {
            const bp = UI_BREAKPOINTS[props.breakpoint] ? props.breakpoint : DEFAULT_BREAKPOINT;
            commitMutation(PATCH_OPS.place, next =>
            {
                const entry = ensureBreakpointEntry(
                    next,
                    bp,
                    screenId,
                    componentId,
                );
                for (const key of PLACEABLE_KEYS)
                {
                    if (props[key] !== undefined)
                    {
                        entry[key] = props[key];
                    }
                }
                if (props.slot && next.screens?.[screenId]?.regions)
                {
                    const region = next.screens[screenId].regions.find(
                        row => row.component === componentId,
                    );
                    if (region)
                    {
                        region.slot = props.slot;
                    }
                }
            });
            return api.get(screenId, componentId, { breakpoint: bp });
        },

        move(
            screenId,
            componentId,
            {
                x,
                y,
                dx = UIL_NUMS.zero,
                dy = UIL_NUMS.zero,
                snap = UIL_FLAGS.no,
                breakpoint = DEFAULT_BREAKPOINT,
            } = {},
        )
        {
            const bp = UI_BREAKPOINTS[breakpoint] ? breakpoint : DEFAULT_BREAKPOINT;
            const before = resolvePlacement(
                current,
                screenId,
                componentId,
                bp,
            );
            let nextX = Number.isFinite(x) ? x : before.x + (Number(dx) || UIL_NUMS.zero);
            let nextY = Number.isFinite(y) ? y : before.y + (Number(dy) || UIL_NUMS.zero);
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

        resize(
            screenId,
            componentId,
            {
                width,
                height,
                minSize = MIN_RESIZE_PX,
                breakpoint = DEFAULT_BREAKPOINT,
            } = {},
        )
        {
            const bp = UI_BREAKPOINTS[breakpoint] ? breakpoint : DEFAULT_BREAKPOINT;
            const before = resolvePlacement(
                current,
                screenId,
                componentId,
                bp,
            );
            const rawWidth = Number.isFinite(width) ? width : before.width;
            const rawHeight = Number.isFinite(height) ? height : before.height;
            const nextW = Math.max(minSize, Math.round(rawWidth));
            const nextH = Math.max(minSize, Math.round(rawHeight));
            return api.place(screenId, componentId, {
                breakpoint: bp,
                width: nextW,
                height: nextH,
            });
        },

        setVisibility(
            screenId,
            componentId,
            {
                visible,
                when,
                enemyVisibility,
                breakpoint = DEFAULT_BREAKPOINT,
            } = {},
        )
        {
            const bp = UI_BREAKPOINTS[breakpoint] ? breakpoint : DEFAULT_BREAKPOINT;
            commitMutation(PATCH_OPS.setVisibility, next =>
            {
                const entry = ensureBreakpointEntry(
                    next,
                    bp,
                    screenId,
                    componentId,
                );
                if (typeof visible === 'boolean')
                {
                    entry.visible = visible;
                }
                if (when !== undefined)
                {
                    entry.when = when;
                    const regions = next.screens?.[screenId]?.regions;
                    const region = regions?.find(row => row.component === componentId);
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
                    next.components[componentId].viewModel.visibility = structuredClone(
                        enemyVisibility,
                    );
                }
            });
            return api.get(screenId, componentId, { breakpoint: bp });
        },

        applyPatch(patch)
        {
            const ops = Array.isArray(patch) ? patch : (patch ? [patch] : []);
            commitMutation(PATCH_OPS.applyPatch, next =>
            {
                for (const op of ops)
                {
                    if (!op || typeof op !== 'object')
                    {
                        continue;
                    }
                    const bp = UI_BREAKPOINTS[op.breakpoint] ? op.breakpoint : DEFAULT_BREAKPOINT;
                    if (PLACEMENT_MUTATION_OPS.includes(op.op))
                    {
                        const before = resolvePlacement(
                            next,
                            op.screenId,
                            op.componentId,
                            bp,
                        );
                        const entry = ensureBreakpointEntry(
                            next,
                            bp,
                            op.screenId,
                            op.componentId,
                        );
                        if (op.op === PATCH_OPS.move)
                        {
                            const rawX = Number.isFinite(op.x)
                                ? op.x
                                : before.x + (Number(op.dx) || UIL_NUMS.zero);
                            const rawY = Number.isFinite(op.y)
                                ? op.y
                                : before.y + (Number(op.dy) || UIL_NUMS.zero);
                            entry.x = Math.round(rawX);
                            entry.y = Math.round(rawY);
                        }
                        else if (op.op === PATCH_OPS.resize)
                        {
                            const rawW = Number.isFinite(op.width) ? op.width : before.width;
                            const rawH = Number.isFinite(op.height) ? op.height : before.height;
                            entry.width = Math.max(MIN_RESIZE_PX, Math.round(rawW));
                            entry.height = Math.max(MIN_RESIZE_PX, Math.round(rawH));
                        }
                        else if (op.op === PATCH_OPS.setVisibility)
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
                            for (const key of PLACEABLE_KEYS)
                            {
                                if (op[key] !== undefined)
                                {
                                    entry[key] = op[key];
                                }
                            }
                        }
                    }
                    else if (
                        op.op === PATCH_OPS.replaceJson
                        && op.target === PATCH_TARGETS.screen
                        && op.screenId
                    )
                    {
                        next.screens[op.screenId] = structuredClone(op.value);
                    }
                    else if (
                        op.op === PATCH_OPS.replaceJson
                        && op.target === PATCH_TARGETS.component
                        && op.componentId
                    )
                    {
                        next.components[op.componentId] = structuredClone(op.value);
                    }
                    else if (
                        op.op === PATCH_OPS.replaceJson
                        && op.target === PATCH_TARGETS.screenLayouts
                    )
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
                    else if (op.op === PATCH_OPS.resetBreakpoint)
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
                            || String(op.value).trim() === UIL_TOKENS.empty;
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
            token = UIL_TOKENS.empty,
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
            return UIL_FLAGS.yes;
        },

        validate()
        {
            return ValidateUiLayoutState(current);
        },

        undo()
        {
            if (undoStack.length === UIL_NUMS.zero)
            {
                return UIL_FLAGS.no;
            }
            redoStack.push(structuredClone(current));
            current = undoStack.pop();
            notify(HISTORY_EVENTS.undo);
            return UIL_FLAGS.yes;
        },

        redo()
        {
            if (redoStack.length === UIL_NUMS.zero)
            {
                return UIL_FLAGS.no;
            }
            undoStack.push(structuredClone(current));
            current = redoStack.pop();
            notify(HISTORY_EVENTS.redo);
            return UIL_FLAGS.yes;
        },

        resetBreakpoint(breakpoint = DEFAULT_BREAKPOINT)
        {
            return api.applyPatch({
                op: PATCH_OPS.resetBreakpoint,
                breakpoint,
            });
        },

        resetToDefault()
        {
            commitMutation(HISTORY_EVENTS.resetToDefault, next =>
            {
                next.screens = structuredClone(baseline.screens);
                next.components = structuredClone(baseline.components);
                next.screenLayouts = structuredClone(baseline.screenLayouts);
                next.hudLayout = structuredClone(baseline.hudLayout);
            });
            return UIL_FLAGS.yes;
        },

        diff()
        {
            const changed = [];
            const compareJson = (label, a, b) =>
            {
                const beforeText = JSON.stringify(a, null, JSON_INDENT);
                const afterText = JSON.stringify(b, null, JSON_INDENT);
                if (beforeText !== afterText)
                {
                    changed.push({
                        label,
                        before: beforeText,
                        after: afterText,
                    });
                }
            };
            compareJson(
                SCREEN_LAYOUTS_PATH,
                baseline.screenLayouts,
                current.screenLayouts,
            );
            for (const bp of Object.keys(current.hudLayout || {}))
            {
                compareJson(
                    JoinRepoPath(PATH_KEYS.hudLayoutDir, bp, PATH_KEYS.jsonExt),
                    baseline.hudLayout?.[bp],
                    current.hudLayout?.[bp],
                );
            }
            for (const id of Object.keys(current.screens))
            {
                compareJson(
                    JoinRepoPath(PATH_KEYS.screensDir, id, PATH_KEYS.jsonExt),
                    baseline.screens[id],
                    current.screens[id],
                );
            }
            for (const id of Object.keys(current.components))
            {
                compareJson(
                    JoinRepoPath(PATH_KEYS.componentsDir, id, PATH_KEYS.jsonExt),
                    baseline.components[id],
                    current.components[id],
                );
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
            notify(HISTORY_EVENTS.saved);
        },

        canUndo: () => undoStack.length > UIL_NUMS.zero,
        canRedo: () => redoStack.length > UIL_NUMS.zero,

        subscribe(listener)
        {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };

    return api;
}
