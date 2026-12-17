// The paused-reaction fight the combat-reaction tests play. Every number and id lives in
// tests/fixtures/combat-reactions.json.
import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import { createCombat, dispatch } from '../../src/engine/combat.js';
import { createRng } from '../../src/engine/rng.js';
import {
    combatExpansionMartialOverlay,
} from '../../src/content/generated/combatExpansionMartialOverlay.js';
import fixture from '../fixtures/combat-reactions.json' with { type: 'json' };
import { Command, WithCardCopies } from './combat-test-kit.mjs';

export const FIXTURE = fixture;

/**
 * A card id from a fixture entry: the id itself, or the first card whose martial overlay row
 * has the fields the entry names.
 * @param {(string|object)} entry An id or { overlayMatch }.
 * @returns {string} The card id.
 */
export function ResolveCardId(entry)
{
    if (typeof entry === typeof fixture.cardCopies[0].id)
    {
        return entry;
    }
    const matches = row =>
        Object.entries(entry.overlayMatch)
            .every(([field, value]) => row[field] === value);
    return Object.entries(combatExpansionMartialOverlay)
        .find(([, row]) => matches(row))[0];
}

const {
    commands,
    fight,
} = fixture;

/**
 * The content bundle plus the fixture's own cards.
 * @returns {object} The content.
 */
export function FixtureContent()
{
    return WithCardCopies(contentBundle, fixture.cardCopies);
}

/**
 * Registries whose Wandering Soldier row is patched.
 * @param {object} rowPatch Fields to set on the row.
 * @param {object} content The content to build from, with the fixture cards by default.
 * @returns {object} The registries.
 */
export function SoldierRegistries(rowPatch, content = FixtureContent())
{
    return createRegistries({
        ...content,
        enemies: contentBundle.enemies.map(enemy =>
            enemy.id === fight.enemyId
                ? {
                    ...enemy,
                    ...structuredClone(rowPatch),
                }
                : enemy
        ),
    });
}

/**
 * A paused-reaction fight.
 * @param {object} options The reaction version, the hand and the enemy count.
 * @returns {object} The combat and its registries.
 */
export function ReactionFight({
    version = fight.version,
    cardIds = fight.cardIds,
    enemyCount = fight.enemyCount,
} = {})
{
    const registries = SoldierRegistries(fight.enemyRow);
    const deck = cardIds.map(ResolveCardId).map((cardId, index) => ({
        cardId,
        instanceId: fight.instancePrefix + index,
        upgraded: false,
    }));
    const combat = createCombat({
        registries,
        rng: createRng(fight.seed),
        combatExpansionVersion: fight.combatExpansionVersion,
        reactionRulesVersion: version,
        enemyIds: Array(enemyCount).fill(fight.enemyId),
        player: {
            ...fight.player,
            drawPerTurn: cardIds.length,
            deck,
        },
    });
    combat.player.block = fight.playerBlock;
    for (const enemy of combat.enemies)
    {
        Object.assign(enemy, structuredClone(fight.enemyState));
    }
    return {
        combat,
        registries,
    };
}

/**
 * Puts every actor's accuracy above every non-fumble roll, so contacts land.
 * @param {object} combat The combat.
 */
export function LandedContacts(combat)
{
    for (const actor of [combat.player, ...combat.enemies])
    {
        Object.assign(actor, fight.landed);
    }
}

/**
 * Sends a command template with overrides.
 * @param {object} combat The combat.
 * @param {object} template A command from the fixture.
 * @param {object} overrides Fields to set.
 * @returns {object} The dispatch outcome.
 */
export function Send(
    combat,
    template,
    overrides = {},
)
{
    return dispatch(combat, Command(template, overrides));
}

/**
 * Answers the pending reaction offer.
 * @param {object} combat The combat.
 * @param {?string} optionId The chosen option, or none to decline.
 * @returns {object} The dispatch outcome.
 */
export function Answer(combat, optionId = null)
{
    return Send(
        combat,
        commands.chooseReaction,
        {
            offerId: combat.pendingReaction.id,
            optionId,
        },
    );
}

/**
 * The pending option that plays a card.
 * @param {object} combat The combat.
 * @param {string} cardId The card.
 * @returns {object} The option.
 */
export function OptionOf(combat, cardId)
{
    return combat.pendingReaction.options.find(row => row.cardId === ResolveCardId(cardId));
}
