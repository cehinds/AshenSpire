// The Art layers section in a card's Properties and the Change art entry points on its preview.
// Choices are stored on the card (def.art.layers) and change only that card.
import rowConfig from './cardArtRows.json' with { type: 'json' };
import { balance } from '../../../src/content/balance.js';
import { layeredCardArtCatalog } from '../../../src/content/layeredCardArt.generated.js';
import effectComponents from '../../../src/content/cardEffectComponents.json' with { type: 'json' };
import { reviewedCardArtCatalog } from '../../../src/content/reviewedCardArt.generated.js';
import {
    AllCardArtAssets,
    CardArtAssetKind,
    CardArtAssetsOfKind,
} from '../../../src/content/cardArtAssets.js';
import { proceduralDefinitionArt } from '../../../src/ui/cardArtComposition.js';
import { PROCEDURAL_BACKGROUND_COLORS } from '../../../src/ui/proceduralCardArt.js';
import {
    CanHideCardArtLayer,
    LayerStackOrder,
} from '../../../src/ui/cardArtOverrides.js';
import { cardCutoutUrl } from '../../../src/ui/layeredCardArt.js';
import { Capitalise, studioRegistries } from './studioCore.js';
import { state } from './studioState.js';
import {
    ApplyLiveCardEdit,
    CommitLiveCardEdit,
    CreateEditBurst,
    MutateSelectedCard,
    SelectedCardDef,
} from './cardEdit.js';
import { StudioText } from '../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
    KeyName,
    MaybeById,
} from './kit/dom.js';
import { BindControls } from './kit/controlBinder.js';
import { FillSelect } from './kit/optionList.js';

const Id = rowConfig.ids;
const Cls = rowConfig.classes;
const Sel = rowConfig.selectors;
const LAYER_KEY = rowConfig.dataKeys.layer;
const BACKGROUND_LAYER = balance.cardArt.fixedLayer;
const Text = rowConfig.strings;
const Types = rowConfig.types;
const TransformCfg = rowConfig.transforms;
const CustomCfg = rowConfig.customLayer;
const SourceKind = rowConfig.sources;
const TintCfg = rowConfig.tint;
const EDIT_OPTIONS = rowConfig.editOptions;
const MOVE_STEP = Object.freeze({
    [KeyName.ArrowUp]: rowConfig.steps.up,
    [KeyName.ArrowDown]: rowConfig.steps.down,
});

let draggedLayer = null;
let transformBurst = null;
const clipboard = {
    layer: null,
    style: null,
};

function liveTransformBurst()
{
    transformBurst ||= CreateEditBurst();
    return transformBurst;
}

function defaultArt(def)
{
    return proceduralDefinitionArt(
        {
            ...def,
            art: undefined,
        },
        { registries: studioRegistries },
    );
}

function effectiveArt(def)
{
    return proceduralDefinitionArt(def, { registries: studioRegistries });
}

function defaultSprites(def)
{
    return defaultArt(def)?.componentArt?.sprites || null;
}

function customSpriteStub(entry)
{
    const asset = lookupAsset(entry.assetId);
    const box = TransformCfg.fallbackBox;
    return {
        id: entry.id,
        assetId: entry.assetId,
        path: asset?.path ?? null,
        label: entry.label || asset?.name || entry.id,
        custom: true,
        css: {
            left: box.leftPct + Text.percent,
            top: box.topPct + Text.percent,
            width: box.widthPct + Text.percent,
            height: box.heightPct + Text.percent,
            opacity: String(TransformCfg.fullOpacity),
            zIndex: String(Number.MAX_SAFE_INTEGER),
        },
    };
}

function allSprites(def)
{
    const base = defaultSprites(def);
    if (!base)
    {
        return null;
    }
    const added = (ownLayers(def).added || [])
        .filter((entry) => entry?.id && lookupAsset(entry.assetId))
        .map(customSpriteStub);
    return added.length
        ? [...base, ...added]
        : base;
}

const CustomSrc = rowConfig.customSource;

function isCustomSource(value)
{
    if (typeof value !== Types.string)
    {
        return false;
    }
    const trimmed = value.trim();
    if (!trimmed)
    {
        return false;
    }
    const lower = trimmed.toLowerCase();
    if (CustomSrc.prefixes.some((prefix) => lower.startsWith(prefix)))
    {
        return true;
    }
    const stripped = lower.split(CustomSrc.queryChars[TransformCfg.zero])[TransformCfg.zero];
    return stripped.includes(CustomSrc.slash)
        && CustomSrc.extensions.some((ext) => stripped.endsWith(ext));
}

function lookupAsset(assetId)
{
    const catalogHit = layeredCardArtCatalog.assets?.[assetId]
        ?? reviewedCardArtCatalog.assets?.[assetId]
        ?? effectComponents.assets?.[assetId]
        ?? null;
    if (catalogHit)
    {
        return catalogHit;
    }
    if (isCustomSource(assetId))
    {
        const clean = assetId.trim();
        const name = clean.toLowerCase().startsWith(CustomSrc.dataPrefix)
            ? StudioText(CustomSrc.pastedLabelKey)
            : clean.split(CustomSrc.queryChars[TransformCfg.zero])[TransformCfg.zero]
                .split(CustomSrc.slash)
                .filter(Boolean)
                .pop() || clean;
        return { path: clean, name };
    }
    return null;
}

function defaultOpacityOf(sprite)
{
    const parsed = Number.parseFloat(sprite?.css?.opacity);
    return Number.isFinite(parsed)
        ? parsed
        : TransformCfg.fullOpacity;
}

function roundTwo(value)
{
    return Math.round(value * TransformCfg.roundPrecision) / TransformCfg.roundPrecision;
}

function ownLayers(def)
{
    return def.art?.layers || {};
}

// Top of the stack first, as the rows read; the background is fixed at the bottom.
function rowLayerIds(def, sprites)
{
    const stack = LayerStackOrder(sprites, ownLayers(def).order);
    const ids = [...stack].reverse();
    return sprites.some((sprite) => sprite.id === BACKGROUND_LAYER)
        ? [
            ...ids,
            BACKGROUND_LAYER,
        ]
        : ids;
}

function isEmptyValue(value)
{
    if (value === undefined || value === null || value === rowConfig.noText)
    {
        return true;
    }
    if (typeof value === Types.string)
    {
        return false;
    }
    if (Array.isArray(value))
    {
        return value.length === 0;
    }
    if (typeof value === Types.object)
    {
        return Object.keys(value).length === 0;
    }
    return false;
}

// Empty choices are removed so a card with the defaults stores no art at all.
function tidyArt(def)
{
    const layers = def.art?.layers;
    if (layers?.transforms && typeof layers.transforms === Types.object)
    {
        for (const layerId of Object.keys(layers.transforms))
        {
            if (isEmptyValue(layers.transforms[layerId]))
            {
                delete layers.transforms[layerId];
            }
        }
    }
    for (const key of Object.keys(layers || {}))
    {
        if (isEmptyValue(layers[key]))
        {
            delete layers[key];
        }
    }
    if (layers && isEmptyValue(layers))
    {
        delete def.art.layers;
    }
    if (def.art && isEmptyValue(def.art))
    {
        delete def.art;
    }
}

function editLayers(edit)
{
    MutateSelectedCard((def) =>
    {
        def.art ||= {};
        def.art.layers ||= {};
        edit(def.art.layers, def);
        tidyArt(def);
    }, EDIT_OPTIONS);
}

function setAsset(layerId, assetId)
{
    editLayers((layers) =>
    {
        layers.assets ||= {};
        if (assetId)
        {
            layers.assets[layerId] = assetId;
            // Picking a custom background image drops the procedural element color wash
            // unless the card already chose an explicit tint.
            if (layerId === BACKGROUND_LAYER && layers.backgroundColor === undefined)
            {
                layers.backgroundColor = TintCfg.noneValue;
            }
        }
        else
        {
            delete layers.assets[layerId];
            if (layerId === BACKGROUND_LAYER && layers.backgroundColor === TintCfg.noneValue)
            {
                delete layers.backgroundColor;
            }
        }
    });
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

function cleanTransformEntry(entry, defaultOpacity)
{
    const cleaned = {};
    if (typeof entry.opacity === Types.number && Number.isFinite(entry.opacity))
    {
        const rounded = roundTwo(entry.opacity);
        if (Math.abs(rounded - defaultOpacity) >= TransformCfg.opacityEpsilon)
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
    if (typeof entry.tintColor === Types.string && entry.tintColor.trim())
    {
        cleaned.tintColor = entry.tintColor.trim();
    }
    return cleaned;
}

function applyTransformToLayers(layers, def, layerId, patch)
{
    const sprite = allSprites(def)?.find((candidate) => candidate.id === layerId);
    const baseOpacity = defaultOpacityOf(sprite);
    layers.transforms ||= {};
    const merged = {
        ...(layers.transforms[layerId] || {}),
        ...patch,
    };
    const cleaned = cleanTransformEntry(merged, baseOpacity);
    if (isEmptyValue(cleaned))
    {
        delete layers.transforms[layerId];
    }
    else
    {
        layers.transforms[layerId] = cleaned;
    }
}

function setTransform(layerId, patch, { live = false } = {})
{
    if (live)
    {
        ApplyLiveCardEdit(liveTransformBurst(), (def) =>
        {
            def.art ||= {};
            def.art.layers ||= {};
            applyTransformToLayers(def.art.layers, def, layerId, patch);
            tidyArt(def);
        });
        return;
    }
    editLayers((layers, def) => applyTransformToLayers(layers, def, layerId, patch));
}

function nextCustomLayerId(def)
{
    const existing = new Set((allSprites(def) || []).map((sprite) => sprite.id));
    let index = 1;
    while (existing.has(`${CustomCfg.idPrefix}${index}`))
    {
        index += 1;
    }
    return `${CustomCfg.idPrefix}${index}`;
}

function addCustomLayer(assetId, initialTransform = null)
{
    const chosenId = lookupAsset(assetId)
        ? assetId
        : CustomCfg.defaultAssetFallback;
    const asset = lookupAsset(chosenId);
    let createdId = null;
    editLayers((layers, def) =>
    {
        createdId = nextCustomLayerId(def);
        layers.added ||= [];
        layers.added.push({
            id: createdId,
            assetId: chosenId,
            label: asset?.name || chosenId,
        });
        const stack = LayerStackOrder(allSprites(def) || [], layers.order);
        layers.order = [
            ...stack.filter((id) => id !== createdId),
            createdId,
        ];
        if (initialTransform && typeof initialTransform === Types.object)
        {
            applyTransformToLayers(layers, def, createdId, initialTransform);
        }
    });
    return createdId;
}

function duplicateLayer(layerId)
{
    const def = SelectedCardDef();
    if (!def)
    {
        return null;
    }
    const sprites = allSprites(def) || [];
    const source = sprites.find((candidate) => candidate.id === layerId);
    if (!source)
    {
        return null;
    }
    const own = ownLayers(def);
    const assetId = own.assets?.[layerId] || source.assetId;
    const ownTransform = own.transforms?.[layerId] || {};
    const nextTransform = {
        ...ownTransform,
        x: (ownTransform.x ?? TransformCfg.zero) + CustomCfg.duplicateOffsetStep,
        y: (ownTransform.y ?? TransformCfg.zero) + CustomCfg.duplicateOffsetStep,
    };
    return addCustomLayer(assetId, nextTransform);
}

function removeCustomLayer(layerId)
{
    editLayers((layers) =>
    {
        if (Array.isArray(layers.added))
        {
            layers.added = layers.added.filter((entry) => entry?.id !== layerId);
        }
        if (layers.assets)
        {
            delete layers.assets[layerId];
        }
        if (layers.transforms)
        {
            delete layers.transforms[layerId];
        }
        if (Array.isArray(layers.hidden))
        {
            layers.hidden = layers.hidden.filter((id) => id !== layerId);
        }
        if (Array.isArray(layers.locked))
        {
            layers.locked = layers.locked.filter((id) => id !== layerId);
        }
        if (Array.isArray(layers.order))
        {
            layers.order = layers.order.filter((id) => id !== layerId);
        }
    });
}

function setLocked(layerId, locked)
{
    editLayers((layers) =>
    {
        const set = new Set(layers.locked || []);
        if (locked)
        {
            set.add(layerId);
        }
        else
        {
            set.delete(layerId);
        }
        layers.locked = [...set];
    });
}

function applyBackgroundColor(layers, color)
{
    if (color === undefined || color === null || color === rowConfig.noText)
    {
        delete layers.backgroundColor;
    }
    else
    {
        layers.backgroundColor = color;
    }
}

function setBackgroundColor(color, { live = false } = {})
{
    if (live)
    {
        ApplyLiveCardEdit(liveTransformBurst(), (def) =>
        {
            def.art ||= {};
            def.art.layers ||= {};
            applyBackgroundColor(def.art.layers, color);
            tidyArt(def);
        });
        return;
    }
    editLayers((layers) => applyBackgroundColor(layers, color));
}

function resetSingleLayer(layerId)
{
    editLayers((layers) =>
    {
        if (layers.assets)
        {
            delete layers.assets[layerId];
        }
        if (layers.transforms)
        {
            delete layers.transforms[layerId];
        }
        if (Array.isArray(layers.hidden))
        {
            layers.hidden = layers.hidden.filter((id) => id !== layerId);
        }
        if (layerId === BACKGROUND_LAYER)
        {
            delete layers.backgroundColor;
        }
    });
}

function setVisible(layerId, visible)
{
    editLayers((layers) =>
    {
        const hidden = new Set(layers.hidden || []);
        if (visible)
        {
            hidden.delete(layerId);
        }
        else
        {
            hidden.add(layerId);
        }
        layers.hidden = [...hidden];
    });
}

function setOrder(order)
{
    editLayers((layers) =>
    {
        layers.order = order;
    });
}

function resetLayers()
{
    MutateSelectedCard((def) =>
    {
        if (def.art)
        {
            delete def.art.layers;
            delete def.art.components;
            delete def.art.groups;
        }
        tidyArt(def);
    }, EDIT_OPTIONS);
}

function currentOrder()
{
    const def = SelectedCardDef();
    const sprites = def && allSprites(def);
    return sprites
        ? LayerStackOrder(
            sprites,
            ownLayers(def).order,
        )
        : null;
}

function focusGrip(layerId)
{
    const rowSelector = Text.layerAttribute + layerId + Text.attributeEnd;
    const row = MaybeById(Id.list)?.querySelector(rowSelector);
    row?.querySelector(Sel.grip)?.focus();
}

// A step of -1 raises the layer one place in the bottom-to-top order.
function moveLayer(layerId, step)
{
    const order = currentOrder();
    const from = order?.indexOf(layerId);
    const to = from - step;
    if (!order || from < 0 || to < 0 || to >= order.length)
    {
        return false;
    }
    order.splice(from, 1);
    order.splice(to, 0, layerId);
    setOrder(order);
    focusGrip(layerId);
    return true;
}

function dropLayer(draggedId, targetId)
{
    const order = currentOrder();
    if (!order || draggedId === targetId || !order.includes(targetId))
    {
        return;
    }
    order.splice(order.indexOf(draggedId), 1);
    order.splice(order.indexOf(targetId) + 1, 0, draggedId);
    setOrder(order);
}

function proceduralRule(layerId)
{
    return (rowConfig.proceduralLabelRules || []).find((entry) =>
    {
        const hasPrefix = !entry.prefix || layerId.startsWith(entry.prefix);
        const hasSuffix = !entry.suffix || layerId.endsWith(entry.suffix);
        return hasPrefix && hasSuffix;
    }) || null;
}

// A configured layer has its own words; a procedural sprite uses its studioText map or sprite label.
function layerLabel(layerId, sprite = null)
{
    if (Object.hasOwn(balance.cardArt.layers, layerId))
    {
        return StudioText(rowConfig.text.layerName + layerId);
    }
    const key = proceduralRule(layerId)?.textKey;
    return key
        ? StudioText(key)
        : Capitalise(sprite?.label || layerId);
}

function assetDisplayName(assetId)
{
    const customName = state.artLayers?.assetNames?.[assetId];
    if (customName)
    {
        return customName;
    }
    if (!assetId)
    {
        return rowConfig.noText;
    }
    return lookupAsset(assetId)?.name ?? assetId;
}

function assetName(assetId)
{
    if (!assetId)
    {
        return rowConfig.noText;
    }
    const name = assetDisplayName(assetId);
    return name === assetId
        ? assetId
        : [assetId, name].join(Text.optionJoin);
}

// The assets a layer may show: its kind's list, and the one it shows now.
function assetIdsOf(layerId, effectiveAsset)
{
    const kind = balance.cardArt.layers[layerId]?.assetKind
        ?? proceduralRule(layerId)?.assetKind
        ?? CardArtAssetKind(effectiveAsset);
    return new Set([
        ...CardArtAssetsOfKind(kind),
        effectiveAsset,
    ]);
}

function assetSelect(layerId, sprite, effectiveAsset, ownAsset)
{
    const select = document.createElement(DomTag.Select);
    select.className = Cls.asset;
    select.setAttribute(DomAttr.ariaLabel, layerLabel(layerId, sprite));
    const options = [...assetIdsOf(layerId, effectiveAsset)].map(assetId => ({
        value: assetId,
        label: assetName(assetId),
        selected: assetId === ownAsset,
    }));
    FillSelect(
        select,
        options,
        {
            placeholder: {
                value: rowConfig.noText,
                label: StudioText(rowConfig.text.defaultOption),
                selected: !ownAsset,
            },
        },
    );
    select.addEventListener(DomEvent.Change, () => setAsset(layerId, select.value));
    return select;
}

// A catalog asset's path, else the procedural sprite's own path when it is the shown asset.
function thumbnailPath(assetId, sprite)
{
    const asset = lookupAsset(assetId);
    if (asset)
    {
        return asset.path;
    }
    return assetId === sprite?.assetId
        ? sprite?.path
        : null;
}

function thumbnailUrl(assetId, sprite)
{
    const path = thumbnailPath(assetId, sprite);
    return path
        ? cardCutoutUrl(path)
        : null;
}

function thumbnail(assetId, sprite)
{
    const image = document.createElement(DomTag.Image);
    image.className = Cls.thumb;
    image.alt = rowConfig.noText;
    const url = thumbnailUrl(assetId, sprite);
    if (url)
    {
        image.src = url;
    }
    return image;
}

function visibilityToggle(layerId, shown)
{
    const box = document.createElement(DomTag.Input);
    box.type = InputType.checkbox;
    box.className = Cls.visible;
    box.checked = shown;
    const locked = !CanHideCardArtLayer(layerId, studioRegistries);
    box.disabled = locked;
    box.title = StudioText(locked
        ? rowConfig.text.lockedTip
        : rowConfig.text.visibleTip);
    box.setAttribute(DomAttr.ariaLabel, box.title);
    box.addEventListener(DomEvent.Change, () => setVisible(layerId, box.checked));
    return box;
}

function gripButton(layerId)
{
    const grip = document.createElement(DomTag.Button);
    grip.type = InputType.button;
    grip.className = Cls.grip;
    grip.textContent = Text.gripGlyph;
    const fixed = layerId === BACKGROUND_LAYER;
    grip.disabled = fixed;
    grip.title = StudioText(fixed
        ? rowConfig.text.gripFixedTip
        : rowConfig.text.gripTip);
    grip.addEventListener(DomEvent.KeyDown, (event) =>
    {
        const step = MOVE_STEP[event.key];
        if (!event.altKey || step === undefined)
        {
            return;
        }
        event.preventDefault();
        moveLayer(layerId, step);
    });
    return grip;
}

function wireDrag(row, layerId)
{
    if (layerId === BACKGROUND_LAYER)
    {
        return;
    }
    row.draggable = true;
    row.addEventListener(DomEvent.DragStart, (event) =>
    {
        draggedLayer = layerId;
        event.dataTransfer.setData(Text.dragData, layerId);
        row.classList.add(Cls.dragging);
    });
    row.addEventListener(DomEvent.DragEnd, () => row.classList.remove(Cls.dragging));
    row.addEventListener(DomEvent.DragOver, (event) => event.preventDefault());
    row.addEventListener(DomEvent.Drop, (event) =>
    {
        event.preventDefault();
        dropLayer(draggedLayer, layerId);
    });
}

function layerRow(layerId, sprite, def)
{
    const own = ownLayers(def);
    const row = document.createElement(DomTag.Div);
    row.className = Cls.row;
    row.dataset[LAYER_KEY] = layerId;
    const effective = own.assets?.[layerId] || sprite.assetId;
    const label = document.createElement(DomTag.Span);
    label.className = Cls.label;
    label.textContent = layerLabel(layerId, sprite);
    const shown = !(own.hidden || []).includes(layerId);
    row.append(
        gripButton(layerId),
        thumbnail(effective, sprite),
        label,
        assetSelect(layerId, sprite, effective, own.assets?.[layerId]),
        visibilityToggle(layerId, shown),
    );
    wireDrag(row, layerId);
    return row;
}

function emptyNote()
{
    const note = document.createElement(DomTag.Paragraph);
    note.className = Cls.empty;
    note.textContent = StudioText(rowConfig.text.empty);
    return note;
}

function assetChoicesOf(layerId, effectiveAsset, sprite)
{
    const choices = [...assetIdsOf(layerId, effectiveAsset)].map((assetId) => (
        {
            value: assetId,
            label: assetDisplayName(assetId),
            hint: assetId,
            thumbUrl: thumbnailUrl(assetId, sprite),
        }
    ));
    return [
        {
            value: null,
            label: StudioText(rowConfig.text.defaultOption),
            hint: sprite?.assetId ?? rowConfig.noText,
            thumbUrl: thumbnailUrl(sprite?.assetId, sprite),
        },
        ...choices,
    ];
}

function layerTransformFacts(own, sprite, layerId)
{
    const ownTransform = own.transforms?.[layerId] || {};
    const defaultOpacity = defaultOpacityOf(sprite);
    const uniformScale = ownTransform.scale ?? TransformCfg.fullScale;
    return {
        defaultOpacity,
        hasTransform: Object.keys(ownTransform).length > 0,
        transform: {
            opacity: ownTransform.opacity ?? defaultOpacity,
            rotation: ownTransform.rotation ?? TransformCfg.zero,
            scale: uniformScale,
            scaleX: ownTransform.scaleX ?? uniformScale,
            scaleY: ownTransform.scaleY ?? uniformScale,
            flipX: ownTransform.flipX === true,
            flipY: ownTransform.flipY === true,
            x: ownTransform.x ?? TransformCfg.zero,
            y: ownTransform.y ?? TransformCfg.zero,
            blendMode: ownTransform.blendMode ?? TransformCfg.defaultBlendMode,
            hue: ownTransform.hue ?? TransformCfg.zero,
            saturate: ownTransform.saturate ?? TransformCfg.defaultPercent,
            brightness: ownTransform.brightness ?? TransformCfg.defaultPercent,
            contrast: ownTransform.contrast ?? TransformCfg.defaultPercent,
            glowColor: ownTransform.glowColor ?? TransformCfg.defaultGlowColor,
            glowRadius: ownTransform.glowRadius ?? TransformCfg.defaultGlowRadius,
            tintColor: ownTransform.tintColor ?? null,
        },
    };
}

function parseBox(liveSprite, baseSprite = null)
{
    const fallback = TransformCfg.fallbackBox;
    const read = (value, backup) =>
    {
        const parsed = Number.parseFloat(value);
        return Number.isFinite(parsed)
            ? parsed
            : backup;
    };
    const base = baseSprite || liveSprite;
    const baseRot = base?.transform?.rotationDeg;
    return {
        leftPct: read(liveSprite?.css?.left, fallback.leftPct),
        topPct: read(liveSprite?.css?.top, fallback.topPct),
        widthPct: read(liveSprite?.css?.width, fallback.widthPct),
        heightPct: read(liveSprite?.css?.height, fallback.heightPct),
        baseLeftPct: read(base?.css?.left, fallback.leftPct),
        baseTopPct: read(base?.css?.top, fallback.topPct),
        baseRotationDeg: Number.isFinite(baseRot)
            ? baseRot
            : TransformCfg.zero,
    };
}

function layerSourceOf(layerId, sprite, own, tagArtAsset)
{
    if (sprite?.custom)
    {
        return SourceKind.custom;
    }
    const hasOwnOverride = Boolean(own.assets?.[layerId])
        || Boolean(own.transforms?.[layerId])
        || (own.hidden || []).includes(layerId)
        || (layerId === BACKGROUND_LAYER && own.backgroundColor !== undefined);
    if (hasOwnOverride)
    {
        return SourceKind.override;
    }
    if (tagArtAsset)
    {
        return SourceKind.tag;
    }
    if ((rowConfig.statusPrefixes || []).some((prefix) => layerId.startsWith(prefix)))
    {
        return SourceKind.status;
    }
    return SourceKind.default;
}

function layerFacts(def, sprites, effectiveSprites, layerId, defaultBgColor)
{
    const own = ownLayers(def);
    const sprite = sprites.find((candidate) => candidate.id === layerId);
    const liveSprite = effectiveSprites?.find((candidate) => candidate.id === layerId) || sprite;
    const isCustom = Boolean(sprite?.custom);
    const ownAsset = own.assets?.[layerId] || null;
    const assetId = ownAsset || sprite?.assetId;
    const isBackground = layerId === BACKGROUND_LAYER;
    const transformFacts = layerTransformFacts(own, sprite, layerId);
    const bgOverride = own.backgroundColor;
    const effectiveBgColor = bgOverride === TintCfg.noneValue
        ? null
        : (bgOverride ?? defaultBgColor ?? null);
    const tagArtAsset = !ownAsset && liveSprite && sprite && liveSprite.assetId !== sprite.assetId;
    return {
        id: layerId,
        label: isCustom
            ? (sprite.label || assetDisplayName(assetId))
            : layerLabel(layerId, sprite),
        shown: !(own.hidden || []).includes(layerId),
        canHide: isCustom || CanHideCardArtLayer(layerId, studioRegistries),
        fixed: isBackground,
        isBackground,
        isCustom,
        isLocked: (own.locked || []).includes(layerId),
        source: layerSourceOf(layerId, sprite, own, tagArtAsset),
        box: parseBox(liveSprite || sprite, sprite),
        assetId,
        assetName: assetName(assetId),
        ownAsset,
        assetChoices: assetChoicesOf(layerId, assetId, sprite),
        thumbUrl: thumbnailUrl(assetId, sprite),
        defaultOpacity: transformFacts.defaultOpacity,
        transform: transformFacts.transform,
        hasTransform: transformFacts.hasTransform,
        ...(isBackground && {
            backgroundColor: {
                value: bgOverride,
                defaultColor: defaultBgColor ?? null,
                effectiveColor: effectiveBgColor,
            },
        }),
    };
}

/** Palette presets for card background color tinting, derived from procedural element colors. */
export function ArtBackgroundTintPresets()
{
    const campPresets = TintCfg.campPresets.map((id) => (
        {
            id,
            color: PROCEDURAL_BACKGROUND_COLORS[id],
        }
    ));
    const presets = [
        ...campPresets,
        ...Object.entries(PROCEDURAL_BACKGROUND_COLORS.element).map(([id, color]) => (
            {
                id,
                color,
            }
        )),
    ];
    const seen = new Set();
    return presets.filter((entry) =>
    {
        const key = entry.color.toLowerCase();
        if (seen.has(key))
        {
            return false;
        }
        seen.add(key);
        return true;
    });
}

/** Vibrant color swatches for per-layer tinting, derived from ethereal element and background palettes. */
export function ArtLayerColorPresets()
{
    const ethereal = Object.entries(balance.cardArt.etherealElementColors || {}).map(([id, color]) => (
        {
            id,
            color,
        }
    ));
    const combined = [...ethereal, ...ArtBackgroundTintPresets()];
    const seen = new Set();
    return combined.filter((entry) =>
    {
        if (!entry?.color)
        {
            return false;
        }
        const key = entry.color.toLowerCase();
        if (seen.has(key))
        {
            return false;
        }
        seen.add(key);
        return true;
    });
}

/** Full cross-category visual asset catalog with cutout URLs for the Art Studio picker. */
export function ArtAssetCatalog()
{
    return AllCardArtAssets().map((entry) => (
        {
            ...entry,
            baseName: entry.name,
            name: state.artLayers?.assetNames?.[entry.id] || entry.name,
            thumbUrl: entry.path
                ? cardCutoutUrl(entry.path)
                : null,
        }
    ));
}

/** The card's art layers, top of the stack first, each with its asset, choices and thumbnail. */
export function ArtLayerList(def)
{
    const art = defaultArt(def);
    const sprites = allSprites(def);
    if (!sprites)
    {
        return [];
    }
    const effectiveSprites = effectiveArt(def)?.componentArt?.sprites || sprites;
    const defaultBgColor = art?.componentArt?.backgroundColor?.color ?? null;
    return rowLayerIds(def, sprites).map((layerId) =>
        layerFacts(def, sprites, effectiveSprites, layerId, defaultBgColor));
}

/** True when the card holds its own art layer or component choices (so Reset has something to drop). */
export function ArtLayersCustomised(def)
{
    return Boolean(def.art?.layers || def.art?.components || def.art?.groups?.length);
}

/** Updates one art layer's transform/appearance on the selected card; live:true coalesces undo. */
export function SetArtLayerTransform(layerId, patch, options = {})
{
    setTransform(layerId, patch, options);
}

/** Commits any live art layer transform edit to the gallery tile and score state. */
export function CommitArtLayerTransform()
{
    transformBurst?.end();
    CommitLiveCardEdit();
}

/** Adds a new custom art layer on the selected card and returns its generated layerId. */
export function AddArtLayer(assetId, initialTransform = null)
{
    return addCustomLayer(assetId, initialTransform);
}

/** Duplicates an existing art layer on the selected card and returns the new layerId. */
export function DuplicateArtLayer(layerId)
{
    return duplicateLayer(layerId);
}

/** Deletes a user-added custom art layer from the selected card. */
export function RemoveArtLayer(layerId)
{
    removeCustomLayer(layerId);
}

/** Renames a user-added custom art layer on the selected card; returns true if renamed. */
export function RenameArtLayer(layerId, label)
{
    const nextName = typeof label === Types.string
        ? label.trim()
        : rowConfig.noText;
    if (!nextName)
    {
        return false;
    }
    let renamed = false;
    editLayers((layers) =>
    {
        const entry = (layers.added || []).find((candidate) => candidate?.id === layerId);
        if (!entry || entry.label === nextName)
        {
            return;
        }
        entry.label = nextName;
        renamed = true;
    });
    return renamed;
}

/** Locks or unlocks a layer against accidental canvas dragging. */
export function SetArtLayerLocked(layerId, locked)
{
    setLocked(layerId, locked);
}

/** Copies a single layer's asset and transform into the Studio art clipboard. */
export function CopyArtLayer(def, layerId)
{
    const layers = ArtLayerList(def);
    const found = layers.find((entry) => entry.id === layerId);
    if (!found)
    {
        return false;
    }
    clipboard.layer = {
        assetId: found.assetId,
        transform: structuredClone(ownLayers(def).transforms?.[layerId] || {}),
    };
    return true;
}

/** Pastes the copied layer onto the selected card as a new custom layer. */
export function PasteArtLayer()
{
    if (!clipboard.layer)
    {
        return null;
    }
    return addCustomLayer(clipboard.layer.assetId, clipboard.layer.transform);
}

/** True when a copied layer is available to paste. */
export function HasCopiedArtLayer()
{
    return Boolean(clipboard.layer);
}

/** Copies the card's entire art.layers customization into the Studio art clipboard. */
export function CopyArtStyle(def)
{
    const layers = ownLayers(def);
    if (isEmptyValue(layers))
    {
        return false;
    }
    clipboard.style = structuredClone(layers);
    return true;
}

/** Applies the copied art.layers style onto the selected card. */
export function PasteArtStyle()
{
    if (!clipboard.style)
    {
        return false;
    }
    editLayers((layers) =>
    {
        for (const key of Object.keys(layers))
        {
            delete layers[key];
        }
        Object.assign(layers, structuredClone(clipboard.style));
    });
    return true;
}

/** True when a copied full card art style is available to paste. */
export function HasCopiedArtStyle()
{
    return Boolean(clipboard.style);
}

/** Sets or clears the background tint color ('none', '#rrggbb', or undefined for default). */
export function SetArtBackgroundColor(color, options = {})
{
    setBackgroundColor(color, options);
}

/** Resets one art layer's asset, visibility, transform and (if background) tint back to default. */
export function ResetArtLayer(layerId)
{
    resetSingleLayer(layerId);
}

/** Shows or hides one art layer of the selected card, as one undoable edit. */
export function SetArtLayerShown(layerId, shown)
{
    setVisible(layerId, shown);
}

/** Picks the asset a layer shows on the selected card; null returns it to the default. */
export function SetArtLayerAsset(layerId, assetId)
{
    setAsset(layerId, assetId);
}

/** Sets the stack order from the layer ids, top first; the fixed background stays out. */
export function SetArtLayerOrder(topFirstIds)
{
    setOrder([...topFirstIds].reverse());
}

/** Raises (step -1) or lowers (step 1) one layer by one place; false when it cannot move. */
export function StepArtLayer(layerId, step)
{
    return moveLayer(layerId, step);
}

/** Drops the selected card's own art layer choices. */
export function ResetArtLayers()
{
    resetLayers();
}

/** Restores the selected card's art block to a captured snapshot (undefined clears it). */
export function RestoreArtLayers(snapshot)
{
    MutateSelectedCard((def) =>
    {
        if (snapshot === undefined)
        {
            delete def.art;
        }
        else
        {
            def.art = structuredClone(snapshot);
        }
        tidyArt(def);
    }, EDIT_OPTIONS);
}

/** Redraws the Art layers rows for the open card; called by the inspector. */
export function RenderCardArtRows(def)
{
    const list = MaybeById(Id.list);
    if (!list)
    {
        return;
    }
    list.replaceChildren();
    const sprites = defaultSprites(def);
    if (!sprites)
    {
        list.append(emptyNote());
        return;
    }
    for (const layerId of rowLayerIds(def, sprites))
    {
        const sprite = sprites.find((candidate) => candidate.id === layerId);
        list.append(layerRow(layerId, sprite, def));
    }
}

/** Opens the Art layers section and puts the cursor on its first asset list. */
export function OpenCardArtPicker()
{
    const section = MaybeById(Id.section);
    if (!section)
    {
        return;
    }
    section.open = true;
    section.scrollIntoView({ block: Text.nearest });
    section.querySelector(Sel.assetSelect)?.focus();
}

function closeMenu()
{
    MaybeById(Id.menu)?.remove();
}

function showMenu(event)
{
    event.preventDefault();
    closeMenu();
    const menu = document.createElement(DomTag.Div);
    menu.id = Id.menu;
    menu.className = Cls.menu;
    menu.style.left = event.clientX + Text.pixel;
    menu.style.top = event.clientY + Text.pixel;
    const item = document.createElement(DomTag.Button);
    item.type = InputType.button;
    item.className = Cls.menuItem;
    item.textContent = StudioText(Text.changeArtText);
    item.addEventListener(DomEvent.Click, () =>
    {
        closeMenu();
        OpenCardArtPicker();
    });
    menu.append(item);
    document.body.append(menu);
}

function onDocumentClick(event)
{
    const target = event.target;
    if (target.closest?.(Text.idPrefix + Id.changeArt))
    {
        OpenCardArtPicker();
    }
    if (target.closest?.(Text.idPrefix + Id.reset))
    {
        resetLayers();
    }
    if (!target.closest?.(Text.idPrefix + Id.menu))
    {
        closeMenu();
    }
}

const ArtRowActions = Object.freeze({
    documentClick: onDocumentClick,
    previewMenu: event =>
    {
        if (event.target.closest?.(Text.idPrefix + Id.preview))
        {
            showMenu(event);
        }
    },
    closeMenu: () =>
    {
        closeMenu();
    },
});

/** Wires Change art, its right-click menu and Reset to default layers, from cardArtRows.json. */
export function Wire()
{
    BindControls(rowConfig.bindings, ArtRowActions);
}
