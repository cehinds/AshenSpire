import { contentBundle } from '../../src/content/index.js';
import { createRegistries } from '../../src/model/registries.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../../src/model/gameProfile.js';
import { createRunState } from '../../src/model/state.js';
import { createRng } from '../../src/engine/rng.js';
import { createRunCombat } from '../../src/engine/runCombat.js';
import { legacyRolls } from '../legacyHitRules.mjs';
import { withoutStanceBenefits } from '../legacyStanceRules.mjs';
import { POISE_ON_MODULES } from '../helpers/poise-on.mjs';
import { ReactionCarrierProfile } from './reaction-carriers.mjs';
// These suites pin other rules' arithmetic, so the Core side damage and Block scales (owner, 2026-11-18: x0.7 each) are pinned to 1, as the Core base-damage
// halving's own suites do; tests/side-damage-scale-2026-11-18.test.mjs owns the scaled numbers.
const FIXTURE_AUTHOR = Object.freeze({
    formatVersion: 1,
    core: 'ashen.core@2.0.0',
    modules: {
        ...POISE_ON_MODULES,
        effects: {
            physicalDamageMultiplier: 1,
            playerDamageMultiplier: 1,
            enemyDamageMultiplier: 1,
            blockGainMultiplier: 1,
        },
    },
});
export const profile = resolveGameProfile(FIXTURE_AUTHOR);
// The same rules with Reaction-tagged Core cards, for suites that pause on a player reaction.
export const carrierProfile = ReactionCarrierProfile(FIXTURE_AUTHOR);

function boundRegistries(gameProfile)
{
    const content = applyGameProfileToContent(contentBundle, gameProfile);
    return bindGameProfileRegistries(createRegistries(content), gameProfile);
}

// Moves are compiled from shared authored sources by createRegistries; alter the
// final registered move so this fixture fixes an exact 5-per-hit contract.
function fixtureRegistries(base)
{
    return Object.freeze({
        ...base,
        enemies: {
            ...base.enemies,
            has: id => base.enemies.has(id),
            get: id =>
            {
                const row = base.enemies.get(id);
                return id === 'wanderingSoldier'
                    ? {
                        ...row,
                        firstMove: 'slash',
                        moves: { ...row.moves, slash: { ...row.moves.slash, damage: 5, hits: 3 } },
                    }
                    : row;
            },
        },
    });
}
export const baseRegistries = boundRegistries(profile);
export const registries = fixtureRegistries(baseRegistries);
export const carrierRegistries = fixtureRegistries(boundRegistries(carrierProfile));
// `legacy: true` hands the fight the rules of one saved before the 2026-11-14 ruling (no hitRoll / perception.roll keys), for suites that
// assert the d20 or the perception check; the default is the shipped rules (attacks hit, reads exact).
// `reactions: true` builds the fight on carrierRegistries.
export function live({ legacy = false, reactions = false } = {})
{
    const fightRegistries = reactions
        ? carrierRegistries
        : registries;
    const run = createRunState({
        registries: fightRegistries,
        classId: 'reaver',
        seed: 511,
        profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
    });
    const combat = createRunCombat({
        registries: fightRegistries,
        run,
        rng: createRng(511),
        enemyIds: ['wanderingSoldier'],
    });
    for (const entity of [combat.player, ...combat.enemies])
    {
        Object.assign(entity, {
            hp: 100,
            maxHp: 100,
            block: 0,
            statuses: {},
            ratings: { ar: 0, pr: 0, dr: 0, poise: 0, ward: 0 },
            ratingSources: [],
            persistentPoise: { value: 0, max: 0 },
        });
        delete entity.combatStance;
        delete entity.combatCounter;
    }
    // This fixture authors three contacts, which cost 3 SP (1 SP per hit); fund that price and select
    // that move explicitly instead of inheriting the one-SP native plan.
    for (const row of combat.enemies)
    {
        delete row.weaknesses; // enemy weaknesses (SPEC 5.3) are tested in enemy-weaknesses.test.mjs
    }
    withoutStanceBenefits(combat); // these suites pin other rules' arithmetic; the Wave 2.5 stance benefits are tests/stance-benefits.test.mjs
    if (legacy)
    {
        legacyRolls(combat);
    }
    const enemy = combat.enemies[0];
    Object.assign(enemy, { maxStamina: 3, stamina: 3 });
    enemy.intent = { ...enemy.intent, moveId: 'slash' };
    enemy.plannedMoves = [];
    return combat;
}
