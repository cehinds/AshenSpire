// tests/checkers/startingDecksMatchJson.mjs — each class starts a run with its JSON deck.
// The run is made by the engine's createRunState; the recipe comes from starterDeck.json and gear.

import { isDeepStrictEqual } from 'node:util';
import { createRunState } from '../../src/model/state.js';
import { GameProfile, GameRegistries, UnlockClassIds } from './gameRegistries.mjs';
import { SingleData } from './load.mjs';

const STARTER_DECK_CONFIG = 'starterDeck';
const CHARACTERS_CONFIG = 'characters';
const WEAPON_PACKAGES_CONFIG = 'weaponPackages';
const CLASS_UNLOCKS_CONFIG = 'classUnlocks';
const GAME_CONFIG = 'game';
const NAME_SEPARATOR = ' › ';
const UNLOCK_RUN_PREFIX = 'checker-run-';
const MISSING_DETAIL = 'the JSON starter list is missing ';

const Parts = Object.freeze({
    deck: 'deck',
    sideboard: 'sideboard',
    collection: 'collection',
});

function repeated(rows)
{
    return rows.flatMap(row => Array(row.copies).fill(row.card));
}

// The ids starterDeck.json lists: a class's own list, or the shared list and its class special.
function authoredIds(starterDeck, classId)
{
    const own = starterDeck.classDecks?.[classId];
    if (own)
    {
        return repeated(own);
    }
    const special = starterDeck.classSpecials?.[classId];
    return [
        ...repeated(starterDeck.shared ?? []),
        ...Array(starterDeck.classSpecificCopies).fill(special),
    ];
}

// The weapon arts the class's default gear lends: one per distinct art its weapons name.
function weaponArtIds(sources, classId)
{
    const character = sources.characters.find(row => row.id === classId);
    const packages = (character?.defaultGear ?? []).map(item =>
        sources.weaponPackages
            .find(row => row.weaponId === item.id)?.package
    );
    return [...new Set(packages.flatMap(row => row?.weaponArtDefaults ?? []))];
}

function counts(ids)
{
    const tally = {};
    for (const id of ids)
    {
        tally[id] = (tally[id] ?? 0) + 1;
    }
    return tally;
}

function comparison(
    name,
    actual,
    expected,
)
{
    return {
        name,
        ok: isDeepStrictEqual(actual, expected),
        detail: `game ${JSON.stringify(actual)}, JSON ${JSON.stringify(expected)}`,
    };
}

function collectionResult(
    name,
    run,
    authored,
)
{
    const missing = [...new Set(authored)].filter(id => !run.collectedCardIds?.includes(id));
    return {
        name,
        ok: missing.length === 0,
        detail: missing.length
            ? `the collection ledger is missing ${missing.join(', ')}`
            : '',
    };
}

function startedRun(
    game,
    classId,
    criteria,
)
{
    const unlockRuns = game.classUnlocks.sequence.map((unused, index) => `${UNLOCK_RUN_PREFIX}${index}`);
    return createRunState({
        registries: game.registries,
        classId,
        seed: criteria.seed,
        profileMeta: {
            gameProfileUnlocks: {
                [game.profile.id]: {
                    completedRunIds: unlockRuns,
                },
            },
        },
    });
}

function classResults(
    game,
    classId,
    criteria,
)
{
    const prefix = `${classId}${NAME_SEPARATOR}`;
    const authored = authoredIds(game.starterDeck, classId);
    if (authored.includes(undefined))
    {
        return Object.values(Parts).map(part => ({
            name: `${prefix}${part}`,
            ok: false,
            detail: `${MISSING_DETAIL}${classId}`,
        }));
    }
    const run = startedRun(
        game,
        classId,
        criteria,
    );
    const expected = counts([...authored, ...weaponArtIds(game, classId)]);
    return [
        comparison(
            `${prefix}${Parts.deck}`,
            counts(run.deck.map(card => card.cardId)),
            expected,
        ),
        comparison(
            `${prefix}${Parts.sideboard}`,
            run.sideboard,
            [],
        ),
        collectionResult(
            `${prefix}${Parts.collection}`,
            run,
            authored,
        ),
    ];
}

function gameSources(configs)
{
    return {
        starterDeck: SingleData(configs, STARTER_DECK_CONFIG),
        characters: SingleData(configs, CHARACTERS_CONFIG),
        weaponPackages: SingleData(configs, WEAPON_PACKAGES_CONFIG),
        classUnlocks: SingleData(configs, CLASS_UNLOCKS_CONFIG),
        profile: GameProfile(configs, GAME_CONFIG),
        registries: GameRegistries(configs, GAME_CONFIG),
    };
}

export function Check({ configs, criteria })
{
    if (!Number.isSafeInteger(criteria.seed))
    {
        throw new Error('criteria.seed must be a whole number');
    }
    const game = gameSources(configs);
    const classes = UnlockClassIds(game.classUnlocks);
    return classes.flatMap(classId =>
        classResults(
            game,
            classId,
            criteria,
        )
    );
}
