import { balance } from '../content/balance.js';
import { layeredCardArtCatalog as base } from '../content/layeredCardArt.generated.js';
import { reviewedCardArtCatalog as reviewed } from '../content/reviewedCardArt.generated.js';
import { StatusTreatmentBlendModes, StatusTreatmentFilter } from './cardArtTreatmentCss.js';

export { StatusTreatmentBlendModes };

const objectSlot = /^(?:object|secondaryObject)(?:-|$)/;
const statusAliases = {
    bleeding: 'bleed',
    burning: 'burn',
    frozen: 'frost',
    chilled: 'frost',
    blight: 'necroticBlight',
};

function objectIds(recipes, layerKey)
{
    return Object.values(recipes).flatMap((recipe) => recipe[layerKey]
        .filter((sprite) => objectSlot.test(sprite.id))
        .map((sprite) => sprite.assetId));
}

const usedObjects = new Set([
    ...objectIds(base.compositions, 'layers'),
    ...objectIds(reviewed.records, 'sprites'),
    ...Object.values(reviewed.proceduralObjects).map((sprite) => sprite.assetId),
    ...Object.values(reviewed.proceduralModifiers.stats).map((stat) => stat.assetId),
]);

export const StatusSymbolAssets = Object.freeze(Object.fromEntries([...usedObjects]
    .filter((id) => id && (Object.hasOwn(reviewed.assets, id) || Object.hasOwn(base.assets, id)))
    .map((id) => [id, reviewed.assets[id] ?? base.assets[id]])));

export const StatusTreatmentAssets = Object.freeze(Object.fromEntries(
    Object.entries({ ...base.assets, ...reviewed.assets, ...balance.cardArt.artLibraryCutouts })
        .filter(([id]) => !/(^|\.)background(\.|$)/.test(id)),
));

export function CardArtPreset(config, id)
{
    const library = config?.artLibrary || {};
    return Object.hasOwn(library, id) ? library[id] : null;
}

export function CardArtCutout(config, id)
{
    const extra = config?.artLibraryCutouts || {};
    if (Object.hasOwn(extra, id))
    {
        return extra[id];
    }
    return Object.hasOwn(StatusTreatmentAssets, id) ? StatusTreatmentAssets[id] : null;
}

export function StatusSymbolConfig(registries)
{
    return registries?.balance?.cardArt ?? balance.cardArt;
}

export function StatusCueId(id)
{
    return Object.hasOwn(statusAliases, id)
        ? statusAliases[id]
        : id;
}

export function ConfiguredStatusSymbol(config, id)
{
    const symbols = config.statusSymbols ?? balance.cardArt.statusSymbols;
    const tag = `status:${id}`;
    const canonical = `status:${StatusCueId(id)}`;
    const assetId = symbols?.[tag] ?? symbols?.[canonical];
    const treatments = config.statusTreatments
        ?? (!config.statusSymbols && balance.cardArt.statusTreatments);
    const assignment = treatments?.[tag] ?? treatments?.[canonical];
    const treatment = CardArtPreset(config, assignment?.presetId) ?? assignment;
    const fallback = Object.hasOwn(StatusSymbolAssets, assetId) && StatusSymbolAssets[assetId];
    const focalId = treatment?.focal?.assetId;
    const asset = CardArtCutout(config, focalId) || fallback;
    return asset ? { asset, treatment, config } : null;
}

function limit(value, fallback, low, high)
{
    return Number.isFinite(value) ? Math.max(low, Math.min(high, value)) : fallback;
}

function layerTransform(anchor, layer)
{
    const scale = limit(layer.scale, 1, 0.05, 3);
    return {
        x: anchor.x + limit(layer.x, 0, -1, 1) * anchor.width,
        y: anchor.y + limit(layer.y, 0, -1, 1) * anchor.height,
        width: anchor.width * scale,
        height: anchor.height * scale,
        rotation: limit(layer.rotation, 0, -360, 360),
        opacity: anchor.opacity * limit(layer.opacity, 1, 0, 1),
        blendMode: StatusTreatmentBlendModes.includes(layer.blendMode) ? layer.blendMode : 'normal',
    };
}

function layerSprite({ asset, id, anchor, layer, space, zIndex, filter })
{
    const sprite = structuredClone(reviewed.proceduralObjects.skill);
    const transform = layerTransform(anchor, layer);
    const { x, y, width, height, opacity, rotation, blendMode } = transform;
    const radians = rotation * Math.PI / 180;
    const cosine = Math.cos(radians);
    const sine = Math.sin(radians);
    Object.assign(sprite, {
        id,
        assetId: asset.id,
        label: asset.name,
        path: asset.path,
        transform,
        affine: [cosine, sine, -sine, cosine],
        zIndex,
    });
    Object.assign(sprite.css, {
        left: `${100 * x / space.width}%`,
        top: `${100 * y / space.height}%`,
        width: `${100 * width / space.width}%`,
        height: `${100 * height / space.height}%`,
        opacity: String(opacity),
        ...(filter && { filter }),
        mixBlendMode: blendMode,
        transform: `translate(-50%, -50%) matrix(${sprite.affine.join(',')},0,0)`,
        zIndex: String(zIndex),
    });
    return sprite;
}

export function StatusSymbolSprites({ symbol, status, space, layout, position, zIndex = 0 })
{
    const { asset, treatment } = symbol;
    const anchor = position
        ? { ...layout, ...position }
        : reviewed.proceduralObjects.skill.transform;
    const sprites = [];
    for (const slot of ['back', 'focal', 'front'])
    {
        const layer = treatment?.[slot] ?? {};
        const focal = slot === 'focal';
        const layerAsset = focal ? asset : CardArtCutout(symbol.config, layer.assetId);
        if (!layerAsset?.path)
        {
            continue;
        }
        const focalId = position ? `status-${status}-mark` : 'object';
        const id = focal ? focalId : `status-${status}-${slot}`;
        const markFilter = focal && position && layout.filter;
        const filter = [layer.filter, markFilter]
            .map(StatusTreatmentFilter)
            .filter(Boolean)
            .join(' ');
        const sprite = layerSprite({
            asset: layerAsset,
            id,
            anchor,
            layer,
            space,
            zIndex: zIndex + sprites.length,
            filter,
        });
        if (!position && slot === 'back')
        {
            sprite.id += '-aura';
        }
        sprites.push(sprite);
    }
    return sprites;
}

// A square unit space makes each cutout relative to its enclosing layer in any card or preview.
export function CardArtPresetParts(config, presetId, layerId = presetId)
{
    const preset = CardArtPreset(config, presetId);
    if (!preset)
    {
        return [];
    }
    const space = { width: 1, height: 1 };
    const anchor = { ...space, x: 0.5, y: 0.5, opacity: 1 };
    const parts = [];
    for (const role of ['back', 'focal', 'front'])
    {
        const layer = preset[role];
        const asset = CardArtCutout(config, layer?.assetId);
        if (asset?.path)
        {
            parts.push(layerSprite({
                asset,
                id: `${layerId}-${role}`,
                anchor,
                layer,
                space,
                zIndex: parts.length,
                filter: StatusTreatmentFilter(layer.filter),
            }));
        }
    }
    return parts;
}
