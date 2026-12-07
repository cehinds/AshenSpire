// What Studio registers for the kinds' sources: the loadout store, the game's own classes as
// read-only records, the rows of data files the kind files name, and the factory that makes a
// new custom class.
import { StudioText } from '../../../studioText.js';
import { createCustomClass } from '../../../customDecks.js';
import {
    ListLoadouts,
    RemoveLoadout,
    RunWithoutUndoPoint,
    UpsertLoadout,
} from '../../../loadoutStore.js';
import { registries } from '../../studioCore.js';
import { BoxArtFromCard } from '../../boxArt/boxArtModel.js';
import { ImportJsonFromKindsFolder, KindOf, Kinds, KindsFolderUrl } from './kindRegistry.js';
import { CreateCustomCharacterRecord } from '../character/characterFactory.js';
import config from './kinds.json' with { type: 'json' };
import { MapRows } from './kindRowMap.js';
import {
    RegisterBuiltinRecords,
    RegisterRecordFactory,
    RegisterRecordStore,
} from './kindRecords.js';

const LOADOUTS_STORE = 'loadouts';
const GAME_CLASSES = 'classes';
const CUSTOM_CLASS_FACTORY = 'customClass';
const CLASS_KIND = 'class';
const starterSource = KindOf(CLASS_KIND).source.starter;
const specialFile = await ImportJsonFromKindsFolder(starterSource.specialCards.file);
const specialCards = specialFile[starterSource.specialCards.key];
const kitsModule = await import(KindsFolderUrl(starterSource.kits.module));
const startingKits = kitsModule[starterSource.kits.export];

// The kinds whose records are rows of a data file of the game, read once: their file and map are
// in the kind file's source.
async function loadRowRecords()
{
    const sourced = Kinds().filter(kind => kind.source.rowsFile);
    const loaded = await Promise.all(sourced.map(async kind =>
    {
        const module = await import(KindsFolderUrl(kind.source.rowsFile), config.jsonImportOptions);
        return [kind.source.builtin, MapRows(module.default, kind.source.map)];
    }));
    return new Map(loaded);
}

const rowRecords = await loadRowRecords();

// A game class always opens with one starter deck and the starting kits that name it.
function starterLoadouts(classId)
{
    return startingKits.filter(kit => kit[starterSource.kits.classField] === classId);
}

// Until art is chosen, a class shows its special card, which the starter deck holds.
function defaultArt(classId)
{
    const special = specialCards[classId];
    return special
        ? BoxArtFromCard(special)
        : null;
}

function builtinClass(row)
{
    return {
        id: row.id,
        name: row.name || row.id,
        tint: row.cardTint,
        maxHp: row.maxHp,
        description: row.description || StudioText('workspaceGallery.meta.noDescription'),
        starterDecks: 1,
        starterLoadouts: starterLoadouts(row.id).length,
        starterNames: [
            StudioText('workspaceGallery.meta.starterDeck'),
            ...starterLoadouts(row.id).map(kit => kit[starterSource.kits.labelField]),
        ],
        boxArt: defaultArt(row.id),
    };
}

/** Registers the stores, built-in records and factories the kind files name; safe to repeat. */
export function RegisterKindStores()
{
    // The page records one undo point before an edit, so the store makes none of its own.
    RegisterRecordStore(
        LOADOUTS_STORE,
        {
            list: ListLoadouts,
            upsert: record => RunWithoutUndoPoint(() => UpsertLoadout(record)),
            remove: id => RunWithoutUndoPoint(() => RemoveLoadout(id)),
        },
    );
    RegisterBuiltinRecords(GAME_CLASSES, () => registries.classes.all().map(builtinClass));
    RegisterRecordFactory(CUSTOM_CLASS_FACTORY, createCustomClass);
    RegisterRecordFactory(config.characterFactory, CreateCustomCharacterRecord);
    rowRecords.forEach((records, name) => RegisterBuiltinRecords(name, () => records));
}
