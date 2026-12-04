// A deployed starting deck is exactly the deployed list: resuming a saved fight or
// swapping gear mid-fight lends it no gear cards. Stock runs keep their grants.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { isItemOwned } from '../src/model/loadout.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';
import { dispatch } from '../src/engine/combat.js';
import { commitCombatSnapshot, restoreCombatSnapshot } from '../src/engine/combatSnapshot.js';
import { createSaveManager, createMemoryStorage } from '../src/engine/save.js';
import { studioDeploy } from '../src/content/generated/studioDeploy.js';

const SEED = 7;
const CLASS_ID = 'herald';

const NODE_ID = 'n1_4';
const ENCOUNTER_ID = 'patrol';
const ENEMY_IDS = ['wanderingSoldier'];
const registries = createRegistries(contentBundle);
const DEPLOYED_CARD_IDS = [registries.cards.all().find((card) => card.damageSchool).id];

function deployment()
{
    const key = [
        studioDeploy.startingTarget.kind,
        CLASS_ID,
        studioDeploy.startingTarget.deployMode,
    ].join(studioDeploy.targetKey.separator);
    return {
        ...studioDeploy,
        byTarget: { [key]: { ids: ['deployed'], entries: DEPLOYED_CARD_IDS } },
    };
}

function newRun(deployed)
{
    return createRunState({
        seed: SEED,
        classId: CLASS_ID,
        registries,
        studioDeployment: deployed ? deployment() : studioDeploy,
    });
}

function newFight(run)
{
    const combat = createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: ENEMY_IDS,
    });
    combat.swapsLeft = 99;
    combat.player.stamina = 99;
    return combat;
}

const pileCards = (piles) => Object.values(piles).flat();
const pileIds = (piles) => pileCards(piles).map((card) => card.instanceId).sort();
const lentIds = (piles) => pileCards(piles).filter(isItemOwned).map((card) => card.instanceId).sort();

function swapGear(combat)
{
    dispatch(combat, {
        type: 'changeEquipment',
        slotId: 'rightHand',
        setIndex: 0,
        pieceId: combat.loadout.sets.rightHand[0],
    });
}

function saveAndResume(run, combat)
{
    commitCombatSnapshot({ run, combat, nodeId: NODE_ID, encounterId: ENCOUNTER_ID });
    const saves = createSaveManager(createMemoryStorage());
    saves.saveRun(run, combat.rng);
    const loaded = saves.loadRun(registries);
    assert.ok(loaded, JSON.stringify(saves.runStatus()));
    const resumed = restoreCombatSnapshot({
        registries,
        rng: createRng(SEED),
        expectedGameProfile: loaded.gameProfile,
        snapshot: loaded.combatEntered.snapshot,
        fallbackStartingDeckDeployed: loaded.startingDeckDeployed === true,
    });
    return { loaded, resumed };
}

test('a deployed run opens its fight with exactly the deployed deck', () =>
{
    const run = newRun(true);
    assert.equal(run.startingDeckDeployed, true);
    const combat = newFight(run);
    assert.equal(combat.startingDeckDeployed, true);
    assert.deepEqual(pileCards(combat.piles).map((card) => card.cardId), DEPLOYED_CARD_IDS);
});

test('a deployed run swapping gear mid-fight adds no granted cards', () =>
{
    const combat = newFight(newRun(true));
    const before = pileIds(combat.piles);
    swapGear(combat);
    assert.deepEqual(pileIds(combat.piles), before);
});

test('a deployed run resumed mid-fight keeps its exact deck', () =>
{
    const run = newRun(true);
    const combat = newFight(run);
    const before = pileIds(combat.piles);
    const { loaded, resumed } = saveAndResume(run, combat);
    assert.deepEqual(pileIds(loaded.combatEntered.snapshot.piles), before);
    assert.deepEqual(pileIds(resumed.piles), before);
    swapGear(resumed);
    assert.deepEqual(pileIds(resumed.piles), before);
});

test('a stock run still restores a gear card swept from the piles on a swap', () =>
{
    const run = newRun(false);
    const combat = newFight(run);
    assert.notEqual(combat.startingDeckDeployed, true);
    const before = lentIds(combat.piles);
    assert.ok(before.length > 0, 'a stock deck holds gear cards');
    combat.piles.discard.push(...combat.piles.hand.splice(0), ...combat.piles.draw.splice(0));
    const lent = combat.piles.discard.filter(isItemOwned);
    combat.piles.discard = combat.piles.discard.filter((card) => !isItemOwned(card));
    assert.equal(lent.length, before.length);
    swapGear(combat);
    assert.deepEqual(lentIds(combat.piles), before);
});

test('a stock run resumed mid-fight keeps its gear cards', () =>
{
    const run = newRun(false);
    const combat = newFight(run);
    const before = pileIds(combat.piles);
    const { resumed } = saveAndResume(run, combat);
    assert.deepEqual(pileIds(resumed.piles), before);
});

test('an old save with no deployment flag resumes as stock and lends gear cards', () =>
{
    const run = newRun(true);
    const combat = newFight(run);
    delete run.startingDeckDeployed;
    const { loaded } = saveAndResume(run, combat);
    assert.equal(loaded.startingDeckDeployed, undefined);
    assert.ok(lentIds(loaded.combatEntered.snapshot.piles).length > 0);
});
