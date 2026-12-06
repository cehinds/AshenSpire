// The mockup's fixed codes (A, A2, B6, E, P…) as aliases: a seed file the registry's own labels
// are matched to, so the codes people already quote still name the same things.
import seed from '../../config/labels.json' with { type: 'json' };

function partAlias(region, part)
{
    return {
        code: part.code,
        name: part.name,
        selector: part.selector,
        about: part.about ?? null,
        options: part.options ?? null,
        aliasParent: part.parent ?? region.code,
        isRegion: false,
    };
}

function regionAlias(region)
{
    return {
        code: region.code,
        name: region.name,
        selector: region.selector,
        about: null,
        options: null,
        aliasParent: null,
        isRegion: true,
    };
}

/** Every alias (regions, then their parts) that has a selector to find it by. */
export function AliasList()
{
    return seed.regions
        .flatMap((region) => [
            regionAlias(region),
            ...region.parts.map((part) => partAlias(region, part)),
        ])
        .filter((alias) => alias.selector);
}
