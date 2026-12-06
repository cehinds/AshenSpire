import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../src/dev/studioDebugTargets.json' with { type: 'json' };
import { DescribeTarget, FindTarget } from '../src/dev/studioDebugInspect.js';
import {
    FillList,
    FillPairs,
    FillValues,
    ValueAt,
} from '../src/dev/studioDebugPath.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { createRng } from '../src/engine/rng.js';
import { createRunCombat } from '../src/engine/runCombat.js';

const SEED = 11;
const CLASS_ID = 'reaver';
const EXPANSION_VERSION = 2;
const FIRST = 0;

function selectorOf(kind, index = FIRST)
{
    return config.targets.filter((rule) => rule.kind === kind)[index].selector;
}

// A fake element: it matches the selectors it is given, reads its attributes and has a parent.
function fakeElement({
    selectors = [],
    attributes = {},
    parent = null,
    rect = {
        left: 1,
        top: 2,
        width: 3,
        height: 4,
    },
})
{
    const element = {
        parentElement: parent,
        matches: (selector) => selectors.includes(selector),
        getAttribute: (name) => attributes[name] ?? null,
        getBoundingClientRect: () => rect,
        closest(selector)
        {
            for (let current = element; current; current = current.parentElement)
            {
                if (current.matches(selector))
                {
                    return current;
                }
            }
            return null;
        },
    };
    return element;
}

function seededFight(enemyId)
{
    const registries = createRegistries(contentBundle);
    const run = createRunState({
        registries,
        classId: CLASS_ID,
        seed: SEED,
        combatExpansionVersion: EXPANSION_VERSION,
    });
    return createRunCombat({
        registries,
        run,
        rng: createRng(SEED),
        enemyIds: [enemyId],
    });
}

function anEnemyId()
{
    return createRegistries(contentBundle).enemies.ids()[FIRST];
}

test('a path reads nested values and a $ segment reads the scope', () =>
{
    const root = {
        id: 'burn',
        owner: { statuses: { burn: { stacks: 3 } } },
    };
    assert.equal(ValueAt(root, 'owner.statuses.$id.stacks'), 3);
    assert.equal(ValueAt(root, 'owner.missing.deeper'), undefined);
});

test('a template fills only when every value is plain', () =>
{
    assert.equal(FillValues('{a} of {b.c}', { a: 1, b: { c: 'x' } }), '1 of x');
    assert.equal(FillValues('{a} of {b}', { a: 1, b: { c: 'x' } }), null);
    assert.equal(FillPairs({ burn: { stacks: 2 } }, '{key} {stacks}'), 'burn 2');
    assert.equal(FillPairs({}, '{key}'), null);
    assert.equal(FillList([{ op: 'block', amount: 6 }], '{op} {amount}'), 'block 6');
    assert.equal(FillList([], '{op}'), null);
});

test('the innermost object under the pointer wins, then the order of the targets', () =>
{
    const holder = fakeElement({
        selectors: [selectorOf('enemy'), '[data-eid]'],
        attributes: { 'data-eid': 'e1' },
    });
    const icon = fakeElement({
        selectors: [selectorOf('status')],
        attributes: { 'data-status-id': 'burn' },
        parent: holder,
    });
    const inner = fakeElement({ parent: icon });
    assert.deepEqual(
        { ...FindTarget(inner), element: null },
        {
            kind: 'status',
            id: 'burn',
            instance: null,
            owner: 'e1',
            element: null,
        },
    );
    assert.equal(FindTarget(holder).instance, 'e1');
    assert.equal(FindTarget(fakeElement({})), null);
});

test('a generic part of the screen never hides an object inside it', () =>
{
    const holder = fakeElement({
        selectors: [selectorOf('enemy'), '[data-eid]'],
        attributes: { 'data-eid': 'e1' },
    });
    const part = fakeElement({
        selectors: [selectorOf('hud', 1)],
        attributes: { 'data-ui-component': 'some-part' },
        parent: holder,
    });
    assert.equal(FindTarget(part).kind, 'enemy');
});

test('a fixed-value target and a generic part of the screen are found', () =>
{
    const orb = fakeElement({ selectors: [selectorOf('hud')] });
    assert.equal(FindTarget(orb).id, config.targets.find((rule) => rule.id?.value).id.value);
    const part = fakeElement({
        selectors: [selectorOf('hud', 1)],
        attributes: { 'data-ui-component': 'some-part' },
    });
    assert.deepEqual(
        [FindTarget(part).kind, FindTarget(part).id],
        ['hud', 'some-part'],
    );
});

test('an enemy shows its live values and the name of its definition', () =>
{
    const combat = seededFight(anEnemyId());
    const enemy = combat.enemies[FIRST];
    const described = DescribeTarget(combat, {
        kind: 'enemy',
        id: null,
        instance: enemy.id,
        owner: null,
    });
    assert.equal(described.hit.id, enemy.enemyId);
    assert.equal(described.hit.instance, enemy.id);
    const hp = described.rows.find((row) => row.label === 'HP');
    assert.equal(hp.text, `${enemy.hp} / ${enemy.maxHp}`);
});

test('a card in hand shows its zone and effects, found by its instance id', () =>
{
    const combat = seededFight(anEnemyId());
    const held = combat.piles.hand[FIRST];
    const described = DescribeTarget(combat, {
        kind: 'card',
        id: held.cardId,
        instance: held.instanceId,
        owner: null,
    });
    const zone = described.rows.find((row) => row.label === 'Zone');
    assert.equal(zone.text, 'hand');
    assert.equal(described.hit.id, held.cardId);
    assert.ok(described.hit.name);
});

test('a status shows its stacks on the combatant that carries it', () =>
{
    const combat = seededFight(anEnemyId());
    const enemy = combat.enemies[FIRST];
    enemy.statuses.testStatus = { stacks: 4 };
    const described = DescribeTarget(combat, {
        kind: 'status',
        id: 'testStatus',
        instance: null,
        owner: enemy.id,
    });
    assert.equal(described.rows.find((row) => row.label === 'Stacks').text, '4');
});

test('an object with no live record still describes itself from the page', () =>
{
    const described = DescribeTarget(null, {
        kind: 'hud',
        id: 'orb',
        instance: null,
        owner: null,
    });
    assert.deepEqual(described.rows, []);
    assert.equal(described.hit.name, 'orb');
});
