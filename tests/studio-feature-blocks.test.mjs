// The Add feature picker lists every combat opcode from COMBAT_OPCODES,
// and EngineBlocks flags ops/keywords that throw or no-op in combat without extra config.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COMBAT_OPCODES } from '../src/model/schemas.js';

function memoryStorage()
{
    const store = new Map();
    return {
        getItem: key => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: key => store.delete(key),
    };
}

globalThis.localStorage ??= memoryStorage();
globalThis.location ??= { search: '', pathname: '/tools/score-studio/' };
globalThis.addEventListener ??= () => {};

const { EffectOptions } = await import('../tools/score-studio/studio/addFeatureList.js');
const {
    EngineBlocks,
    FeatureWarningHtml,
} = await import('../tools/score-studio/studio/featureBlocks.js');

const SAMPLE_CARD = {
    id: 'test.featureBlocksCard',
    name: 'Test Card',
    type: 'attack',
    effects: [],
    keywords: [],
    tags: [],
};

test('EffectOptions lists every combat opcode except applyStatus, scoring.effects order first', () =>
{
    const expected = COMBAT_OPCODES.filter(op => op !== 'applyStatus');
    const offered = EffectOptions().map(([value]) => value.replace('effect:', ''));
    assert.deepEqual([...offered].sort(), [...expected].sort());
    assert.equal(offered[0], 'damage');
    assert.equal(offered[1], 'block');
    for (const [, label] of EffectOptions())
    {
        assert.ok(label && !label.startsWith('editorDock.'), `resolved label: ${label}`);
    }
});

test('EngineBlocks flags unconfigured audited ops and clears once required fields exist', () =>
{
    assert.equal(EngineBlocks(SAMPLE_CARD, {
        kind: 'effect',
        effect: { op: 'damage', amount: 6 },
    }), null);
    assert.ok(EngineBlocks(SAMPLE_CARD, {
        kind: 'effect',
        effect: { op: 'enterStance', amount: 2 },
    }));
    assert.equal(EngineBlocks(SAMPLE_CARD, {
        kind: 'effect',
        effect: { op: 'enterStance', stance: 'bulwark' },
    }), null);
    assert.ok(EngineBlocks(SAMPLE_CARD, {
        kind: 'effect',
        effect: { op: 'castLinkedSpell', amount: 2 },
    }));
    assert.equal(EngineBlocks(SAMPLE_CARD, {
        kind: 'effect',
        effect: { op: 'castLinkedSpell', card: 'test.linked' },
    }), null);
    assert.ok(EngineBlocks(SAMPLE_CARD, {
        kind: 'effect',
        effect: { op: 'completeCombatAction' },
    }));
});

test('EngineBlocks flags unsupported and unplayable keywords and renders a warning chip', () =>
{
    assert.equal(EngineBlocks(SAMPLE_CARD, { kind: 'keyword', key: 'exhaust' }), null);
    assert.ok(EngineBlocks(SAMPLE_CARD, { kind: 'keyword', key: 'wither' }));
    assert.ok(EngineBlocks(SAMPLE_CARD, { kind: 'keyword', key: 'costGrowth' }));
    assert.ok(EngineBlocks(SAMPLE_CARD, { kind: 'keyword', key: 'unplayable' }));
    assert.equal(FeatureWarningHtml(SAMPLE_CARD, { kind: 'keyword', key: 'exhaust' }), '');
    const chip = FeatureWarningHtml(SAMPLE_CARD, { kind: 'keyword', key: 'wither' });
    assert.match(chip, /class="feature-warn-chip"/);
    assert.match(chip, /wither/);
});
