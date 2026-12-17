// The palette a damage event's hit reaction rules match on: the receipt's own, else the one the
// recipient effect decoration carries (src/ui/recipientEffectEvents.js).

/** The palette name of one damage event, or undefined when it names none. */
export function HitEventPalette(event)
{
    const layers = event?.recipientEffects;
    const firstLayer = Array.isArray(layers)
        ? layers[0]
        : undefined;
    return event?.palette
        ?? event?.recipientEffect?.palette
        ?? firstLayer?.palette
        ?? undefined;
}
