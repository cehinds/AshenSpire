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

const ITEM_KEYS_FIELD = 'itemKeys';
const WRITE_FLAG = '--write';

function loadoutIdFor(deck, config)
{
    const bareId = deck.id.startsWith(config.deckIdPrefix)
        ? deck.id.slice(config.deckIdPrefix.length)
        : deck.id;
    return config.loadoutIdPrefix + bareId;
}

function buildLoadout(deck, config, nowIso)
{
    return {
        id: loadoutIdFor(deck, config),
        kind: config.loadoutKind,
        name: deck.name,
        assignedClassId: deck.assignedClassId ?? null,
        itemKeys: [...deck.itemKeys],
        deployMode: config.loadoutDeployMode,
        notes: deck.notes ?? '',
        createdAt: nowIso,
        updatedAt: nowIso,
    };
}

function hasItemKeys(deck)
{
    return Array.isArray(deck[ITEM_KEYS_FIELD]) && deck[ITEM_KEYS_FIELD].length > 0;
}

export function MigrateDeckItemsToLoadouts(decksBundle, loadoutsBundle, config, nowIso)
{
    const decks = CloneJson(decksBundle);
    const loadouts = CloneJson(loadoutsBundle);
    const knownIds = new Set(loadouts.loadouts.map((loadout) => loadout.id));
    for (const deck of decks.customDecks)
    {
        const loadoutId = loadoutIdFor(deck, config);
        if (hasItemKeys(deck) && !knownIds.has(loadoutId))
        {
            loadouts.loadouts.push(buildLoadout(deck, config, nowIso));
            knownIds.add(loadoutId);
        }
        delete deck[ITEM_KEYS_FIELD];
    }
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
