// Owner ruling 2026-11-28: the number Score Studio saves for a Core card is the number the game
// plays before hero attributes, gear, stance and statuses. Any hidden multiplier fails this test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries, resolveCard } from '../src/model/registries.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { profileDamageReceipt } from '../src/engine/gameProfileCombat.js';
import { computeBlockGain } from '../src/engine/actions.js';
import { ReadRepoJson, ReadTestFixture } from './helpers/test-fixture.mjs';

const FIXTURE_NAME = 'card-studio-parity.json';

const parity = ReadTestFixture(FIXTURE_NAME);
const studioCards = ReadRepoJson(parity.studioCardsPath);
const profile = resolveGameProfile(parity.profileId);
const registries = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, profile)),
    profile,
);

function neutralise(entity)
{
    const zeroRatings = Object.fromEntries(
        Object.keys(entity.ratings || {}).map((key) => [key, 0]),
    );
    const zeroAttributes = Object.fromEntries(
        Object.keys(entity.attributes || {}).map((key) => [key, 0]),
    );
    Object.assign(entity, {
        ratings: zeroRatings,
        ratingSources: [],
        attributes: zeroAttributes,
        ownAttributes: zeroAttributes,
        statuses: {},
        block: 0,
    });
    delete entity.combatStance;
}

function neutralCombat()
{
    const completed = { completedRunIds: parity.completedRunIds };
    const unlocks = { gameProfileUnlocks: { [parity.profileId]: completed } };
    const run = createRunState({
        registries,
        classId: parity.classId,
        seed: parity.seed,
        profileMeta: unlocks,
    });
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(parity.seed),
        enemyIds: [parity.enemyId],
    });
    neutralise(combat.player);
    neutralise(combat.enemies[0]);
    return combat;
}

// The Studio row for one grade: the upgrade block overrides the base fields it names.
function studioGrade(card, upgraded)
{
    if (!upgraded || !card.upgrade)
    {
        return card;
    }
    return { ...card, ...card.upgrade };
}

// A ramp card resolves its amount as base + per-play growth; the base is the Studio number.
function rampBase(amount)
{
    const isRamp = amount?.f === parity.rampFormula && Array.isArray(amount.args);
    return isRamp
        ? amount.args[0]
        : amount;
}

function playedValue(combat, effect, carrier)
{
    if (effect.op === parity.damageOp)
    {
        const receipt = profileDamageReceipt(combat, combat.player, null, effect.amount, carrier);
        return Math.floor(receipt.raw);
    }
    if (effect.op === parity.blockOp)
    {
        return computeBlockGain(combat, combat.player, effect.amount, carrier);
    }
    return null;
}

function gradeMismatches(combat, card, upgraded)
{
    const studio = studioGrade(card, upgraded);
    const resolved = resolveCard(registries, {
        cardId: card.id,
        instanceId: parity.instanceId,
        upgraded,
    });
    const label = `${card.id}${upgraded ? parity.upgradedSuffix : ''}`;
    const problems = [];
    for (const field of parity.costFields)
    {
        const stored = studio[field];
        if (typeof stored === 'number' && resolved[field] !== stored)
        {
            problems.push(`${label} ${field}: Studio ${stored}, game ${resolved[field]}`);
        }
    }
    const carrier = { ...resolved, cardId: card.id };
    (studio.effects || []).forEach((effect, index) =>
    {
        if (typeof effect?.amount !== 'number')
        {
            return;
        }
        const resolvedAmount = rampBase(resolved.effects?.[index]?.amount);
        if (resolvedAmount !== effect.amount)
        {
            problems.push(
                `${label} effects[${index}] ${effect.op}: Studio ${effect.amount}, card ${resolvedAmount}`,
            );
        }
        const played = playedValue(combat, effect, carrier);
        if (played !== null && played !== effect.amount)
        {
            problems.push(
                `${label} effects[${index}] ${effect.op}: Studio ${effect.amount}, played ${played}`,
            );
        }
    });
    return problems;
}

test('every Core card plays its Studio numbers and cost, base and upgraded', () =>
{
    const combat = neutralCombat();
    const problems = [];
    let checked = 0;
    for (const card of studioCards)
    {
        if (!registries.cards.has(card.id))
        {
            continue;
        }
        for (const upgraded of parity.grades)
        {
            problems.push(...gradeMismatches(combat, card, upgraded));
            checked += 1;
        }
    }
    assert.ok(checked > 0, 'the Studio pack has Core cards');
    assert.deepEqual(
        problems,
        [],
        `${problems.length} Studio/game mismatches over ${checked} grades`,
    );
});
