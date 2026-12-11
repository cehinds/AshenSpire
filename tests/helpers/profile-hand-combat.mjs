// Builds a configured (Core 2) fight whose deck and hand rules a test chooses.
import { resolveGameProfile, applyGameProfileToContent, bindGameProfileRegistries } from '../../src/model/gameProfile.js';
import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import { createRng } from '../../src/engine/rng.js';
import { createCombat } from '../../src/engine/combat.js';

const STOCK_PROFILE = 'core';
const CORE_PIN = 'ashen.core@2.0.0';
const STRIKE = 'core.strike';
const DEFEND = 'core.defend';
const STRIKE_COPIES = 6;
const ENEMY_ID = 'wanderingSoldier';
const FIGHT_SEED = 311;
const DEFAULT_ATTRIBUTES = Object.freeze({
    intelligence: 1,
    strength: 2,
    dexterity: 1,
});

export function DeckOf(size, cardAt = null)
{
    return Array.from({ length: size }, (unused, index) => ({
        instanceId: `deck-${index}`,
        cardId: cardAt
            ? cardAt(index)
            : (index < STRIKE_COPIES ? STRIKE : DEFEND),
        upgraded: false,
    }));
}

export function HandRuleProfile(rows = null)
{
    if (!rows)
    {
        return resolveGameProfile(STOCK_PROFILE);
    }
    return resolveGameProfile({
        formatVersion: 1,
        core: CORE_PIN,
        modules: { cards: { handRules: { rows } } },
    });
}

export function ProfileFight({
    rows = null,
    deck = DeckOf(14),
    drawPerTurn = 2,
    seed = FIGHT_SEED,
    attributes = DEFAULT_ATTRIBUTES,
} = {})
{
    const gameProfile = HandRuleProfile(rows);
    const content = applyGameProfileToContent(contentBundle, gameProfile);
    const registries = bindGameProfileRegistries(createRegistries(content), gameProfile);
    return createCombat({
        registries,
        rng: createRng(seed),
        gameProfile,
        enemyIds: [ENEMY_ID],
        player: {
            classId: 'reaver',
            maxHp: 1000,
            hp: 1000,
            maxStamina: 10,
            stamina: 10,
            maxMana: 5,
            mana: 5,
            energyMax: 10,
            drawPerTurn,
            poiseMax: 4,
            attributes,
            deck,
        },
    });
}
