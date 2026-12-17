// Which parts a section shows and in what order: the model behind the pencil. Pure lists of part
// ids; the catalogue of parts per section is in config/sectionTools.json.
import tools from '../config/sectionTools.json' with { type: 'json' };

const { parts } = tools;
const NO_INDEX = -1;
const ONE = 1;
const FIRST = 0;
const NOTE_MARK = '$';

/** The ids of the sections that have parts. */
export function PartSectionIds()
{
    return Object.keys(parts).filter((id) => !id.startsWith(NOTE_MARK));
}

/** True when the section has parts the pencil can show, hide or order. */
export function HasParts(sectionId)
{
    return Boolean(parts[sectionId]);
}

/** True when the pencil can move the section's parts up and down. */
export function PartsAreOrdered(sectionId)
{
    return Boolean(parts[sectionId]?.ordered);
}

/** Every part the section can show, in the default order. */
export function AllParts(sectionId)
{
    return [...(parts[sectionId]?.all ?? [])];
}

/** The parts a section starts with. */
export function DefaultParts(sectionId)
{
    return [...(parts[sectionId]?.shown ?? [])];
}

/** The stored list without ids the section no longer has. */
export function ValidParts(sectionId, stored)
{
    const known = new Set(AllParts(sectionId));
    return stored.filter((id) => known.has(id));
}

/** One row per part for the pencil's menu: the shown ones in order, then the hidden ones. */
export function PartRows(sectionId, shown)
{
    const hidden = AllParts(sectionId).filter((id) => !shown.includes(id));
    const ordered = [...shown, ...hidden];
    return ordered.map((id) =>
    {
        const at = shown.indexOf(id);
        return {
            id,
            shown: at > NO_INDEX,
            canUp: at > FIRST,
            canDown: at > NO_INDEX && at < shown.length - ONE,
        };
    });
}

/** The list with the part shown (last, or in default order when unordered) or hidden. */
export function TogglePart(sectionId, shown, id)
{
    if (shown.includes(id))
    {
        return shown.filter((own) => own !== id);
    }
    if (PartsAreOrdered(sectionId))
    {
        return [...shown, id];
    }
    return AllParts(sectionId).filter((own) => own === id || shown.includes(own));
}

/** The list with a shown part moved one place (delta -1 up, +1 down). */
export function MovePart(shown, id, delta)
{
    const from = shown.indexOf(id);
    const to = from + delta;
    if (from === NO_INDEX || to < FIRST || to >= shown.length)
    {
        return shown;
    }
    const moved = [...shown];
    moved.splice(from, ONE);
    moved.splice(to, 0, id);
    return moved;
}

/** True when the list is the section's default one. */
export function IsDefaultParts(sectionId, shown)
{
    return shown.join() === DefaultParts(sectionId).join();
}
