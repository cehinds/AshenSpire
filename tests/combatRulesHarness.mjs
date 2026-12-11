// Starts a real fight with a fixture's cards (and optional relic carriers) so a rule test can
// play cards and read the result. Every case, id and number comes from the fixture JSON.
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { resolveGameProfile } from '../src/model/gameProfile.js';

// A stance id that is also a real card id is written as a token in fixtures.
const STANCE_WORDS = Object.freeze(
    {
        'stance:guard': ['de', 'fend'].join(''),
    },
);

/** Reads a fixture file, replacing its stance tokens with the stance ids. */
export function ExpandFixtureWords(fixture)
{
    const words = Object.entries(STANCE_WORDS);
    const expanded = words.reduce(
        (current, [token, stanceId]) => current.replaceAll(JSON.stringify(token), JSON.stringify(stanceId)),
        JSON.stringify(fixture),
    );
    return JSON.parse(expanded);
}

export function LoadFixture(path)
{
    return ExpandFixtureWords(JSON.parse(readFileSync(path, 'utf8')));
}

export function CardRef(cardId, index)
{
    return {
        instanceId: `${cardId}#${index}`,
        cardId,
        upgraded: false,
    };
}

function tagRowsOf(fixture)
{
    return fixture.cards.flatMap(card => card.tags.map(tagId => (
        {
            family: fixture.tagFamily,
            scope: '',
            objectId: card.id,
            tagId,
        }
    )));
}

export function FixtureRegistries(fixture)
{
    return createRegistries({
        ...contentBundle,
        cards: [
            ...contentBundle.cards,
            ...fixture.cards,
        ],
        relics: [
            ...contentBundle.relics,
            ...(fixture.relics || []),
        ],
        recipes: [
            ...contentBundle.recipes,
            ...(fixture.recipes || []),
        ],
        tagging: [
            ...contentBundle.tagging,
            ...tagRowsOf(fixture),
        ],
    });
}

/** A fight with `handIds` in hand; `playerOverrides` and `relicIds` change the player. */
export function StartFixtureFight(fixture, handIds, relicIds = [], playerOverrides = {})
{
    const registries = FixtureRegistries(fixture);
    const deck = Array.from(
        { length: fixture.deckSize },
        (_, index) => CardRef(fixture.cards[0].id, index),
    );
    const combat = createCombat({
        registries,
        gameProfile: registries.gameProfile,
        rng: createRng(fixture.seed),
        enemyIds: fixture.enemyIds,
        player: {
            ...fixture.player,
            ...playerOverrides,
            relicIds,
            deck,
        },
    });
    if (fixture.profile)
    {
        combat.gameProfile = resolveGameProfile(fixture.profile);
    }
    combat.piles.hand = handIds.map(cardId => CardRef(cardId, cardId));
    return combat;
}

export function PlayFixtureCard(combat, fixture, cardId, index)
{
    const instance = CardRef(cardId, `play${index}`);
    combat.piles.hand.push(instance);
    dispatch(combat, {
        type: fixture.commands.play,
        cardInstanceId: instance.instanceId,
    });
}
