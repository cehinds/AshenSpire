// The two calls the old Studio renderers make into the workspace gallery. It has no imports,
// so the old modules can use it without a cycle; the gallery sets what the calls run.
let redrawer = () => undefined;
let selectedHandler = () => undefined;
const selectedListeners = new Set();
const redrawListeners = new Set();

/** Sets what a redraw request runs (the gallery's coalesced redraw). */
export function SetGalleryRedrawer(draw)
{
    redrawer = draw;
}

/** Asks the workspace gallery to draw its tiles again from Studio's data. */
export function RequestGalleryRedraw()
{
    redrawer();
    redrawListeners.forEach((listener) => listener());
}

/** Calls the listener whenever a gallery redraw is requested, e.g. the Card preview. */
export function OnGalleryRedrawRequest(listener)
{
    redrawListeners.add(listener);
    return () => redrawListeners.delete(listener);
}

/** Sets what runs when Studio makes a card or item the active one. */
export function SetGallerySelectedHandler(handler)
{
    selectedHandler = handler;
}

/** Updates browsing highlights without invoking editor, code or playtest selection handlers. */
export function RefreshGalleryHighlight(kind)
{
    selectedHandler(kind);
}

/** Tells the workspace gallery that the active card or item of a kind changed. */
export function NotifyGallerySelected(kind)
{
    selectedHandler(kind);
    selectedListeners.forEach((listener) => listener(kind));
}

/** Calls the listener after the active card or item changes; returns its stopper. */
export function OnGallerySelected(listener)
{
    selectedListeners.add(listener);
    return () => selectedListeners.delete(listener);
}
