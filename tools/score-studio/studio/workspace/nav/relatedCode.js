// The provider for Follow selection's "JSON + related code" mode: the source files the selected
// record runs through. The follow feature calls these two functions; nothing here opens a tab.
import { FindRecord } from '../kinds/kindRecords.js';
import { RecordCodePlaces } from './codeIndex.js';
import { LoadSourceText, SourceFileRecord } from './sourceFiles.js';

const NO_PLACES = [];

/** The code places of a record, once each: [{ role, file, line, symbol? }], or [] when unknown. */
export function RelatedCodeLocations(kindId, id)
{
    const record = FindRecord(kindId, id);
    return record
        ? RecordCodePlaces(kindId, record)
        : NO_PLACES;
}

/**
 * The related places that could be read, each with the explorer file record its tab needs:
 * [{ file, line, role, symbol? }]. The texts are kept, so a tab can show them at once.
 */
export async function RelatedCodeFiles(kindId, id)
{
    const places = RelatedCodeLocations(kindId, id);
    const loaded = await Promise.all(places.map(place => LoadSourceText(place.file)));
    return places
        .filter((place, at) => loaded[at])
        .map(place => (
            {
                ...place,
                file: SourceFileRecord(place.file),
            }
        ));
}
