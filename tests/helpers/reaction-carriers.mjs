// Core cards a reaction test plays as Reaction cards, tagged from tests/fixtures/reaction-carriers.json.
import { gameProfileCatalog } from '../../src/content/generated/gameProfiles.js';
import { resolveGameAuthor } from '../../engine/kernel/gameConfig.js';
import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../../src/model/gameProfile.js';
import { ReadTestFixture } from './test-fixture.mjs';

const FIXTURE_NAME = 'reaction-carriers.json';

const ReactionCarriers = ReadTestFixture(FIXTURE_NAME);
const CORE_AUTHOR = Object.freeze({
    formatVersion: ReactionCarriers.profileFormatVersion,
    core: ReactionCarriers.core,
    modules: {},
});

let cachedRegistries = null;

export const REACTION_TAG = ReactionCarriers.tag;
export const REACTION_CARRIER_IDS = Object.freeze([...ReactionCarriers.cards]);

// Tags the named Core cards of a catalog copy in place, so a copy made in another realm
// (the production bundle) keeps its own objects.
export function TagReactionCarriers(catalog, cardIds = REACTION_CARRIER_IDS)
{
    for (const card of catalog.packs[ReactionCarriers.pack].content.cards)
    {
        if (!cardIds.includes(card.id) || card.tags.includes(REACTION_TAG))
        {
            continue;
        }
        card.tags.push(REACTION_TAG);
    }
    return catalog;
}

// A copy of the profile catalog whose named Core cards carry the Reaction tag.
export function ReactionCarrierCatalog(cardIds = REACTION_CARRIER_IDS)
{
    return TagReactionCarriers(structuredClone(gameProfileCatalog), cardIds);
}

// Resolves a profile author (the Core bundle by default) on the carrier catalog.
export function ReactionCarrierProfile(author = CORE_AUTHOR, cardIds = REACTION_CARRIER_IDS)
{
    return resolveGameAuthor(author, ReactionCarrierCatalog(cardIds));
}

// Registries bound to the default carrier profile, built once per process (do not mutate them).
export function ReactionCarrierRegistries()
{
    if (cachedRegistries)
    {
        return cachedRegistries;
    }
    const profile = ReactionCarrierProfile();
    const content = applyGameProfileToContent(contentBundle, profile);
    cachedRegistries = bindGameProfileRegistries(createRegistries(content), profile);
    return cachedRegistries;
}

const CARRIER_INSTANCE_PREFIX = 'fixture-carrier:';

// A fresh carrier card in the hand, for a fight whose starter hand holds no Reaction card.
export function HandReactionCarrier(combat, cardId = REACTION_CARRIER_IDS[0])
{
    const instance = {
        cardId,
        instanceId: `${CARRIER_INSTANCE_PREFIX}${cardId}`,
        upgraded: false,
    };
    combat.piles.hand.push(instance);
    return instance;
}
