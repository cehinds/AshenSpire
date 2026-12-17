// The provider for Follow selection's "JSON and related code" mode: the source files the selected
// record runs through, from the code index. Files not read yet open once their text arrives.
import { FollowMode, FollowModes } from '../code/codeFollowMode.js';
import { RegisterRelatedCodeProvider } from '../code/codeRelated.js';
import { OpenTab } from '../code/codeState.js';
import { FindRecord } from '../kinds/kindRecords.js';
import { RecordCodePlaces } from './codeIndex.js';
import {
    LoadSourceText,
    SourceFileRecord,
    SourceTextOf,
} from './sourceFiles.js';

const NO_PLACES = [];
const NO_FILES = [];

/** The code places of a record, once each: [{ role, file, line, symbol? }], or [] when unknown. */
export function RelatedCodeLocations(kindId, id)
{
    const record = FindRecord(kindId, id);
    return record
        ? RecordCodePlaces(kindId, record)
        : NO_PLACES;
}

const BACKGROUND = { background: true };
const selection = { key: null };

function selectionKey(record)
{
    return `${record.kind}\u0000${record.ref}`;
}

// A late load opens its tab in the background, and only for the selection it was asked for.
function openWhenLoaded(place, key)
{
    LoadSourceText(place.file).then((loaded) =>
    {
        if (loaded && selection.key === key && FollowMode() === FollowModes.related)
        {
            OpenTab(SourceFileRecord(place.file), BACKGROUND);
        }
    });
}

function oncePerFile(places)
{
    const first = (place, at) => places.findIndex(other => other.file === place.file) === at;
    return places.filter(first);
}

/** The follow hook's provider: the explorer files already read; the others open when read. */
export function RelatedCodeProvider(record)
{
    const key = selectionKey(record);
    selection.key = key;
    const places = oncePerFile(RelatedCodeLocations(record.kind, record.ref));
    places
        .filter(place => SourceTextOf(place.file) === undefined)
        .forEach(place => openWhenLoaded(place, key));
    const ready = places.filter(place => SourceTextOf(place.file) !== undefined);
    return ready.length
        ? ready.map(place => SourceFileRecord(place.file))
        : NO_FILES;
}

/** Registers the provider with the follow hook; returns the function that removes it. */
export function InstallRelatedCode()
{
    return RegisterRelatedCodeProvider(RelatedCodeProvider);
}
