import ui from './designCanvas.json' with { type: 'json' };

export function DesignDragPayload(kind, id)
{
    return JSON.stringify({ kind, id });
}

export function ParseDesignDragPayload(raw)
{
    try
    {
        const payload = JSON.parse(raw);
        return Object.hasOwn(ui.dragKinds, payload.kind) && typeof payload.id === ui.tokens.string
            && payload.id ? payload : null;
    }
    catch
    {
        return null;
    }
}

export function ApplyDesignDrop(payload, handlers)
{
    if (!payload || !Object.hasOwn(ui.dragKinds, payload.kind))
    {
        return false;
    }
    return Boolean(handlers[payload.kind]?.(payload.id));
}
