// Switching the charged field to an equivalent one changes no card in play.
// Every shipped card, upgrade state and ability grade resolves and is charged the same either way.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { balance } from '../src/content/balance.js';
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
import { compileGameProfiles } from '../tools/game-config.mjs';

const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/charged-cost-equivalence.json', import.meta.url),
    'utf8',
));
const PROFILE = resolveGameProfile(FIXTURE.profile);
// The plain copy takes the resolver's fast path; an upgrade or a skill bonus takes the full path.
const INSTANCE_VARIANTS = FIXTURE.instanceVariants;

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

function instanceOf(card, abilityRank, variant)
{
    return {
        instanceId: `${card.id}|${abilityRank}|${variant.name}`,
        cardId: card.id,
        ...variant.fields,
        ...(abilityRank === undefined ? {} : { abilityRank }),
    };
}

// Every instance the game can hold: each card, in each variant, at each ability grade it has.
function instancesOf(registries)
{
    return registries.cards.all().flatMap((card) =>
    {
        const ranks = Array.isArray(card.gradeProfiles)
            ? card.gradeProfiles.map((row) => row.rank)
            : [undefined];
        return ranks.flatMap((abilityRank) =>
        {
            return INSTANCE_VARIANTS.map((variant) => instanceOf(card, abilityRank, variant));
        });
    });
}

function playedFaces(registries)
{
    const rules = registries.balance.cardCharge;
    const combat = fightFor(registries);
    return Object.fromEntries(
        instancesOf(registries).map((instance) =>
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
        }),
    );
}

test('the game profiles compile and validate under the switched setting', () =>
{
    const shipped = { ...balance.cardCharge };
    Object.assign(balance.cardCharge, FIXTURE.switched);
    try
    {
        assert.ok(compileGameProfiles());
    }
    finally
    {
        Object.assign(balance.cardCharge, shipped);
    }
});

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
