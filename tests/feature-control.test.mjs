// Control statuses live in content/source/features/control/.
// Their status rows and Core element numbers are placeholders the content build fills from
// the files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadComposedSource } from '../tools/lib/featureSources.mjs';
import { TurnStartStackLosses } from '../src/model/features/featureValues.js';
import { fixCoreMechanics } from '../src/content/generated/fixCoreMechanics.js';
import { ElementReceiptStages } from '../src/model/elementReceiptStages.js';
import { ElementTurnStart } from '../src/engine/elementIdentity.js';
import {
    AssertExactMembers,
    AssertPlaceholdersResolve,
    AssertRowsFilled,
    AssertRulesRead,
    AssertStudioSection,
    catalog,
    ComposedRow,
    CORE_FILE,
    RuleLines,
    SOURCE_DIR,
} from './helpers/featureFamily.mjs';

const FAMILY = 'control';
const MEMBER_IDS = Object.freeze([
    'shock',
    'chill',
    'freeze',
    'silenced',
    'knockback',
]);
const FADING_IDS = Object.freeze([
    'shock',
    'chill',
]);
// Shock's coreElement part, plus Chill's two and Freeze's one value in Core's frost element.
const CORE_PLACEHOLDERS = 4;
const FADE_METHOD = 'fadeByDecay';
const EXPANDED_COMBAT = 2;
const CHILL_STACKS = 7;
const SHOCK_STACKS = 3;
const RAW_DAMAGE = 10;
const LIGHTNING_HIT = Object.freeze({
    element: 'lightning',
});
const CHILL_STAGE = 'element-chill';
const SHOCK_STAGE = 'element-shock';
const ELEMENT_STREAM = 'elements';
const SHOCK_FADE_WORDS = 'then lose Shock by the shared decay amount';
const FREEZE_TURN_WORDS = "lose all Freeze, then an enemy loses this turn's action";
const stageReaders = {
    stacksOf: (entity, id) => entity?.statuses?.[id]?.stacks ?? 0,
    hasTag: () => false,
    opponents: () => [],
    bandsActive: () => false,
};

function values(featureId)
{
    return catalog.features[featureId].values;
}

function elementContext(rolls)
{
    return {
        combatExpansionVersion: EXPANDED_COMBAT,
        fixCoreRules: structuredClone(fixCoreMechanics),
        rng: {
            chance: (stream, percent) =>
            {
                rolls.push({
                    stream,
                    percent,
                });
                return true;
            },
        },
        emit: () => {},
    };
}

function fighter(kind, statusId, stacks)
{
    return {
        id: kind,
        kind,
        alive: true,
        statuses: {
            [statusId]: {
                stacks,
            },
        },
    };
}

test('the family holds exactly the control members', () =>
{
    AssertExactMembers(FAMILY, MEMBER_IDS);
});

test('every member fills its status row with no token left', () =>
{
    AssertRowsFilled(FAMILY);
});

test('each placeholder in the old homes resolves to a filled part', () =>
{
    AssertPlaceholdersResolve(MEMBER_IDS, MEMBER_IDS.length + CORE_PLACEHOLDERS);
});

test('Core element numbers come from the control feature values', () =>
{
    const elements = ReadComposedSource(SOURCE_DIR, CORE_FILE).elements;
    const shock = values('shock');
    assert.equal(elements.shock.actionLossChancePerStack, shock.actionLossChancePerStack);
    assert.equal(elements.shock.lightningTakenPerStack, shock.lightningTakenPerStack);
    assert.equal(elements.shock.cap, shock.cap);
    assert.equal(elements.shock.playerStaminaLoss, shock.playerStaminaLoss);
    assert.equal(elements.frost.chillDamageDealtPerStack, values('chill').damageDealtPerStack);
    assert.equal(elements.frost.chillStacksPerStaminaLoss, values('chill').stacksPerStaminaLoss);
    assert.equal(elements.frost.freezePlayerStaminaLoss, values('freeze').playerStaminaLoss);
    assert.deepEqual(fixCoreMechanics.elements, elements);
    const silenced = ComposedRow('silenced');
    assert.equal(silenced.decay.duration, values('silenced').turns);
    assert.equal(silenced.modifiers.spellDamageDealtMult, values('silenced').spellDamageMult);
});

test('Chill and Shock values reach the damage stages', () =>
{
    const context = elementContext([]);
    const source = fighter('player', 'chill', CHILL_STACKS);
    const target = fighter('enemy', 'shock', SHOCK_STACKS);
    const { stages } = ElementReceiptStages(
        context,
        source,
        target,
        LIGHTNING_HIT,
        RAW_DAMAGE,
        stageReaders,
    );
    const multiplier = id => stages.find(stage => stage.id === id).multiplier;
    const chillLoss = values('chill').damageDealtPerStack * CHILL_STACKS;
    const shockGain = values('shock').lightningTakenPerStack * SHOCK_STACKS;
    assert.equal(multiplier(CHILL_STAGE), 1 - chillLoss);
    assert.equal(multiplier(SHOCK_STAGE), 1 + shockGain);
});

test('Chill and Shock values reach the turn start', () =>
{
    const rolls = [];
    const context = elementContext(rolls);
    const enemy = fighter('enemy', 'chill', CHILL_STACKS);
    const player = fighter('player', 'shock', SHOCK_STACKS);
    ElementTurnStart(context, enemy);
    ElementTurnStart(context, player);
    const staminaLoss = Math.floor(CHILL_STACKS / values('chill').stacksPerStaminaLoss);
    assert.equal(enemy.pendingStaminaLoss, staminaLoss);
    assert.equal(player.pendingActionLoss, values('shock').playerStaminaLoss);
    assert.deepEqual(rolls, [
        {
            stream: ELEMENT_STREAM,
            percent: SHOCK_STACKS * values('shock').actionLossChancePerStack,
        },
    ]);
});

test('member rules read as plain sentences with no token or problem left', () =>
{
    AssertRulesRead(FAMILY, MEMBER_IDS);
    const [shockTurn] = RuleLines('shock');
    const chance = values('shock').actionLossChancePerStack;
    assert.ok(shockTurn.includes(`one roll at ${chance}% per stack`), shockTurn);
    assert.ok(shockTurn.includes(SHOCK_FADE_WORDS), shockTurn);
    const [freezeTurn] = RuleLines('freeze');
    assert.ok(freezeTurn.includes(FREEZE_TURN_WORDS), freezeTurn);
});

// A run's custom Core decay must still reach Shock and Chill, so no member pins its own loss.
test('members fade by the shared decay amount, not a pinned loss', () =>
{
    const losses = TurnStartStackLosses(catalog);
    for (const id of MEMBER_IDS)
    {
        assert.ok(!losses.has(id), id);
    }
    for (const id of FADING_IDS)
    {
        const steps = catalog.features[id].rules.flatMap(rule => rule.do);
        const methods = steps.map(step => step.method);
        assert.ok(methods.includes(FADE_METHOD), id);
    }
});

test('Score Studio has a Mechanics section for the family folder', () =>
{
    AssertStudioSection(FAMILY);
});
