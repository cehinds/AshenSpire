// Which gallery row B follows. The active Studio tab decides when it is a gallery; otherwise the
// gallery the user touched last; otherwise the first one shown. Pure: no page access.

/** The gallery key row B shows, or null when no gallery is shown. */
export function ChooseFrontGallery({
    keys,
    shownKeys,
    activeTabKey,
    lastFocusedKey,
})
{
    const shown = new Set(shownKeys);
    const preferred = [
        activeTabKey,
        lastFocusedKey,
    ].find(key => keys.includes(key) && shown.has(key));
    return preferred ?? keys.find(key => shown.has(key)) ?? null;
}
