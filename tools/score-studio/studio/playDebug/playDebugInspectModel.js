// What the inspect menu offers for a game object, and which Studio records name it. Pure: the
// records and their JSON text come in as arguments, so nothing here reads Studio's state.
import config from './playDebugInspect.json' with { type: 'json' };

const { kinds, menu, separator, references } = config;
const NO_RECORD_KIND = null;
const NO_ITEMS = 0;
const skipKinds = new Set(references.skipKinds);
const NEEDS_RECORD = new Set(['openInspector', 'openCode']);

export const WhyNot = Object.freeze({
    noRecord: 'noRecord',
    notFound: 'notFound',
    noId: 'noId',
});

/** The Solution Explorer record kind a game object opens, or null when Studio has none yet. */
export function StudioKindOf(hit)
{
    return kinds[hit?.kind]?.studioKind ?? NO_RECORD_KIND;
}

/** The listed file that is this object's record, or null. */
export function FileOf(hit, files)
{
    const studioKind = StudioKindOf(hit);
    if (studioKind === NO_RECORD_KIND || !hit.id)
    {
        return null;
    }
    return files.find((file) => file.kind === studioKind && file.ref === hit.id) ?? null;
}

function recordReason(hit, files)
{
    if (StudioKindOf(hit) === NO_RECORD_KIND)
    {
        return WhyNot.noRecord;
    }
    return FileOf(hit, files)
        ? null
        : WhyNot.notFound;
}

function entryOf(id, hit, files)
{
    if (id === separator)
    {
        return { separator: true };
    }
    if (NEEDS_RECORD.has(id))
    {
        return {
            id,
            why: recordReason(hit, files),
        };
    }
    return {
        id,
        why: id === 'findReferences' && !hit.id
            ? WhyNot.noId
            : null,
    };
}

/**
 * The menu for a hit as [{ id, why }] or { separator }; why is a WhyNot name when it cannot
 * run.
 */
export function InspectMenuModel(hit, files)
{
    return menu.map((id) => entryOf(id, hit, files));
}

function namesId(text, id)
{
    return text.includes(`${references.quote}${id}${references.quote}`);
}

/**
 * The files whose JSON text names the object's id, as { rows, total }. textOf(file) is a file's
 * JSON text; the object's own record is left out.
 */
export function ReferencesTo(hit, files, textOf)
{
    const own = FileOf(hit, files);
    const found = files
        .filter((file) => file !== own && !skipKinds.has(file.kind))
        .filter((file) => namesId(textOf(file), hit.id));
    return {
        rows: found.slice(NO_ITEMS, references.maxRows),
        total: found.length,
    };
}
