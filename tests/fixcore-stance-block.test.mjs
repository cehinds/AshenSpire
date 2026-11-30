import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    resolveGameProfile,
    applyGameProfileToContent,
    bindGameProfileRegistries,
} from '../src/model/gameProfile.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat as createRunCombatWithBenefits } from '../src/engine/runCombat.js';
import { withoutStanceBenefits } from './legacyStanceRules.mjs';
// These numbers pin the pre-Wave-2.5 arithmetic, so the fight plays the rules of one created before the stance benefits (tests/stance-benefits.test.mjs owns those).
const createRunCombat = (...args) => withoutStanceBenefits(createRunCombatWithBenefits(...args));
import { cardFaceLines } from '../src/model/cardFaceText.js';
import { dispatch, previewCard } from '../src/engine/combat.js';
import { previewDamageHits } from '../src/engine/combatDamagePreview.js';
import { applyAttackDamage, executeRunEffects, gainBlock } from '../src/engine/actions.js';
import {
    profileDamageReceipt,
    setProfileStance,
    profileCardCosts,
} from '../src/engine/gameProfileCombat.js';
import {
    gameProfileEquipmentReceipt,
    gameProfileEffectiveAttributes,
    gameProfileRatingReceipt,
} from '../src/model/gameProfileRun.js';
import { rollKnowledgeRead } from '../src/model/enemyIntentKnowledge.js';
import { enemyKnowledge } from '../src/content/enemyKnowledge.js';
import { attackHitPreview } from '../src/engine/stanceHit.js';
import { legacyGearProfile } from './helpers/legacy-gear.mjs';
import { MechCFactor, WithFixCoreFactors } from './helpers/mech-c.mjs';
// The same-stance factor ships as 1 (owner ruling 2026-11-28); the fight sets the fixture's.
const SAME_STANCE_FACTOR = MechCFactor('fixCoreRules.sameStance.stance.effectivenessMultiplier');
// The worked Block formula isolates the stance/DEX terms, before armour types added flat Block.
const profile = legacyGearProfile(
    resolveGameProfile({
        formatVersion: 1,
        core: 'ashen.core@2.0.0',
        modules: {
            effects: {
                physicalDamageMultiplier: 1,
                playerDamageMultiplier: 1,
                enemyDamageMultiplier: 1,
                blockGainMultiplier: 1,
            },
        },
    }),
);
const reg = bindGameProfileRegistries(
    createRegistries(applyGameProfileToContent(contentBundle, profile)),
    profile,
);
function liveCore()
{
    const run = createRunState({
        registries: reg,
        classId: 'reaver',
        seed: 511,
        profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } },
    });
    const combat = createRunCombat({
        registries: reg,
        run,
        rng: createRng(511),
        enemyIds: ['wanderingSoldier'],
    });
    delete combat.player.combatStance;
    WithFixCoreFactors(combat.fixCoreRules, 'sameStance');
    return combat;
}
test('Core defend stance adds its DR bonus to Block: face, preview and live gain agree (owner 2026-10-19)', () =>
{
    const combat = liveCore(),
        weight = combat.gameProfile.modules?.effects?.dexterityBlockWeight ?? 1;
    const inst = { instanceId: 'stance-defend', cardId: 'core.defend', upgraded: false };
    combat.piles.hand.push(inst);
    const shown = previewCard(combat, inst.instanceId).values.find(v => v.op === 'block');
    combat.player.combatStance = { maneuver: 'defend', camp: 'physical', range: 'melee' };
    const afterStance = previewCard(combat, inst.instanceId).values.find(v => v.op === 'block');
    assert.ok(afterStance.value >= shown.value);
    const base = reg.cards.get('core.defend').effects.find(effect => effect.op === 'block').amount;
    const dr = combat.player.ratings.dr || 0,
        eff = combat.player.combatStance ? SAME_STANCE_FACTOR : 1;
    const out = dispatch(combat, { type: 'playCard', cardInstanceId: inst.instanceId });
    const gained = out.events.find(e =>
        e.type === 'blockGained' && e.targetId === combat.player.id
    );
    assert.equal(gained.amount, afterStance.value, 'preview == live');
    assert.equal(gained.amount, Math.floor((base + (dr + 3) * weight) * eff));
    const lines = cardFaceLines(
        reg.cards.get('core.defend'),
        previewCard(combat, inst.instanceId),
        reg,
    );
    assert.ok(lines, 'face phrased');
    assert.match(
        JSON.stringify(lines),
        new RegExp(`val up[^>]*>${afterStance.value}<`),
        'boosted Block is up-marked',
    );
});
