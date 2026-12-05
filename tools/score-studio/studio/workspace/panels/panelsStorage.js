// The browser storage the dock and the saved layouts share: JSON in, JSON out, never throwing.

/** The JSON stored under the key, or null when there is none, it is broken or storage is off. */
export function ReadStored(key)
{
    try
    {
        return JSON.parse(globalThis.localStorage?.getItem(key));
    }
    catch
    {
        return null;
    }
}

/** Stores the value as JSON; when storage is unavailable or full, it lives for this page only. */
export function WriteStored(key, value)
{
    try
    {
        globalThis.localStorage?.setItem(key, JSON.stringify(value));
    }
    catch
    {
        // The layout then lives for this page only.
    }
}
