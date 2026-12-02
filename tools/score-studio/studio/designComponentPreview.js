import config from './designComponents.json' with { type: 'json' };

let staged = null;

export function StageDesignComponent(host, cardId, kind, draft, slot)
{
    staged = { host, cardId, kind, draft, slot };
}

export function ClearDesignComponent()
{
    staged = null;
}

export function CatalogBalance(balance, kind, entries)
{
    const schema = config.kinds[kind];
    return {
        ...balance,
        [schema.branch]: { ...balance[schema.branch], [schema.map]: entries },
    };
}

export function PreviewComponent(faceRegistries, definition, cardId, inspector)
{
    const ordinary = { registries: faceRegistries, definition };
    if (!inspector || !staged?.host.isConnected || staged.cardId !== cardId
        || !staged.host.getClientRects().length)
    {
        return ordinary;
    }
    const { kind, slot, draft } = staged;
    const schema = config.kinds[kind];
    const art = { ...definition.art };
    if (schema.layers)
    {
        if (!slot)
        {
            return ordinary;
        }
        const assets = { ...art.layers?.assets, [slot]: draft.id };
        art.layers = { ...art.layers, assets };
    }
    else
    {
        art.trim = draft.id;
    }
    const branch = faceRegistries.balance[schema.branch];
    const entries = { ...branch[schema.map], [draft.id]: draft.value };
    const registries = {
        ...faceRegistries,
        balance: CatalogBalance(faceRegistries.balance, kind, entries),
    };
    return { registries, definition: { ...definition, art } };
}
