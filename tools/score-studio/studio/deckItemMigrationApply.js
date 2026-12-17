// Runs the one deck item migration against the Studio's loadout store, for every way old decks
// come in: a restored draft, a saved decks file, an imported bundle or a deck file.
import deployConfig from '../../deploy-lists.json' with { type: 'json' };
import { MigrateDeckItems } from '../deckItemMigration.js';
import {
    ListLoadouts,
    ReplaceLoadouts,
} from '../loadoutStore.js';

/** The loadouts the decks' itemKeys need (not yet in the store), and the decks without them. */
export function MigrateDecks(decks)
{
    return MigrateDeckItems(
        decks,
        ListLoadouts(),
        deployConfig,
        new Date().toISOString(),
    );
}

/** Adds the missing loadouts to the store and returns the decks without itemKeys. */
export function MigrateDecksIntoStore(decks)
{
    const migrated = MigrateDecks(decks);
    if (migrated.addedLoadouts.length)
    {
        ReplaceLoadouts([
            ...ListLoadouts(),
            ...migrated.addedLoadouts,
        ]);
    }
    return migrated.decks;
}
