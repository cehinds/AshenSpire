import { cardArtLayers } from '../content/generated/cardArtLayers.js';
import { reviewedCardArtCatalog } from '../content/reviewedCardArt.generated.js';
import { layeredCardArtCatalog } from '../content/layeredCardArt.generated.js';
import { CardArtCutout, CardArtPresetParts, StatusSymbolConfig } from './cardStatusSymbols.js';

const center = 50;
const defaultScale = 80;
const fullPercent = 100;
const blendModes = new Set(['normal', 'screen', 'multiply', 'overlay', 'color']);

export function MatchingCardArtRules(def, rules, { includeDisabled = false } = {})
{
    if (!def || !rules?.layers?.length)
    {
        return [];
    }
    const tags = [...(def.tags || []), ...(def.cardTags || [])]
        .map(tag => typeof tag === 'string' ? tag : tag?.id);
    const statuses = (def.effects || []).filter(effect => effect?.op === 'applyStatus')
        .map(effect => effect.status);
    return rules.layers.filter(rule =>
    {
        if (!rule?.assetId || (!includeDisabled && rule.enabled === false))
        {
            return false;
        }
        switch (rule.matchKind)
        {
            case 'default': return true;
            case 'type': return def.type === rule.matchValue;
            case 'status': return statuses.includes(rule.matchValue);
            case 'tag': return tags.includes(rule.matchValue);
            default: return false;
        }
    }).sort((first, second) => (first.zIndex ?? 0) - (second.zIndex ?? 0));
}

function number(value, fallback)
{
    return value != null && Number.isFinite(Number(value)) ? Number(value) : fallback;
}

export function GlobalCardArtSprites(def, registries)
{
    const rules = registries?.cardArtLayers ?? cardArtLayers;
    const config = StatusSymbolConfig(registries);
    const sprites = [];
    for (const rule of MatchingCardArtRules(def, rules))
    {
        const { assetId } = rule;
        const id = `global-${rule.id}`;
        const parts = CardArtPresetParts(config, assetId, id);
        const asset = CardArtCutout(config, assetId) ?? reviewedCardArtCatalog.assets[assetId]
            ?? layeredCardArtCatalog.assets[assetId];
        if (!parts.length && !asset?.path)
        {
            continue;
        }
        const size = `${number(rule.scale, defaultScale)}%`;
        const opacity = Math.max(0, Math.min(fullPercent, number(rule.opacity, fullPercent)));
        const css = {
            position: 'absolute',
            left: `${number(rule.x, center)}%`,
            top: `${number(rule.y, center)}%`,
            width: size,
            height: size,
            objectFit: 'contain',
            transform: 'translate(-50%,-50%)',
            opacity: opacity / fullPercent,
            mixBlendMode: blendModes.has(rule.blendMode) ? rule.blendMode : 'normal',
            pointerEvents: 'none',
        };
        sprites.push({ id, assetId, path: asset?.path, parts, css });
    }
    return sprites;
}
