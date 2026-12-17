// Control statuses live in games/ashenspire/content/features/control/.
// The content build fills their status rows and Core element numbers from those files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ReadComposedSource } from '../tools/lib/featureSources.mjs';
import { TurnStartStackLosses } from '../src/model/features/featureValues.js';
import { fixCoreMechanics } from '../src/content/generated/fixCoreMechanics.js';
import { ElementReceiptStages } from '../src/model/elementReceiptStages.js';
import { ElementTurnStart } from '../src/engine/elementIdentity.js';
import { FillTemplate } from '../src/model/textTemplate.js';
import {
    AssertExactMembers,
    AssertPlaceholdersResolve,
    AssertRowsFilled,
    AssertRulesRead,
    AssertStudioSection,
    catalog,
    ComposedRow,
    CORE_FILE,
    ReadFixture,
    RuleLines,
    SOURCE_DIR,
} from './helpers/featureFamily.mjs';

const CONTROL_FIXTURE = 'feature-control.json';
const fixture = ReadFixture(CONTROL_FIXTURE);
const FAMILY = fixture.family;
const IDS = fixture.ids;
const KINDS = fixture.kinds;
const WORDS = fixture.words;
const MEMBER_IDS = Object.freeze(fixture.memberIds);
const FADING_IDS = Object.freeze(fixture.fadingIds);
// Shock's coreElement part, plus Chill's two and Freeze's one value in Core's frost element.
const CORE_PLACEHOLDERS = fixture.corePlaceholders;
const CHILL_STACKS = fixture.chillStacks;
const SHOCK_STACKS = fixture.shockStacks;
const NO_STACKS = 0;
const stageReaders = {
    stacksOf,
    hasTag: () => false,
    opponents: () => [],
    bandsActive: () => false,
};

function stacksOf(entity, statusId)
{
    const statuses = entity?.statuses ?? {};
    return statuses[statusId]?.stacks ?? NO_STACKS;
}

function values(featureId)
{
    return catalog.features[featureId].values;
}

function elementContext(rolls)
{
    return {
        combatExpansionVersion: fixture.expandedCombat,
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
        emit: () =>
        {},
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
    const shock = values(IDS.shock);
    assert.equal(elements.shock.actionLossChancePerStack, shock.actionLossChancePerStack);
    assert.equal(elements.shock.lightningTakenPerStack, shock.lightningTakenPerStack);
    assert.equal(elements.shock.cap, shock.cap);
    assert.equal(elements.shock.playerStaminaLoss, shock.playerStaminaLoss);
    assert.equal(elements.frost.chillDamageDealtPerStack, values(IDS.chill).damageDealtPerStack);
    assert.equal(elements.frost.chillStacksPerStaminaLoss, values(IDS.chill).stacksPerStaminaLoss);
    assert.equal(elements.frost.freezePlayerStaminaLoss, values(IDS.freeze).playerStaminaLoss);
    assert.deepEqual(fixCoreMechanics.elements, elements);
    const silenced = ComposedRow(IDS.silenced);
    assert.equal(silenced.decay.duration, values(IDS.silenced).turns);
    assert.equal(silenced.modifiers.spellDamageDealtMult, values(IDS.silenced).spellDamageMult);
});

test('Chill and Shock values reach the damage stages', () =>
{
    const context = elementContext([]);
    const source = fighter(KINDS.player, IDS.chill, CHILL_STACKS);
    const target = fighter(KINDS.enemy, IDS.shock, SHOCK_STACKS);
    const { stages } = ElementReceiptStages(
        context,
        source,
        target,
        fixture.lightningHit,
        fixture.rawDamage,
        stageReaders,
    );
    const multiplier = id => stages.find(stage => stage.id === id).multiplier;
    const chillLoss = values(IDS.chill).damageDealtPerStack * CHILL_STACKS;
    const shockGain = values(IDS.shock).lightningTakenPerStack * SHOCK_STACKS;
    assert.equal(multiplier(fixture.chillStage), 1 - chillLoss);
    assert.equal(multiplier(fixture.shockStage), 1 + shockGain);
});

test('Chill and Shock values reach the turn start', () =>
{
    const rolls = [];
    const context = elementContext(rolls);
    const enemy = fighter(KINDS.enemy, IDS.chill, CHILL_STACKS);
    const player = fighter(KINDS.player, IDS.shock, SHOCK_STACKS);
    ElementTurnStart(context, enemy);
    ElementTurnStart(context, player);
    const staminaLoss = Math.floor(CHILL_STACKS / values(IDS.chill).stacksPerStaminaLoss);
    assert.equal(enemy.pendingStaminaLoss, staminaLoss);
    assert.equal(player.pendingActionLoss, values(IDS.shock).playerStaminaLoss);
    assert.deepEqual(rolls, [
        {
            stream: fixture.elementStream,
            percent: SHOCK_STACKS * values(IDS.shock).actionLossChancePerStack,
        },
    ]);
});

test('member rules read as plain sentences with no token or problem left', () =>
{
    AssertRulesRead(FAMILY, MEMBER_IDS);
    const [shockTurn] = RuleLines(IDS.shock);
    const chance = values(IDS.shock).actionLossChancePerStack;
    assert.ok(shockTurn.includes(FillTemplate(WORDS.shockChance, { chance })), shockTurn);
    assert.ok(shockTurn.includes(WORDS.shockFade), shockTurn);
    const [freezeTurn] = RuleLines(IDS.freeze);
    assert.ok(freezeTurn.includes(WORDS.freezeTurn), freezeTurn);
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
        assert.ok(methods.includes(fixture.fadeMethod), id);
    }
});

test('Score Studio has a Mechanics section for the family folder', () =>
{
    AssertStudioSection(FAMILY);
});
