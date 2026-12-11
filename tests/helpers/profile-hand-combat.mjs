// Builds a configured (Core 2) fight whose deck and hand rules a test chooses.
import fight from '../fixtures/profile-hand-rules/fight.json' with { type: 'json' };
import { resolveGameProfile, applyGameProfileToContent, bindGameProfileRegistries } from '../../src/model/gameProfile.js';
import { SetDebugRecord } from '../../src/model/debugOverlay.js';
import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import { createRng } from '../../src/engine/rng.js';
import { createCombat } from '../../src/engine/combat.js';

export const FIGHT = fight;

const FIRST_PLAIN = 0;
const SECOND_PLAIN = 1;

// Two cards with no keywords, read from the stock content so no test names a real card.
const plainCards = resolveGameProfile(fight.stockProfile).content.cards.filter(card =>
    fight.plainTypes.includes(card.type) && !(card.keywords || []).length
);
const STRIKE = plainCards[FIRST_PLAIN].id;
const DEFEND = plainCards[SECOND_PLAIN].id;

/**
 * Lays a fixture card over the fight's cards: the first plain card, with these keywords.
 * @returns {string} The fixture card id.
 */
export function KeywordCardId(combat, name, keywords)
{
    const record = {
        ...plainCards[FIRST_PLAIN],
        id: fight.fixtureIdPrefix + name,
        keywords,
    };
    SetDebugRecord(combat.registries, fight.cardSection, record);
    return record.id;
}

export function DeckOf(size, cardAt = null)
{
    return Array.from({ length: size }, (unused, index) => ({
        instanceId: fight.deckInstancePrefix + index,
        cardId: cardAt
            ? cardAt(index)
            : (index < fight.strikeCopies ? STRIKE : DEFEND),
        upgraded: false,
    }));
}

export function HandRuleProfile(rows = null)
{
    if (!rows)
    {
        return resolveGameProfile(fight.stockProfile);
    }
    return resolveGameProfile({
        formatVersion: fight.formatVersion,
        core: fight.corePin,
        modules: { [fight.moduleId]: { handRules: { rows } } },
    });
}

export function ProfileFight({
    rows = null,
    deck = DeckOf(fight.defaultDeckSize),
    drawPerTurn = fight.drawPerTurn,
    seed = fight.seed,
    attributes = fight.attributes,
} = {})
{
    const gameProfile = HandRuleProfile(rows);
    const content = applyGameProfileToContent(contentBundle, gameProfile);
    const registries = bindGameProfileRegistries(createRegistries(content), gameProfile);
    return createCombat({
        registries,
        rng: createRng(seed),
        gameProfile,
        enemyIds: [fight.enemyId],
        player: {
            ...fight.player,
            hp: fight.player.maxHp,
            stamina: fight.player.maxStamina,
            mana: fight.player.maxMana,
            drawPerTurn,
            attributes,
            deck,
        },
    });
}
