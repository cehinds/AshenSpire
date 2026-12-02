import { cardTokenEffects } from '../model/validate/tokenBindings.js';
import { cardArtLayers } from '../content/generated/cardArtLayers.js';
import { reviewedCardArtCatalog } from '../content/reviewedCardArt.generated.js';
import { layeredCardArtCatalog } from '../content/layeredCardArt.generated.js';
import { CardArtCutout, CardArtPresetParts, StatusSymbolConfig } from './cardStatusSymbols.js';

const center = 50;
const defaultScale = 80;
const fullPercent = 100;
const blendModes = new Set(['normal', 'screen', 'multiply', 'overlay', 'color']);

/** Status grants from the card's supported effect-bearing fields. */
export function CardAppliedStatusIds(def)
{
    const effects = [...cardTokenEffects(def), ...(Array.isArray(def?.comboHook?.effects)
        ? def.comboHook.effects : [])];
    return effects.filter(effect => ['applyStatus', 'buildup'].includes(effect?.op)
        && typeof effect.status === 'string').map(effect => effect.status);
}

export function CardArtRuleMatches(def, rule)
{
    if (!def || !rule)
    {
        return false;
    }
    switch (rule.matchKind)
    {
        case 'default': return true;
        case 'type': return def.type === rule.matchValue;
        case 'status':
            return CardAppliedStatusIds(def).includes(rule.matchValue);
        case 'tag':
            return [...(def.tags || []), ...(def.cardTags || [])]
                .some(tag => (typeof tag === 'string' ? tag : tag?.id) === rule.matchValue);
        default: return false;
    }
}

export function MatchingCardArtRules(def, rules, { includeDisabled = false } = {})
{
    if (!def || !rules?.layers?.length)
    {
        return [];
    }
    return rules.layers.filter(rule =>
    {
        const id = rule?.target === 'trim' ? rule.trimId : rule?.assetId;
        return id && (includeDisabled || rule.enabled !== false) && CardArtRuleMatches(def, rule);
    }).sort((first, second) => (first.zIndex ?? 0) - (second.zIndex ?? 0));
}

export function ConfiguredCardArtRules(registries)
{
    return registries?.cardArtLayers ?? cardArtLayers;
}

function number(value, fallback)
{
    return value != null && Number.isFinite(Number(value)) ? Number(value) : fallback;
}

export function GlobalCardArtSprites(def, registries)
{
    const rules = ConfiguredCardArtRules(registries);
    const config = StatusSymbolConfig(registries);
    const sprites = [];
    for (const rule of MatchingCardArtRules(def, rules))
    {
        if (rule.target === 'trim')
        {
            continue;
        }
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
        sprites.push({ id, assetId, label: rule.name || id, path: asset?.path, parts, css });
    }
    return sprites;
}
