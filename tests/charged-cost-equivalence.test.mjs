// Switching the charged field to an equivalent one changes no card in play.
// Every shipped card, upgrade state and ability grade resolves and is charged the same either way.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { contentBundle } from '../src/content/index.js';
import { cardPlayCosts } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { NumericStaminaCost } from '../src/model/chargedCost.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRegistries, resolveCard } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';

const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/charged-cost-equivalence.json', import.meta.url),
    'utf8',
));
const PROFILE = resolveGameProfile(FIXTURE.profile);
const UPGRADE_STATES = [
    false,
    true,
];

function registriesWith(cardCharge)
{
    const content = {
        ...contentBundle,
        balance: {
            ...contentBundle.balance,
            cardCharge,
        },
    };
    return bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(content, PROFILE)),
        PROFILE,
    );
}

function fightFor(registries)
{
    const run = createRunState({
        registries,
        classId: FIXTURE.run.classId,
        seed: FIXTURE.run.seed,
    });
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(FIXTURE.run.seed),
        enemyIds: FIXTURE.run.enemyIds,
    });
    combat.player.stamina = FIXTURE.run.pool;
    combat.player.mana = FIXTURE.run.pool;
    combat.player.energy = FIXTURE.run.pool;
    return combat;
}

function attempt(read)
{
    try
    {
        return read();
    }
    catch (error)
    {
        return error.message;
    }
}

// Every instance the game can hold: each card, upgraded or not, at each ability grade it has.
function instancesOf(registries)
{
    return registries.cards.all().flatMap((card) =>
    {
        const ranks = Array.isArray(card.gradeProfiles)
            ? card.gradeProfiles.map((row) => row.rank)
            : [undefined];
        return ranks.flatMap((abilityRank) => UPGRADE_STATES.map((upgraded) => ({
            instanceId: `${card.id}|${abilityRank}|${upgraded}`,
            cardId: card.id,
            ...(upgraded ? { upgraded } : {}),
            ...(abilityRank === undefined ? {} : { abilityRank }),
        })));
    });
}

function playedFaces(registries)
{
    const rules = registries.balance.cardCharge;
    const combat = fightFor(registries);
    return Object.fromEntries(instancesOf(registries).map((instance) =>
    {
        const face = attempt(() => resolveCard(registries, instance));
        combat.piles.hand.push(instance);
        const paid = attempt(() => cardPlayCosts(combat, instance.instanceId));
        combat.piles.hand.pop();
        const resolved = {
            sp: NumericStaminaCost(face, null, rules),
            mp: face?.manaCost,
            effects: face?.effects,
            paid,
        };
        return [instance.instanceId, resolved];
    }));
}

test('an equivalent charged field resolves and charges every card the same', () =>
{
    const shipped = playedFaces(registriesWith(contentBundle.balance.cardCharge));
    const switchedRules = {
        ...contentBundle.balance.cardCharge,
        ...FIXTURE.switched,
    };
    const switched = playedFaces(registriesWith(switchedRules));
    const changed = Object.keys(shipped).filter((key) =>
    {
        return JSON.stringify(shipped[key]) !== JSON.stringify(switched[key]);
    });
    assert.deepEqual(changed, []);
});
