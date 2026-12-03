// Moves each deck's item keys into a loadout, so a deck holds cards only.
// node tools/deploy-lists-migrate.mjs [--write]
import {
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    CloneJson,
    LoadDeployConfig,
    ReadJsonFile,
    ReadJsonFileOr,
    RepositoryRoot,
    WriteJsonFile,
} from './deploy-lists-io.mjs';
import { MigrateDeckItems } from './score-studio/deckItemMigration.js';

const WRITE_FLAG = '--write';

export function MigrateDeckItemsToLoadouts(decksBundle, loadoutsBundle, config, nowIso)
{
    const decks = CloneJson(decksBundle);
    const loadouts = CloneJson(loadoutsBundle);
    const migrated = MigrateDeckItems(decks.customDecks, loadouts.loadouts, config, nowIso);
    decks.customDecks = migrated.decks;
    loadouts.loadouts.push(...migrated.addedLoadouts);
    return { decks, loadouts };
}

function emptyLoadouts(config)
{
    return {
        schema: config.loadoutsSchema,
        name: config.loadoutsName,
        loadouts: [],
    };
}

function runCli(argv)
{
    const config = LoadDeployConfig();
    const decksPath = join(RepositoryRoot, config.promotedDecksPath);
    const loadoutsPath = join(RepositoryRoot, config.promotedLoadoutsPath);
    const decksBundle = ReadJsonFile(decksPath);
    const loadoutsBundle = ReadJsonFileOr(loadoutsPath, emptyLoadouts(config));
    const migrated = MigrateDeckItemsToLoadouts(
        decksBundle,
        loadoutsBundle,
        config,
        decksBundle.exportedAt,
    );
    if (!argv.includes(WRITE_FLAG))
    {
        console.log(`would write ${migrated.loadouts.loadouts.length} loadout(s)`);
        return;
    }
    WriteJsonFile(decksPath, migrated.decks);
    WriteJsonFile(loadoutsPath, migrated.loadouts);
    console.log(`wrote ${migrated.loadouts.loadouts.length} loadout(s)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]))
{
    runCli(process.argv.slice(2));
}
