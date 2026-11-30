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
import { FaceCostProfile } from '../src/model/faceCosts.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createRegistries, resolveCard } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { compileGameProfiles } from '../tools/game-config.mjs';
import { gameDigest } from '../engine/kernel/gameConfig.js';

const TEXT_ENCODING = 'utf8';
const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/charged-cost-equivalence.json', import.meta.url),
    TEXT_ENCODING,
));
const PROFILE = resolveGameProfile(FIXTURE.profile);
const NUMBER_TYPE = 'number';
// The plain copy takes the resolver's fast path; an upgrade or a skill bonus takes the full path.
const INSTANCE_VARIANTS = FIXTURE.instanceVariants;

// Moves an uncharged cost field away from the price, so a read of it shows up as a change.
function perturbed(definition, perturb)
{
    if (!definition || typeof definition[perturb.field] !== NUMBER_TYPE)
    {
        return definition;
    }
    return {
        ...definition,
        [perturb.field]: definition[perturb.field] + perturb.by,
    };
}

function perturbedCards(cards, perturb)
{
    if (!perturb)
    {
        return cards;
    }
    return cards.map((card) =>
    {
        const moved = perturbed(card, perturb);
        return card.upgrade
            ? {
                ...moved,
                upgrade: perturbed(card.upgrade, perturb),
            }
            : moved;
    });
}

// The shipped profile with its pack cards perturbed, re-digested so it still validates.
function perturbedProfile(perturb)
{
    const { hash, ...unsigned } = PROFILE;
    const profile = {
        ...unsigned,
        content: {
            ...PROFILE.content,
            cards: perturbedCards(PROFILE.content.cards, perturb),
        },
    };
    return {
        ...profile,
        hash: gameDigest(profile),
    };
}

function registriesWith(cardCharge, perturb = null)
{
    const content = {
        ...contentBundle,
        cards: perturbedCards(contentBundle.cards, perturb),
        balance: {
            ...contentBundle.balance,
            cardCharge,
        },
    };
    const profile = perturb
        ? perturbedProfile(perturb)
        : PROFILE;
    return bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(content, profile)),
        profile,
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
            const shown = attempt(() => FaceCostProfile(registries, face));
            const resolved = {
                sp: NumericStaminaCost(face, null, rules),
                mp: face?.manaCost,
                effects: face?.effects,
                faceSp: shown?.stamina,
                faceMp: shown?.mana,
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

test('an equivalent charged field shows, resolves and charges every card the same', () =>
{
    const shipped = playedFaces(registriesWith(contentBundle.balance.cardCharge));
    for (const setting of FIXTURE.equivalentSettings)
    {
        const rules = {
            ...contentBundle.balance.cardCharge,
            ...setting.overrides,
        };
        const played = playedFaces(registriesWith(rules, setting.perturb));
        const changed = Object.keys(shipped).filter((key) =>
        {
            return JSON.stringify(shipped[key]) !== JSON.stringify(played[key]);
        });
        assert.deepEqual(changed, [], JSON.stringify(setting.overrides.chargedCostField));
    }
});
