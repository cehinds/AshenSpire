// Where the studio runs and what the browser keeps: the local server or the web, the narrow
// layout, and JSON values in localStorage.
const LOCAL_HOST_PATTERN = /^(localhost|127\.0\.0\.1)$/;

/** The media query under which the studio lays out for narrow screens. */
export const NARROW_LAYOUT_QUERY = '(max-width: 900px)';

// GitHub Pages has no local server: the studio runs on shipped scoring, exported by Download JSON.
export const isLocalServer = LOCAL_HOST_PATTERN.test(location.hostname);

/** Whether the narrow-screen layout applies now. */
export function IsNarrowLayout()
{
    return window.matchMedia(NARROW_LAYOUT_QUERY).matches;
}

/** The JSON stored under `key`, or `fallback` when there is none or it cannot be read. */
export function ReadStoredJson(key, fallback)
{
    try
    {
        return JSON.parse(localStorage.getItem(key)) ?? fallback;
    }
    catch
    {
        return fallback;
    }
}

/** Stores `value` as JSON under `key`; does nothing when storage is unavailable. */
export function WriteStoredJson(key, value)
{
    try
    {
        localStorage.setItem(key, JSON.stringify(value));
    }
    catch
    {
        // Storage unavailable: the value lives only for this page.
    }
}
