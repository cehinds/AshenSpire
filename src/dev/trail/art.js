import { reviewedCardArtCatalog } from '../../content/reviewedCardArt.generated.js';
import { layeredCardArtCatalog } from '../../content/layeredCardArt.generated.js';
import trailConfig from './trailConfig.json' with { type: 'json' };

const { art: cfg, empty } = trailConfig;
const SKIP_OPS = new Set(cfg.skipOps);

export function RoadRecipe(card, art)
{
    const power = card.tags?.includes(art.tag);
    const ops = power ? card.triggers.flatMap(trigger => trigger.do) : card.effects;
    if (power) return ops.some(effect => effect.op === cfg.drawOp) ? cfg.powerDraw : cfg.powerBlock;
    if (ops.some(effect => effect.status === art.modifier)) return cfg.bleed;
    if (ops.some(effect => effect.hits > 1)) return cfg.multi;
    return ops[0]?.op;
}

function asset(id, data)
{
    return data.art.catalog[id] ?? reviewedCardArtCatalog.assets[id] ?? layeredCardArtCatalog.assets[id];
}

// The shared renderer lays out 512 x 640 art. Each foreground object stays square.
function sprite(layer, index, aspect, data)
{
    const row = asset(layer.asset, data);
    const css = {
        position: cfg.position, objectFit: cfg.objectFit, pointerEvents: cfg.pointerEvents,
        left: layer.x + cfg.percent, top: layer.y + cfg.percent, width: layer.size + cfg.percent,
        height: layer.size * aspect + cfg.percent, zIndex: String(index + 1),
        opacity: String(layer.alpha), mixBlendMode: row.role === cfg.effectRole || layer.asset.includes(cfg.glowToken) ? cfg.blendScreen : cfg.blendNormal,
        transform: cfg.transformPrefix + layer.angle + cfg.transformSuffix,
    };
    return { id: cfg.objectPrefix + index, assetId: layer.asset, label: row.label || row.name, path: row.path, css };
}

function composition(card, data)
{
    const { actions, patterns } = data.campaign;
    const effects = card.effects || [];
    const keys = [
        card.id.split(cfg.dot).at(-1),
        ...effects.map(effect => effect.status),
        ...effects.map(effect => effect.op).filter(op => !SKIP_OPS.has(op)),
        ...effects.map(effect => effect.op),
    ];
    const key = keys.find(name => name && Object.hasOwn(actions, name));
    const pool = patterns[card.type];
    if (!key || !pool) return null;
    const [object, glow, background] = actions[key];
    const seed = [...card.id].reduce((n, c) => (Math.imul(n, cfg.seedMultiplier) + c.charCodeAt(0)) >>> 0, 0);
    const angle = seed % cfg.angleMod - cfg.angleOffset;
    return {
        background,
        layers: [
            { asset: pool[seed % pool.length], x: cfg.centerX, y: cfg.centerY, size: cfg.patternLayer.size, angle, alpha: cfg.patternLayer.alpha },
            { asset: object.includes(cfg.dot) ? object : cfg.roadPrefix + object, x: cfg.centerX, y: cfg.centerY, size: cfg.objectLayer.size, angle: -angle, alpha: cfg.objectLayer.alpha },
            { asset: cfg.roadPrefix + glow, x: cfg.centerX + angle, y: cfg.glowY, size: cfg.glowLayer.size, angle: cfg.glowAngleScale * angle, alpha: cfg.glowLayer.alpha },
        ],
    };
}

export function ArtForRoad(data, campaign = false)
{
    const cache = new Map();
    const size = layeredCardArtCatalog.selection.coordinateSpace;
    return card =>
    {
        if (!card?.id || !Array.isArray(card.effects)) return null;
        const featured = data.cards.some(row => row.id === card.id);
        if (!featured && !campaign) return null;
        const code = featured ? RoadRecipe(card, data.art) : card.id;
        if (cache.has(code)) return cache.get(code);
        const recipe = featured ? data.art.recipes[code] : composition(card, data);
        if (!recipe || !asset(recipe.background, data) || recipe.layers.some(layer => !asset(layer.asset, data))) return null;
        const path = asset(recipe.background, data).path;
        const sprites = recipe.layers.map((layer, index) => sprite(layer, index, size.width / size.height, data));
        const componentArt = { code, label: card.name, path, sprites, coordinateSpace: size };
        const art = {
            kind: cfg.kind, equipment: false, path, fit: cfg.fit, position: cfg.artPosition,
            componentArt, layers: [], statuses: [], filter: empty,
        };
        cache.set(code, art);
        return art;
    };
}
