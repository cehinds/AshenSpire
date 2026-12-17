// The classes the open project offers, read as class records by name: the built-in ones the
// project kept and the project's own, so a dropped class is not listed and a made one shows by name.
import config from './galleryClasses.json' with { type: 'json' };
import { registries } from './studioCore.js';
import { KindOf } from './workspace/kinds/kindRegistry.js';
import { GameBuiltinRecordsOf, RecordsOf } from './workspace/kinds/kindRecords.js';

const CLASS_SOURCE = KindOf(config.kindId).source;

function glyphOf(id)
{
    return registries.classes?.has?.(id)
        ? registries.classes.get(id).glyph
        : undefined;
}

/** Every class of the open project as { id, name, glyph }, built-in ones first. */
export function GalleryClasses()
{
    return RecordsOf(config.kindId).map(record => (
        {
            id: record[CLASS_SOURCE.idField],
            name: record[CLASS_SOURCE.nameField] || record[CLASS_SOURCE.idField],
            glyph: glyphOf(record[CLASS_SOURCE.idField]),
        }
    ));
}

/** True for the id of a class the game ships, even one this project dropped. */
export function IsGameClassId(classId)
{
    return GameBuiltinRecordsOf(config.kindId)
        .some(record => record[CLASS_SOURCE.idField] === classId);
}

/** A class id's display name; an unknown id shows as itself. */
export function GalleryClassName(classId)
{
    return GalleryClasses().find(row => row.id === classId)?.name || classId;
}
