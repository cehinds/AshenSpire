// Studio view-model rows and undoable edits for card frame components, sub-components
// (action/tradition sigils, type label, cost gems/numbers/ribbon), custom component art
// sources, alignment overrides, and user-defined groups stored under card.art.
import rowConfig from './cardArtRows.json' with { type: 'json' };
import {
    ApplyLiveCardEdit,
    CommitLiveCardEdit,
    CreateEditBurst,
    MutateSelectedCard,
} from './cardEdit.js';
import { StudioText } from '../studioText.js';

const EDIT_OPTIONS = Object.freeze(rowConfig.editOptions);
const TransformCfg = rowConfig.transforms;
const FrameCfg = rowConfig.frameComponents;
const SourceKind = rowConfig.sources;
const Types = rowConfig.types;
const CustomSrc = rowConfig.customSource;

let componentBurst = null;

function liveComponentBurst()
{
    componentBurst ||= CreateEditBurst(FrameCfg.liveEditBurstKey);
    return componentBurst;
}

function roundTwo(value)
{
    return Math.round(value * TransformCfg.roundPrecision) / TransformCfg.roundPrecision;
}

function cleanNumber(value, neutral, precision)
{
    if (typeof value !== Types.number || !Number.isFinite(value))
    {
        return undefined;
    }
    const rounded = Math.round(value * precision) / precision;
    return rounded === neutral
        ? undefined
        : rounded;
}

function cleanComponentEntry(entry)
{
    const cleaned = {};
    if (entry.visible === false)
    {
        cleaned.visible = false;
    }
    if (entry.locked === true)
    {
        cleaned.locked = true;
    }
    if (typeof entry.href === Types.string && entry.href.trim())
    {
        cleaned.href = entry.href.trim();
    }
    if (FrameCfg.alignValues.includes(entry.alignItems))
    {
        cleaned.alignItems = entry.alignItems;
    }
    if (FrameCfg.alignValues.includes(entry.justifyContent))
    {
        cleaned.justifyContent = entry.justifyContent;
    }
    if (typeof entry.opacity === Types.number && Number.isFinite(entry.opacity))
    {
        const rounded = roundTwo(entry.opacity);
        if (Math.abs(rounded - TransformCfg.fullOpacity) >= TransformCfg.opacityEpsilon)
        {
            cleaned.opacity = rounded;
        }
    }
    for (const field of rowConfig.transformFields)
    {
        const next = cleanNumber(entry[field.key], field.neutral, field.precision);
        if (next !== undefined)
        {
            cleaned[field.key] = next;
        }
    }
    if (entry.flipX === true)
    {
        cleaned.flipX = true;
    }
    if (entry.flipY === true)
    {
        cleaned.flipY = true;
    }
    if (
        typeof entry.blendMode === Types.string
        && entry.blendMode
        && entry.blendMode !== TransformCfg.defaultBlendMode
    )
    {
        cleaned.blendMode = entry.blendMode;
    }
    if (
        cleaned.glowRadius !== undefined
        && typeof entry.glowColor === Types.string
        && entry.glowColor
    )
    {
        cleaned.glowColor = entry.glowColor;
    }
    return cleaned;
}

function tidyComponents(def)
{
    const components = def.art?.components;
    if (components && typeof components === Types.object)
    {
        for (const id of Object.keys(components))
        {
            const cleaned = cleanComponentEntry(components[id] || {});
            if (!Object.keys(cleaned).length)
            {
                delete components[id];
            }
            else
            {
                components[id] = cleaned;
            }
        }
        if (!Object.keys(components).length)
        {
            delete def.art.components;
        }
    }
    if (Array.isArray(def.art?.groups) && !def.art.groups.length)
    {
        delete def.art.groups;
    }
    if (def.art && !Object.keys(def.art).length)
    {
        delete def.art;
    }
}

function applyComponentPatch(def, componentId, patch)
{
    def.art ||= {};
    def.art.components ||= {};
    const merged = {
        ...(def.art.components[componentId] || {}),
        ...patch,
    };
    const cleaned = cleanComponentEntry(merged);
    if (!Object.keys(cleaned).length)
    {
        delete def.art.components[componentId];
    }
    else
    {
        def.art.components[componentId] = cleaned;
    }
    tidyComponents(def);
}

function hasManaCost(def)
{
    return Number(def?.resourceCosts?.mana ?? def?.manaCost ?? TransformCfg.zero)
        > TransformCfg.zero;
}

function sourceDisplayName(href, fallbackKey)
{
    if (!href)
    {
        return StudioText(fallbackKey);
    }
    if (href.startsWith(CustomSrc.dataPrefix))
    {
        return StudioText(CustomSrc.pastedLabelKey);
    }
    const stripped = href.split(CustomSrc.queryChars[TransformCfg.zero])[TransformCfg.zero];
    const parts = stripped.split(CustomSrc.slash).filter(Boolean);
    return parts[parts.length - 1] || href;
}

function componentRow(def, entry)
{
    const own = def?.art?.components?.[entry.id] || {};
    const hasOverride = Object.keys(own).length > TransformCfg.zero;
    const uniformScale = own.scale ?? TransformCfg.fullScale;
    const source = hasOverride ? SourceKind.override : SourceKind.default;
    const layerId = FrameCfg.idPrefix + entry.id;
    const label = StudioText(FrameCfg.labelTextPrefix + entry.labelKey);
    const hasTransform = rowConfig.transformFields.some((field) => own[field.key] !== undefined)
        || own.opacity !== undefined
        || own.flipX === true
        || own.flipY === true
        || Boolean(own.blendMode);
    const subKey = entry.isSubComponent ? FrameCfg.subItemLabelKey : FrameCfg.subLabelKey;
    return {
        id: layerId,
        layerId,
        componentId: entry.id,
        parentId: entry.parent ? FrameCfg.idPrefix + entry.parent : null,
        hasChildren: Boolean(entry.hasChildren),
        isSubComponent: Boolean(entry.isSubComponent),
        supportsArt: Boolean(entry.supportsArt),
        label,
        value: own.visible !== false,
        locked: false,
        fixed: true,
        isBackground: false,
        isCustom: false,
        isComponent: true,
        isLocked: own.locked === true,
        source,
        sourceLabel: StudioText(FrameCfg.sourceTextPrefix + source),
        sourceTip: StudioText(FrameCfg.sourceTipPrefix + source),
        box: null,
        defaultOpacity: TransformCfg.fullOpacity,
        hasTransform: hasOverride && hasTransform,
        alignItems: own.alignItems ?? null,
        justifyContent: own.justifyContent ?? null,
        transform: {
            opacity: own.opacity ?? TransformCfg.fullOpacity,
            rotation: own.rotation ?? TransformCfg.zero,
            scale: uniformScale,
            scaleX: own.scaleX ?? uniformScale,
            scaleY: own.scaleY ?? uniformScale,
            flipX: own.flipX === true,
            flipY: own.flipY === true,
            x: own.x ?? TransformCfg.zero,
            y: own.y ?? TransformCfg.zero,
            blendMode: own.blendMode ?? TransformCfg.defaultBlendMode,
            hue: own.hue ?? TransformCfg.zero,
            saturate: own.saturate ?? TransformCfg.defaultPercent,
            brightness: own.brightness ?? TransformCfg.defaultPercent,
            contrast: own.contrast ?? TransformCfg.defaultPercent,
            glowColor: own.glowColor ?? TransformCfg.defaultGlowColor,
            glowRadius: own.glowRadius ?? TransformCfg.defaultGlowRadius,
        },
        asset: {
            value: own.href ?? null,
            effectiveId: own.href ?? null,
            name: sourceDisplayName(own.href, subKey),
            thumbUrl: own.href ?? null,
            choices: [],
        },
    };
}

/** Returns editable card frame component & sub-component rows. */
export function CardComponentRows(def)
{
    if (!def)
    {
        return [];
    }
    const manaActive = hasManaCost(def);
    return FrameCfg.entries
        .filter((entry) => !entry.requiresMana || manaActive || Boolean(def.art?.components?.[entry.id]))
        .map((entry) => componentRow(def, entry));
}

/** Returns user-defined groups on the card (`def.art.groups`). */
export function CardArtGroups(def)
{
    return Array.isArray(def?.art?.groups) ? def.art.groups : [];
}

/** Groups 2+ layer/component ids into a named group on the selected card; returns group id. */
export function GroupCardItems(memberIds, label = null)
{
    const unique = [...new Set((memberIds || []).filter(Boolean))];
    if (unique.length < FrameCfg.minGroupSize)
    {
        return null;
    }
    let createdId = null;
    MutateSelectedCard((def) =>
    {
        def.art ||= {};
        def.art.groups ||= [];
        for (const existing of def.art.groups)
        {
            existing.members = (existing.members || []).filter((id) => !unique.includes(id));
        }
        def.art.groups = def.art.groups.filter((existing) =>
            existing.members.length >= FrameCfg.minGroupSize);
        createdId = FrameCfg.groupIdPrefix + Date.now();
        const name = label || StudioText(FrameCfg.defaultGroupNameKey, {
            index: def.art.groups.length + 1,
        });
        def.art.groups.push({
            id: createdId,
            name,
            members: unique,
        });
        tidyComponents(def);
    }, EDIT_OPTIONS);
    return createdId;
}

/** Dissolves a user-defined group on the selected card. */
export function UngroupCardItems(groupId)
{
    MutateSelectedCard((def) =>
    {
        if (!Array.isArray(def.art?.groups))
        {
            return;
        }
        def.art.groups = def.art.groups.filter((group) => group.id !== groupId);
        tidyComponents(def);
    }, EDIT_OPTIONS);
}

/** Shows or hides a card frame component on the selected card as an undoable edit. */
export function SetCardComponentShown(componentId, shown)
{
    MutateSelectedCard((def) =>
    {
        applyComponentPatch(def, componentId, { visible: shown ? undefined : false });
    }, EDIT_OPTIONS);
}

/** Locks or unlocks a card frame component from canvas dragging on the selected card. */
export function SetCardComponentLocked(componentId, locked)
{
    MutateSelectedCard((def) =>
    {
        applyComponentPatch(def, componentId, { locked: locked ? true : undefined });
    }, EDIT_OPTIONS);
}

/** Sets or clears a custom image URL/path (`href`) for an image-capable card component. */
export function SetCardComponentSource(componentId, href)
{
    MutateSelectedCard((def) =>
    {
        applyComponentPatch(def, componentId, { href: href || undefined });
    }, EDIT_OPTIONS);
}

/** Updates a card frame component's transform/alignment/appearance; live:true coalesces undo bursts. */
export function SetCardComponentTransform(componentId, patch, { live = false } = {})
{
    if (live)
    {
        ApplyLiveCardEdit(liveComponentBurst(), (def) =>
        {
            applyComponentPatch(def, componentId, patch);
        });
        return;
    }
    MutateSelectedCard((def) =>
    {
        applyComponentPatch(def, componentId, patch);
    }, EDIT_OPTIONS);
}

/** Applies a batch of component/art-layer patches in one atomic undoable edit. */
export function ApplyBatchComponentPatches(componentPatches, { live = false } = {})
{
    const run = (def) =>
    {
        for (const { componentId, patch } of componentPatches)
        {
            applyComponentPatch(def, componentId, patch);
        }
    };
    if (live)
    {
        ApplyLiveCardEdit(liveComponentBurst(), run);
        return;
    }
    MutateSelectedCard(run, EDIT_OPTIONS);
}

/** Commits any live card component transform burst to the gallery tile and score state. */
export function CommitCardComponentTransform()
{
    componentBurst?.end();
    CommitLiveCardEdit();
}

/** Resets a single card frame component's position, scale, visibility, source, and filters to default. */
export function ResetCardComponent(componentId)
{
    MutateSelectedCard((def) =>
    {
        if (def.art?.components)
        {
            delete def.art.components[componentId];
        }
        tidyComponents(def);
    }, EDIT_OPTIONS);
}
