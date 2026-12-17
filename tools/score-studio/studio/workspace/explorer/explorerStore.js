// Remembers the Solution Explorer's filters in the browser, so a reload keeps them. Each viewer
// keeps their own; a blocked or empty store just gives the defaults.
import actions from '../config/explorerActions.json' with { type: 'json' };
import { ReadFilters, WriteFilters } from './explorerFilters.js';

const { storageKey } = actions.filters;

/** The remembered filters, or the defaults. */
export function LoadFilters()
{
    try
    {
        return ReadFilters(globalThis.localStorage?.getItem(storageKey));
    }
    catch
    {
        return ReadFilters(null);
    }
}

/** Remembers the filters; a store that refuses is ignored. */
export function SaveFilters(state)
{
    try
    {
        globalThis.localStorage?.setItem(storageKey, WriteFilters(state));
    }
    catch
    {
        // The explorer works without memory.
    }
}
