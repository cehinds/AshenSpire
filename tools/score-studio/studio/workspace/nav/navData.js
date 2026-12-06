// What code navigation reads out of records and the code index. Pure: the caller passes the kind,
// the record and the index, so a test can feed fixtures.
import nav from '../config/nav.json' with { type: 'json' };

const { path: pathMarks, codeIndex: indexNames } = nav;
const NO_PLACES = [];
const NO_VALUES = [];

function isText(value)
{
    return typeof value === 'string' && value !== '';
}

function stepInto(values, segment)
{
    const takesEach = segment.endsWith(pathMarks.listMark);
    const key = takesEach
        ? segment.slice(0, -pathMarks.listMark.length)
        : segment;
    return values.flatMap((value) =>
    {
        const next = value?.[key];
        return takesEach && Array.isArray(next)
            ? next
            : [next];
    });
}

/** The text values a path holds in a record: "effects[].op" lists the op of every effect. */
export function ValuesAtPath(record, path)
{
    const found = path
        .split(pathMarks.separator)
        .reduce(stepInto, [record]);
    return found.filter(isText);
}

function linkKeys(link, record)
{
    return link.path
        ? ValuesAtPath(record, link.path)
        : [link.value];
}

/**
 * The index lookups a record asks of the code index: every link its kind file lists, plus the
 * kind itself. Each is { index, key }, once, in the order they were found.
 */
export function CodeLinks(kind, record)
{
    const asked = [
        {
            index: indexNames.kindIndex,
            key: kind.id,
        },
        ...(kind.code?.links ?? NO_VALUES).flatMap(link => linkKeys(link, record).map(key => (
            {
                index: link.index,
                key,
            }
        ))),
    ];
    const seen = new Set();
    return asked.filter((link) =>
    {
        const signature = `${link.index}\u0000${link.key}`;
        if (seen.has(signature))
        {
            return false;
        }
        seen.add(signature);
        return true;
    });
}

/** The places of each link in the code index, links with none dropped: [{ index, key, places }]. */
export function CodePlaces(links, codeIndex)
{
    return links
        .map(link => (
            {
                ...link,
                places: codeIndex.indexes[link.index]?.[link.key] ?? NO_PLACES,
            }
        ))
        .filter(group => group.places.length > NO_PLACES.length);
}

/** Every place of every link, once, in link order: [{ role, file, line, symbol? }]. */
export function AllPlaces(groups)
{
    const seen = new Set();
    return groups.flatMap(group => group.places).filter((place) =>
    {
        const signature = `${place.file}:${place.line}`;
        if (seen.has(signature))
        {
            return false;
        }
        seen.add(signature);
        return true;
    });
}

function referenceDefinitions(kind)
{
    const fieldRefs = (kind.fields ?? NO_VALUES)
        .filter(field => field.type === 'ref')
        .map(field => (
            {
                path: field.id,
                kind: field.kind,
            }
        ));
    return [...fieldRefs, ...(kind.references ?? NO_VALUES)];
}

/**
 * The records that point at one record. kinds: the kind files; recordsOf(kindId) lists a kind's
 * records. Each result is { kind, id, name, path } (path being where the pointer sits).
 */
export function ReferencesTo(targetKind, targetId, kinds, recordsOf)
{
    const found = [];
    for (const kind of kinds)
    {
        const { idField, nameField } = kind.source;
        const definitions = referenceDefinitions(kind).filter(def => def.kind === targetKind);
        for (const record of recordsOf(kind.id))
        {
            definitions
                .filter(def => ValuesAtPath(record, def.path).includes(targetId))
                .forEach(def => found.push({
                    kind: kind.id,
                    id: record[idField],
                    name: record[nameField] ?? record[idField],
                    path: def.path,
                }));
        }
    }
    return found;
}
