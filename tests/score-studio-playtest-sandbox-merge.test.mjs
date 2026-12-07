// Tests for merging legacy Sandbox into Playtest (J): inline fightSetup builder, retired
// X:sandbox layout migration, and tab-button routing to Playtest.
import test from 'node:test';
import assert from 'node:assert/strict';

const STORE = new Map();
globalThis.localStorage ??= {
    getItem: (key) => STORE.get(key) ?? null,
    setItem: (key, value) => STORE.set(key, String(value)),
    removeItem: (key) => STORE.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };

await import('../tools/score-studio/studio/cardEdit.js');
const { ValidateFightSetup } = await import('../src/dev/fightSetup.js');
const {
    ActiveSandboxFightSetup,
    BuildPlaySandboxSetup,
    ResetSandboxScenarioCache,
    UpdateSandboxScenario,
} = await import('../tools/score-studio/studio/playDebug/playSandboxScenarioModel.js');
const { MigrateRetiredPanes, NormalizeLayout } = await import(
    '../tools/score-studio/studio/workspace/panels/panelsNormalize.js'
);
const { LayoutConfig } = await import(
    '../tools/score-studio/studio/workspace/panels/panelsShared.js'
);
const { ToolPaneOfTabButton } = await import(
    '../tools/score-studio/studio/workspace/hosted/toolPanes.js'
);

test('BuildPlaySandboxSetup produces a valid fightSetup with class, enemy, deck, and edited card first', () =>
{
    const setup = BuildPlaySandboxSetup({
        classId: 'reaver',
        enemyId: 'wanderingSoldier',
        includeEditedCard: true,
        editedCardId: 'core.acidSplash',
        deckCardIds: [
            'core.strike',
            'core.acidSplash',
            'core.defend',
            'core.smash',
            'core.sweep',
            'core.evade',
        ],
        handSize: 5,
    });
    assert.deepEqual(ValidateFightSetup(setup), []);
    assert.equal(setup.player.class, 'reaver');
    assert.deepEqual(setup.enemies, [{ enemy: 'wanderingSoldier', count: 1 }]);
    assert.equal(setup.player.startingHand.length, 5);
    assert.equal(setup.player.startingHand[0], 'core.acidSplash');
    assert.equal(
        setup.player.startingHand.filter((id) => id === 'core.acidSplash').length,
        1,
        'edited card is moved to the front rather than duplicated',
    );
});

test('ActiveSandboxFightSetup stays null until customized, then returns a valid setup', () =>
{
    STORE.clear();
    ResetSandboxScenarioCache();
    assert.equal(ActiveSandboxFightSetup(), null);

    UpdateSandboxScenario({
        classId: 'rogue',
        enemyId: 'wanderingSoldier',
        includeEditedCard: false,
        customActive: true,
    });
    const setup = ActiveSandboxFightSetup();
    assert.ok(setup);
    assert.deepEqual(ValidateFightSetup(setup), []);
    assert.equal(setup.player.class, 'rogue');
    assert.equal(setup.enemies[0].enemy, 'wanderingSoldier');
});

test('MigrateRetiredPanes upgrades saved X:sandbox well tabs to J without duplicating J', () =>
{
    const panels = structuredClone(LayoutConfig.defaultPanels);
    panels.well.root = {
        type: 'group',
        id: 'g1',
        tabs: ['gallery', 'X:sandbox'],
        active: 'X:sandbox',
    };
    panels.well.closed = ['X:sandbox', 'K'];
    NormalizeLayout(panels);
    assert.deepEqual(panels.well.root.tabs, ['gallery', 'J']);
    assert.equal(panels.well.root.active, 'J');
    assert.deepEqual(panels.well.closed, ['K']);

    // When J is already open, legacy X:sandbox is detached rather than duplicated.
    const both = structuredClone(LayoutConfig.defaultPanels);
    both.well.root = {
        type: 'group',
        id: 'g1',
        tabs: ['gallery', 'J', 'X:sandbox'],
        active: 'J',
    };
    MigrateRetiredPanes(both);
    assert.deepEqual(both.well.root.tabs, ['gallery', 'J']);
});

test('ToolPaneOfTabButton routes hidden sandbox tab clicks to Playtest J', () =>
{
    assert.equal(ToolPaneOfTabButton({ dataset: { tab: 'sandbox' } }), 'J');
});
