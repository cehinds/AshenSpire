// The classes the gallery toolbar offers: the game's class registry, then the custom classes.
import { registries } from './studioCore.js';
import { state } from './studioState.js';

/** Every class as { id, name }, registry order first. */
export function GalleryClasses()
{
    const rows = registries.classes.all().map(row => ({
        id: row.id,
        name: row.name || row.id,
    }));
    for (const custom of state.customClasses || [])
    {
        if (!rows.some(row => row.id === custom.id))
        {
            rows.push({
                id: custom.id,
                name: custom.name || custom.id,
            });
        }
    }
    return rows;
}

/** A class id's display name; an unknown id shows as itself. */
export function GalleryClassName(classId)
{
    return GalleryClasses().find(row => row.id === classId)?.name || classId;
}
