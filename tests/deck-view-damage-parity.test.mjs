// Playtest 2026-11-28: View Deck and the combat hand price a card with one calculation.
// With the fight-only stages off (stance, enemy weakness), both read the same number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import * as Profile from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { playingCardModel } from '../src/model/playingCard.js';
import { fixCoreEnabled } from '../src/model/fixCoreMechanics.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { previewCard } from '../src/engine/combat.js';

const PROFILE_ID = 'default';
const CLASS_ID = 'starseer';
const SEED = 31;
const ENEMY_ID = 'wanderingSoldier';
const DAMAGE_OP = 'damage';
const PROBE_PREFIX = 'parity-';
const BLIGHT_TOUCH_ID = 'blightTouch';
const NECROTIC_CORE_FACE = 2;
const DEATHBLOW_ID = 'deathblow';
// Defend is a stance no hit is weak against, so the quote carries no enemy stance stage.
const NEUTRAL_ENEMY_STANCE = {
    maneuver: 'defend',
    camp: 'physical',
    range: 'melee',
};
const UNLOCKED_RUNS = [
    'a',
    'b',
    'c',
    'd',
    'e',
    'f',
];

const profile = Profile.resolveGameProfile(PROFILE_ID);
const content = Profile.applyGameProfileToContent(contentBundle, profile);
const registries = Profile.bindGameProfileRegistries(createRegistries(content), profile);
const profileMeta = {
    gameProfileUnlocks: {
        [profile.id]: { completedRunIds: UNLOCKED_RUNS },
    },
};

// SPEC (2026-11-18 face colours): stance bonuses and enemy weaknesses are fight effects.
function StripFightOnlyStages(combat, enemy)
{
    delete combat.fixCoreRules.stanceBenefits;
    combat.stanceRules = {
        ...combat.stanceRules,
        offensiveRating: 0,
    };
    enemy.weaknesses = [];
    enemy.combatStance = { ...NEUTRAL_ENEMY_STANCE };
}

function StarterWorld()
{
    const run = createRunState({
        registries,
        classId: CLASS_ID,
        seed: SEED,
        profileMeta,
    });
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: [ENEMY_ID],
    });
    const enemy = combat.enemies[0];
    StripFightOnlyStages(combat, enemy);
    return { run, combat, enemy };
}

function CombatFace(world, instance)
{
    const instanceId = PROBE_PREFIX + instance.instanceId;
    world.combat.piles.hand.push({
        ...instance,
        instanceId,
    });
    const preview = previewCard(world.combat, instanceId, world.enemy.id);
    const row = preview.values.find(value => value.op === DAMAGE_OP);
    return row?.faceValue;
}

function DistinctCards(deck)
{
    const seen = new Map();
    for (const instance of deck)
    {
        if (!seen.has(instance.cardId))
        {
            seen.set(instance.cardId, instance);
        }
    }
    return [...seen.values()];
}

test('every Starseer starter damage card reads the same in View Deck and in combat', () =>
{
    const world = StarterWorld();
    let compared = 0;
    for (const instance of DistinctCards(world.run.deck))
    {
        const deckFace = playingCardModel(registries, instance, { rules: world.run }).tokens.damage;
        if (typeof deckFace !== 'number')
        {
            continue;
        }
        const combatFace = CombatFace(world, instance);
        assert.equal(deckFace, combatFace, `${instance.cardId}: deck view and hand`);
        compared++;
    }
    assert.ok(compared >= 2, 'the starter deck carries damage cards to compare');
});

test('a Necrotic spell face takes its element stage only for a Core holder', () =>
{
    const world = StarterWorld();
    const instance = {
        instanceId: 'necrotic-probe',
        cardId: BLIGHT_TOUCH_ID,
    };
    const coreHolder = world.run;
    const legacyHolder = {
        ...world.run,
        fixCoreRules: undefined,
        combatExpansionVersion: undefined,
        gameProfile: undefined,
    };
    assert.equal(fixCoreEnabled(coreHolder), true);
    assert.equal(fixCoreEnabled(legacyHolder), false);
    const coreFace = playingCardModel(registries, instance, { rules: coreHolder }).tokens.damage;
    const legacyFace = playingCardModel(registries, instance, { rules: legacyHolder }).tokens.damage;
    assert.equal(coreFace, NECROTIC_CORE_FACE, 'Core holder keeps the Necrotic x0.7 stage');
    assert.ok(legacyFace > coreFace, 'a non-Core holder reads the unstaged damage');
});

test('a mixed physical and magic Necrotic face splits after the element stage, as combat does', () =>
{
    const world = StarterWorld();
    const instance = {
        instanceId: 'deathblow-probe',
        cardId: DEATHBLOW_ID,
    };
    const deckFace = playingCardModel(registries, instance, { rules: world.run }).tokens.damage;
    const combatFace = CombatFace(world, instance);
    assert.equal(deckFace, combatFace, 'Deathblow: deck view and hand');
});
