const limits = Object.freeze({
    x: [-100, 100],
    y: [-100, 100],
    scale: [0.05, 4],
    rotation: [-360, 360],
});
const regionNames = new Set(['art', 'title', 'rules']);

export function DesignTransform(values = {})
{
    const result = {};
    for (const [key, [min, max]] of Object.entries(limits))
    {
        const value = values?.[key];
        if (Number.isFinite(value))
        {
            result[key] = Math.min(max, Math.max(min, value));
        }
    }
    return result;
}

export function SpriteAngle(sprite)
{
    const match = sprite?.css?.transform?.match(/rotate\(([+-]?[\d.]+)deg\)/i);
    return match ? Number(match[1]) : 0;
}

export function WithSpriteTransform(sprite, values)
{
    if (!values)
    {
        return sprite;
    }
    const edit = DesignTransform(values);
    if (!Object.keys(edit).length)
    {
        return sprite;
    }
    const css = { ...sprite.css };
    if (edit.x)
    {
        css.left = `calc(${css.left || '0%'} + ${edit.x}%)`;
    }
    if (edit.y)
    {
        css.top = `calc(${css.top || '0%'} + ${edit.y}%)`;
    }
    if (Object.hasOwn(edit, 'rotation'))
    {
        const angle = `rotate(${edit.rotation}deg)`;
        const rotation = /rotate\([^)]*\)/i;
        css.transform = rotation.test(css.transform)
            ? css.transform.replace(rotation, angle)
            : `${css.transform || ''} ${angle}`.trim();
    }
    if (edit.scale && edit.scale !== 1)
    {
        css.transform = `${css.transform || ''} scale(${edit.scale})`.trim();
    }
    return { ...sprite, css };
}

export function RegionGeometry(layer, doc, layout)
{
    if (!regionNames.has(layer.id) || !Object.hasOwn(layout || {}, layer.id))
    {
        return layer;
    }
    const { x = 0, y = 0, scale = 1, rotation } = DesignTransform(layout[layer.id]);
    return {
        ...layer,
        x: layer.x + doc.width * x / 100 + layer.w * (1 - scale) / 2,
        y: layer.y + doc.height * y / 100 + layer.h * (1 - scale) / 2,
        w: layer.w * scale,
        h: layer.h * scale,
        rotation: rotation ?? layer.rotation,
    };
}

export function PinnedStack(requested, locked = {})
{
    const ids = [...new Set(requested)];
    const result = new Array(ids.length);
    const pinned = new Set();
    for (const [id, index] of Object.entries(locked || {}))
    {
        if (ids.includes(id) && Number.isInteger(index) && index >= 0
            && index < ids.length && result[index] === undefined)
        {
            result[index] = id;
            pinned.add(id);
        }
    }
    const free = ids.filter(id => !pinned.has(id));
    let cursor = 0;
    return Array.from(result, id => id ?? free[cursor++]);
}

export function MoveInStack(current, moving, target, locked = {})
{
    if (!current.includes(target) || Object.hasOwn(locked, target))
    {
        return current;
    }
    const chosen = current.filter(id => moving.includes(id) && !Object.hasOwn(locked, id));
    if (!chosen.length || chosen.includes(target))
    {
        return current;
    }
    const free = current.filter(id => !chosen.includes(id) && !Object.hasOwn(locked, id));
    const insertion = free.indexOf(target) + Number(current.indexOf(chosen[0]) < current.indexOf(target));
    free.splice(insertion, 0, ...chosen);
    return PinnedStack([...free, ...current], locked);
}

export function AddedCardSprites(added, config, createSprite, above = 0)
{
    const result = [];
    for (const [id, assetId] of Object.entries(added || {}))
    {
        if (!id || typeof assetId !== 'string')
        {
            continue;
        }
        const sprite = createSprite({
            id, assetId: '', label: id, css: {
                position: 'absolute', left: '50%', top: '50%', width: '40%', height: '40%',
                objectFit: 'contain', transformOrigin: '50% 50%',
                transform: 'translate(-50%, -50%)', zIndex: String(above + result.length + 1),
            },
        }, assetId, config);
        if (sprite.path || sprite.parts?.length)
        {
            result.push(sprite);
        }
    }
    return result;
}

export function RemoveFromStack(current, removing, locked = {})
{
    const removable = removing.filter(id => !Object.hasOwn(locked, id));
    const remaining = current.filter(id => !removable.includes(id));
    const cannotKeepAnchor = Object.entries(locked).some(([id, index]) =>
        remaining.includes(id) && index >= remaining.length);
    return cannotKeepAnchor ? null : PinnedStack(remaining, locked);
}
