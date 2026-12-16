import { reviewedCardArtCatalog } from '../../content/reviewedCardArt.generated.js';
import { layeredCardArtCatalog } from '../../content/layeredCardArt.generated.js';

export function RoadRecipe(card, art)
{
    const power = card.tags?.includes(art.tag);
    const ops = power ? card.triggers.flatMap(trigger => trigger.do) : card.effects;
    if (power) return ops.some(effect => effect.op === 'draw') ? 'powerDraw' : 'powerBlock';
    if (ops.some(effect => effect.status === art.modifier)) return 'bleed';
    if (ops.some(effect => effect.hits > 1)) return 'multi';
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
        position: 'absolute', objectFit: 'contain', pointerEvents: 'none',
        left: layer.x + '%', top: layer.y + '%', width: layer.size + '%',
        height: layer.size * aspect + '%', zIndex: String(index + 1),
        opacity: String(layer.alpha), mixBlendMode: row.role === 'effect' || layer.asset.includes('glow') ? 'screen' : 'normal',
        transform: `translate(-50%,-50%) rotate(${layer.angle}deg)`,
    };
    return { id: 'object-' + index, assetId: layer.asset, label: row.label || row.name, path: row.path, css };
}

function composition(card, data)
{
    const { actions, patterns } = data.campaign;
    const effects = card.effects || [];
    const keys = [
        card.id.split('.').at(-1),
        ...effects.map(effect => effect.status),
        ...effects.map(effect => effect.op).filter(op => op !== 'damage' && op !== 'block'),
        ...effects.map(effect => effect.op),
    ];
    const key = keys.find(name => name && Object.hasOwn(actions, name));
    const pool = patterns[card.type];
    if (!key || !pool) return null;
    const [object, glow, background] = actions[key];
    const seed = [...card.id].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 0);
    const angle = seed % 31 - 15;
    return {
        background,
        layers: [
            { asset: pool[seed % pool.length], x: 50, y: 50, size: 84, angle, alpha: .44 },
            { asset: object.includes('.') ? object : 'road.' + object, x: 50, y: 50, size: 72, angle: -angle, alpha: 1 },
            { asset: 'road.' + glow, x: 50 + angle, y: 54, size: 68, angle: 2 * angle, alpha: .85 },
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
            kind: 'simple', equipment: false, path, fit: 'cover', position: '50% 50%',
            componentArt, layers: [], statuses: [], filter: '',
        };
        cache.set(code, art);
        return art;
    };
}
