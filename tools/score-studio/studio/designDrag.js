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

export function DesignReplacementId(raw)
{
    const payload = ParseDesignDragPayload(raw);
    return payload?.kind === ui.dragKinds.art ? payload.id : null;
}

export function ApplyDesignDrop(payload, handlers)
{
    if (!payload || !Object.hasOwn(ui.dragKinds, payload.kind))
    {
        return false;
    }
    return Boolean(handlers[payload.kind]?.(payload.id));
}


export function WireDesignPointerDrag(source, payload)
{
    source.addEventListener(ui.tokens.pointerdown, event =>
    {
        if (event.button !== 0 || !source.draggable)
        {
            return;
        }
        event.preventDefault();
        const doc = source.ownerDocument;
        const start = { x: event.clientX, y: event.clientY, id: event.pointerId };
        const controller = new doc.defaultView.AbortController();
        const end = next =>
        {
            if (next.pointerId !== start.id)
            {
                return;
            }
            controller.abort();
            const distance = Math.hypot(next.clientX - start.x, next.clientY - start.y);
            const target = doc.elementFromPoint(next.clientX, next.clientY);
            if (distance < ui.dragThreshold || !target?.closest?.(ui.tokens.separator + ui.preview))
            {
                return;
            }
            doc.dispatchEvent(new doc.defaultView.CustomEvent(ui.pointerDropEvent, { detail: payload() }));
        };
        source.addEventListener(ui.tokens.dragstart, () => controller.abort(), { signal: controller.signal });
        doc.addEventListener(ui.tokens.pointerup, end, { signal: controller.signal });
        doc.addEventListener(ui.tokens.pointercancel, () => controller.abort(), { signal: controller.signal });
    });
}
