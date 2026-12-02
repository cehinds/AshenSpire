import { DesignTransform, MoveInStack, PinnedStack, RemoveFromStack } from '../../../src/ui/cardDesignGeometry.js';
import { CardArtCutout, CardArtPreset } from '../../../src/ui/cardStatusSymbols.js';
import ui from './designCanvas.json' with { type: 'json' };

let selection = { card: null, ids: [], active: null, region: ui.tokens.layer };

export function LayerSelection(card)
{
    if (selection.card !== card.id)
    {
        selection = { card: card.id, ids: [], active: null, region: ui.tokens.layer };
    }
    return selection;
}

export function ToggleLayer(card, id, checked)
{
    const selection = LayerSelection(card);
    const ids = new Set(selection.ids);
    if (checked)
    {
        ids.add(id);
    }
    else
    {
        ids.delete(id);
    }
    selection.ids = [...ids];
    selection.active = checked ? id : selection.ids.at(-1);
    selection.region = ui.tokens.layer;
}

export function IsLayerLocked(layers, id)
{
    return Object.hasOwn(layers?.locked || {}, id);
}

export function PinLayer(layers, topFirst, id)
{
    layers.locked ||= {};
    if (IsLayerLocked(layers, id))
    {
        delete layers.locked[id];
    }
    else if (topFirst.includes(id))
    {
        layers.locked[id] = topFirst.indexOf(id);
    }
}

export function MoveLayers(layers, topFirst, chosen, target)
{
    layers.order = MoveInStack(topFirst, chosen, target, layers.locked).reverse();
}

export function AddLayer(layers, topFirst, asset, config, offset)
{
    if (!CardArtPreset(config, asset) && !CardArtCutout(config, asset))
    {
        return null;
    }
    layers.added ||= {};
    let index = 1;
    while (Object.hasOwn(layers.added, ui.layerPrefix + index) || topFirst.includes(ui.layerPrefix + index))
    {
        index += 1;
    }
    const id = ui.layerPrefix + index;
    layers.added[id] = asset;
    layers.order = PinnedStack([id, ...topFirst], layers.locked).reverse();
    if (offset)
    {
        layers.transforms ||= {};
        layers.transforms[id] = DesignTransform(offset);
    }
    return id;
}

export function SaveTransform(card, target, values)
{
    const { region, active } = target;
    if (region === ui.tokens.layer && (!active || IsLayerLocked(card.art?.layers, active)))
    {
        return;
    }
    card.art ||= {};
    let container = card.art;
    let key = ui.tokens.layout;
    if (region === ui.tokens.layer)
    {
        card.art.layers ||= {};
        container = card.art.layers;
        key = ui.tokens.transforms;
    }
    const id = region === ui.tokens.layer ? active : region;
    const transformed = DesignTransform(values);
    container[key] ||= {};
    if (Object.keys(transformed).length)
    {
        container[key][id] = { ...container[key][id], ...transformed };
    }
    else
    {
        delete container[key][id];
        if (!Object.keys(container[key]).length)
        {
            delete container[key];
        }
    }
}

export function RemoveLayers(layers, topFirst, chosen)
{
    const removing = chosen.filter(id => Object.hasOwn(layers.added || {}, id));
    const order = RemoveFromStack(topFirst, removing, layers.locked);
    if (!order)
    {
        return false;
    }
    for (const id of removing)
    {
        if (IsLayerLocked(layers, id))
        {
            continue;
        }
        for (const key of [ui.tokens.added, ui.tokens.assets, ui.tokens.transforms])
        {
            if (layers[key])
            {
                delete layers[key][id];
            }
        }
        layers.hidden = layers.hidden?.filter(candidate => candidate !== id) || [];
    }
    layers.order = order.reverse();
    return true;
}
