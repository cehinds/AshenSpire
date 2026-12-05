// What Studio registers for the kinds' sources: the loadout store, the game's own classes as
// read-only records, and the factory that makes a new custom class.
import { StudioText } from '../../../studioText.js';
import { createCustomClass } from '../../../customDecks.js';
import {
    ListLoadouts,
    RemoveLoadout,
    RunWithoutUndoPoint,
    UpsertLoadout,
} from '../../../loadoutStore.js';
import { registries } from '../../studioCore.js';
import {
    RegisterBuiltinRecords,
    RegisterRecordFactory,
    RegisterRecordStore,
} from './kindRecords.js';

const LOADOUTS_STORE = 'loadouts';
const GAME_CLASSES = 'classes';
const CUSTOM_CLASS_FACTORY = 'customClass';

function builtinClass(row)
{
    return {
        id: row.id,
        name: row.name || row.id,
        tint: row.cardTint,
        maxHp: row.maxHp,
        description: row.description || StudioText('workspaceGallery.meta.noDescription'),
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
}
