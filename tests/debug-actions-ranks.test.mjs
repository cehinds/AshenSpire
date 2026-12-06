// Upgrade as a debug action under the Core profile (card ranks on): it adds the next step the
// upgrade service gives, and every revert puts back exactly the steps the card held before.
import test from 'node:test';
import assert from 'node:assert/strict';
import registry from '../src/engine/debugActions.json' with { type: 'json' };
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import {
    applyGameProfileToContent,
    bindGameProfileRegistries,
    resolveGameProfile,
} from '../src/model/gameProfile.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { RevertOf } from '../src/engine/debugActions.js';
import { createRng } from '../src/engine/rng.js';

const SEED = 311;
const INSTANCE_ID = 'upgrade-test-card';
const TYPE = registry.intentType;
const FIRST = 0;
const profile = resolveGameProfile('core');
const CARD_ID = profile.content.cards
    .find((card) => card.effects?.some((effect) => effect.op === 'damage'))?.id;

function coreFight()
{
    const registries = bindGameProfileRegistries(
        createRegistries(applyGameProfileToContent(contentBundle, profile)),
        profile,
    );
    return createCombat({
        registries,
        rng: createRng(SEED),
        gameProfile: profile,
        combatExpansionVersion: 2,
        reactionRulesVersion: 1,
        enemyIds: ['wanderingSoldier'],
        player: {
            classId: 'reaver',
            hp: 200,
            maxHp: 200,
            mana: 20,
            maxMana: 20,
            stamina: 20,
            maxStamina: 20,
            energyMax: 20,
            drawPerTurn: 1,
            attributes: {},
            relicIds: [],
            deck: [
                {
                    instanceId: INSTANCE_ID,
                    cardId: CARD_ID,
                },
            ],
        },
    });
}

function instance(combat)
{
    return Object.values(combat.piles).flat().find((card) => card.instanceId === INSTANCE_ID);
}

function upgrade(combat)
{
    const intent = {
        type: TYPE,
        action: 'upgradeCard',
        args: { cardInstanceId: INSTANCE_ID },
    };
    const back = RevertOf(combat, intent);
    dispatch(combat, intent);
    return back;
}

function stepsOf(combat)
{
    return instance(combat).upgradeSteps?.length ?? 0;
}

test('upgrade adds the next step the upgrade service gives when card ranks are on', () =>
{
    const combat = coreFight();
    assert.equal(stepsOf(combat), 0);
    upgrade(combat);
    assert.equal(stepsOf(combat), 1);
    assert.equal(instance(combat).upgraded, true);
});

test('upgrading twice then reverting each puts back the steps held before it', () =>
{
    const combat = coreFight();
    const first = upgrade(combat);
    const second = upgrade(combat);
    assert.equal(stepsOf(combat), 2);
    dispatch(combat, second);
    assert.equal(stepsOf(combat), 1, 'the first upgrade is still there');
    assert.equal(instance(combat).upgraded, true);
    dispatch(combat, first);
    assert.equal(stepsOf(combat), 0);
    assert.ok(!instance(combat).upgraded);
});

test('a revert is the card as it was, whatever the rank mode', () =>
{
    const combat = coreFight();
    const before = JSON.stringify([
        instance(combat).upgraded,
        instance(combat).upgradeSteps ?? null,
    ]);
    const back = upgrade(combat);
    assert.notEqual(
        JSON.stringify([instance(combat).upgraded, instance(combat).upgradeSteps ?? null]),
        before,
    );
    dispatch(combat, back);
    assert.equal(
        JSON.stringify([instance(combat).upgraded, instance(combat).upgradeSteps ?? null]),
        before,
    );
});
