// The dock's layouts by name: the built-ins from dockLayouts.json and the layouts a person saved,
// kept in storage under their own key with a version stamp. Pure, no DOM; storage is injected.
import workspace from './dockWorkspace.json' with { type: 'json' };
import { DockLayout } from './dockLayout.js';

const BOOK = workspace.layoutBook;
const FIRST = 0;

/** What Save returns: saved, builtin (a built-in's name), full (the limit), failed (storage). */
export const SaveStatus = Object.freeze({ ...BOOK.statuses });

function layoutEntry(name, isSaved)
{
    return {
        name,
        isSaved,
    };
}

function isSavedEntry(entry)
{
    return typeof entry?.name === 'string'
        && entry.name.length > FIRST
        && entry.layout !== null
        && typeof entry.layout === 'object';
}

/** The arrangement of a layout JSON: not which tab is in front, nor places kept for returns. */
export function ArrangementKey(layoutJson)
{
    const nodes = {};
    for (const [id, node] of Object.entries(layoutJson.nodes))
    {
        const { active, ...arrangement } = node;
        nodes[id] = arrangement;
    }
    const { remembered, ...arrangement } = layoutJson;
    return JSON.stringify({
        ...arrangement,
        nodes,
    });
}

export class DockLayoutBook
{
    constructor({ storage, registry, layoutsConfig })
    {
        this.storage = storage;
        this.registry = registry;
        this.layoutsConfig = layoutsConfig;
    }

    get MaxSaved()
    {
        return BOOK.maxSavedLayouts;
    }

    get MaxNameLength()
    {
        return BOOK.maxNameLength;
    }

    get CurrentName()
    {
        const stored = this.#read(BOOK.currentNameKey);
        return this.Has(stored)
            ? stored
            : workspace.defaultLayout;
    }

    SetCurrentName(name)
    {
        this.#write(BOOK.currentNameKey, name);
    }

    BuiltInNames()
    {
        return Object.keys(this.layoutsConfig.layouts);
    }

    SavedNames()
    {
        return this.#readSaved().map((entry) => entry.name);
    }

    /** Built-ins first, then the saved layouts: the order of the menu and of Ctrl+Alt+digit. */
    Names()
    {
        return [
            ...this.BuiltInNames().map((name) => layoutEntry(name, false)),
            ...this.SavedNames().map((name) => layoutEntry(name, true)),
        ];
    }

    IsBuiltIn(name)
    {
        return this.BuiltInNames().includes(name);
    }

    IsSaved(name)
    {
        return this.SavedNames().includes(name);
    }

    Has(name)
    {
        return this.IsBuiltIn(name) || this.IsSaved(name);
    }

    get IsFull()
    {
        return this.SavedNames().length >= BOOK.maxSavedLayouts;
    }

    /** A fresh layout for a name: a built-in from its definition, a saved one repaired on load. */
    Load(name)
    {
        if (this.IsBuiltIn(name))
        {
            return DockLayout.FromConfig(this.layoutsConfig, name, this.registry);
        }
        const saved = this.#readSaved().find((entry) => entry.name === name);
        return saved
            ? DockLayout.FromJSON(saved.layout, this.registry)
            : null;
    }

    /** The arrangement key of the named layout as defined; null when there is none. */
    BaselineKey(name)
    {
        const layout = this.Load(name);
        return layout
            ? ArrangementKey(layout.ToJSON())
            : null;
    }

    /** Saves under `name`, in place when it exists; returns a SaveStatus. */
    Save(name, layoutJson)
    {
        if (this.IsBuiltIn(name))
        {
            return SaveStatus.builtin;
        }
        const saved = this.#readSaved();
        const index = saved.findIndex((entry) => entry.name === name);
        if (index < FIRST && this.IsFull)
        {
            return SaveStatus.full;
        }
        const entry = {
            name,
            layout: structuredClone(layoutJson),
        };
        const entries = index < FIRST
            ? [...saved, entry]
            : saved.map((existing, at) =>
            {
                return at === index
                    ? entry
                    : existing;
            });
        return this.#writeSaved(entries)
            ? SaveStatus.saved
            : SaveStatus.failed;
    }

    Delete(name)
    {
        const kept = this.#readSaved().filter((entry) => entry.name !== name);
        if (kept.length === this.SavedNames().length)
        {
            return false;
        }
        return this.#writeSaved(kept);
    }

    /** Renames a saved layout in place; a saved layout already named `to` is replaced. */
    Rename(from, to)
    {
        const saved = this.#readSaved();
        const isKnown = saved.some((entry) => entry.name === from);
        if (!isKnown || this.IsBuiltIn(to))
        {
            return false;
        }
        const renamed = saved
            .filter((entry) => entry.name === from || entry.name !== to)
            .map((entry) => entry.name === from
                ? { ...entry, name: to }
                : entry);
        return this.#writeSaved(renamed);
    }

    #readSaved()
    {
        const stored = this.#read(BOOK.savedKey);
        const isCurrent = stored?.version === BOOK.version && Array.isArray(stored.layouts);
        if (!isCurrent)
        {
            return [];
        }
        const seen = new Set();
        const valid = stored.layouts.filter((entry) =>
        {
            const isNew = isSavedEntry(entry) && !seen.has(entry.name);
            seen.add(entry?.name);
            return isNew;
        });
        return valid.slice(FIRST, BOOK.maxSavedLayouts);
    }

    #writeSaved(entries)
    {
        return this.#write(BOOK.savedKey, {
            version: BOOK.version,
            layouts: entries,
        });
    }

    #read(key)
    {
        try
        {
            return JSON.parse(this.storage?.getItem(key));
        }
        catch
        {
            return null;
        }
    }

    #write(key, value)
    {
        try
        {
            this.storage?.setItem(key, JSON.stringify(value));
            return true;
        }
        catch
        {
            return false;
        }
    }
}
