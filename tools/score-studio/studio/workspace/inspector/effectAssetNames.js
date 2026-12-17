import config from './effectAssetNames.json' with { type: 'json' };
import { layeredCardArtCatalog } from '../../../../../src/content/layeredCardArt.generated.js';
import { balance } from '../../../../../src/content/balance.js';

function normalized(name)
{
    return String(name || '').normalize().trim().toLocaleLowerCase();
}

export function EffectAssetTags(asset)
{
    const tags = new Set(asset.category ? [asset.category] : []);
    for (const entries of Object.values(balance.cardArt.tagArt || {}))
    {
        for (const [tag, assetId] of Object.entries(entries))
        {
            if (assetId === asset.id)
            {
                tags.add(tag);
            }
        }
    }
    for (const [tag, index] of Object.entries(layeredCardArtCatalog.selection.projectiles || {}))
    {
        if (asset.id === config.prefix + index)
        {
            tags.add(tag);
        }
    }
    return [...tags];
}

export function EffectNameTaken(name, assetId, catalog, overrides = {})
{
    const key = normalized(name);
    return catalog.some((entry) => entry.kind === config.effectKind
        && entry.id !== assetId
        && normalized(overrides[entry.id] || entry.baseName || entry.name) === key);
}

export function GenerateEffectName(asset, catalog, overrides = {})
{
    const tag = EffectAssetTags(asset)
        .map((value) => value.replace(/[-_:]+/g, config.tagWordSeparator))
        .find((value) =>
        !normalized(asset.baseName || asset.name).includes(normalized(value)));
    const base = [asset.baseName || asset.name, tag].filter(Boolean).join(config.separator);
    let candidate = base;
    let suffix = config.firstSuffix;
    while (EffectNameTaken(candidate, asset.id, catalog, overrides))
    {
        candidate = base + config.suffixPrefix + suffix;
        suffix += 1;
    }
    return candidate;
}

export function EffectAssetMatches(asset, query, overrides = {})
{
    const term = normalized(query);
    return !term || [overrides[asset.id], asset.name, asset.baseName, asset.id,
        asset.category, asset.kind, ...EffectAssetTags(asset)]
        .some((value) => normalized(value).includes(term));
}
