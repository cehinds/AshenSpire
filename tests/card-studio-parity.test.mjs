// Owner ruling 2026-11-28: the number Score Studio saves for a Core card is the number the game
// plays before hero attributes, gear, stance and statuses. Any hidden multiplier fails this test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

const STUDIO_CARDS_PATH = '../games/ashenspire/packs/core/cards.json';
const PROFILE_ID = 'core';
const CLASS_ID = 'reaver';
const ENEMY_ID = 'wanderingSoldier';
const SEED = 433;
const GRADES = [
    false,
    true,
];
const COST_FIELDS = [
    'cost',
    'staminaCost',
    'manaCost',
];
const DAMAGE_OP = 'damage';
const BLOCK_OP = 'block';
const RAMP_FORMULA = 'add';

const studioCards = JSON.parse(readFileSync(new URL(STUDIO_CARDS_PATH, import.meta.url), 'utf8'));
const profile = resolveGameProfile(PROFILE_ID);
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
    const unlocks = { gameProfileUnlocks: { [PROFILE_ID]: { completedRunIds: ['parity'] } } };
    const run = createRunState({ registries, classId: CLASS_ID, seed: SEED, profileMeta: unlocks });
    const combat = createRunCombat({ registries, run, rng: createRng(SEED), enemyIds: [ENEMY_ID] });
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
    const isRamp = amount?.f === RAMP_FORMULA && Array.isArray(amount.args);
    return isRamp
        ? amount.args[0]
        : amount;
}

function playedValue(combat, effect, carrier)
{
    if (effect.op === DAMAGE_OP)
    {
        const receipt = profileDamageReceipt(combat, combat.player, null, effect.amount, carrier);
        return Math.floor(receipt.raw);
    }
    if (effect.op === BLOCK_OP)
    {
        return computeBlockGain(combat, combat.player, effect.amount, carrier);
    }
    return null;
}

function gradeMismatches(combat, card, upgraded)
{
    const studio = studioGrade(card, upgraded);
    const resolved = resolveCard(registries, { cardId: card.id, instanceId: 'parity', upgraded });
    const label = `${card.id}${upgraded ? '+' : ''}`;
    const problems = [];
    for (const field of COST_FIELDS)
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
        for (const upgraded of GRADES)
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
