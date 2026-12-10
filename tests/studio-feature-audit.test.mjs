// Unit tests for Score Studio's feature audit model and live Game Rules manifest overrides.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    ApplyStudioAutoStrip,
    ApplyStudioDelete,
    ApplyStudioQuarantine,
    BuildStudioFeatureManifest,
    NonOperationalEntries,
    PostStripReplaceableCards,
    RunStudioFeatureAudit,
} from '../tools/score-studio/studio/featureAuditModel.js';
import { ApplyFeatureReplacement } from '../src/model/featureReconciler.js';

test('BuildStudioFeatureManifest reads live gameContent overrides for modules and attributes', () =>
{
    const manifest = BuildStudioFeatureManifest({
        gameContent: {
            'games/custom/game.json': JSON.stringify({
                systemModules: { poise: false },
            }),
            'games/ashenspire/content/attributes.json': JSON.stringify([
                { id: 'might' },
                { id: 'agility' },
            ]),
        },
    });
    assert.equal(manifest.activeOps.has('poiseDamage'), false);
    assert.equal(manifest.activeAttributes.has('might'), true);
    assert.equal(manifest.activeAttributes.has('mind'), false);
});

test('ApplyStudioAutoStrip skips non-operational entries and records _strippedFeatures', () =>
{
    const manifest = BuildStudioFeatureManifest({
        systemModules: { poise: false },
    });
    const cards = [
        {
            id: 'test.mixed',
            name: 'Mixed Test',
            effects: [
                { op: 'damage', target: 'enemy', amount: 6 },
                { op: 'poiseDamage', target: 'enemy', amount: 4 },
            ],
        },
        {
            id: 'test.only_poise',
            name: 'Only Poise',
            effects: [
                { op: 'poiseDamage', target: 'enemy', amount: 8 },
            ],
        },
    ];
    const items = [
        {
            key: 'weapon:test_blade',
            id: 'test_blade',
            name: 'Test Blade',
            raw: {
                id: 'test_blade',
                triggers: [{ on: 'onPlay', do: [{ op: 'poiseDamage', amount: 5 }] }],
            },
        },
    ];
    const audit = RunStudioFeatureAudit(cards, items, manifest);
    assert.equal(audit.strippableCount, 1);
    assert.equal(audit.activeNonOperational, 2);

    const stripped = ApplyStudioAutoStrip(cards, items, audit);
    assert.equal(stripped.changedCards, 1);
    assert.equal(stripped.changedItems, 0);
    // Operational mixed card gets stripped and keeps _strippedFeatures for post-strip replace.
    assert.equal(stripped.cards[0].effects.length, 1);
    assert.equal(PostStripReplaceableCards(stripped.cards).length, 1);
    // Non-operational card is untouched so it remains visible for Replace/Quarantine/Delete.
    assert.equal(stripped.cards[1].effects.length, 1);
});

test('Quarantine and Delete target items by item.key and skip already-disabled entries', () =>
{
    const cards = [{ id: 'c1', name: 'C1', effects: [{ op: 'poiseDamage', amount: 5 }] }];
    const items = [
        { key: 'weapon:shared', id: 'shared', name: 'Sword', raw: { id: 'shared' } },
        { key: 'relic:shared', id: 'shared', name: 'Charm', raw: { id: 'shared' } },
    ];
    const q1 = ApplyStudioQuarantine(cards, items, ['weapon:shared'], 'item');
    assert.equal(q1.count, 1);
    assert.equal(q1.items[0].disabled, true);
    assert.equal(q1.items[1].disabled, undefined);

    const q2 = ApplyStudioQuarantine(q1.cards, q1.items, ['weapon:shared'], 'item');
    assert.equal(q2.count, 0);

    const del = ApplyStudioDelete(q2.cards, q2.items, ['weapon:shared'], 'item');
    assert.equal(del.count, 1);
    assert.equal(del.items.length, 1);
    assert.equal(del.items[0].key, 'relic:shared');
});

test('ApplyFeatureReplacement matches removed stance effects cleanly', () =>
{
    const card = {
        id: 'test.stance_card',
        name: 'Stance Test',
        effects: [{ op: 'enterStance', stance: 'obsoleteStance' }],
    };
    const res = ApplyFeatureReplacement(
        card,
        { kind: 'stance', id: 'obsoleteStance' },
        { kind: 'op', id: 'gainBlock', rawAmount: 4, scaledAmount: 4 },
        { matchPowerScore: true },
    );
    assert.equal(res.changed, true);
    assert.equal(res.card.effects.length, 1);
    assert.equal(res.card.effects[0].op, 'gainBlock');
});

test('NonOperationalEntries returns both non-operational cards and items', () =>
{
    const manifest = BuildStudioFeatureManifest({ systemModules: { poise: false } });
    const audit = RunStudioFeatureAudit(
        [{ id: 'c1', name: 'C1', effects: [{ op: 'poiseDamage', amount: 5 }] }],
        [{ key: 'relic:r1', id: 'r1', name: 'R1', raw: { id: 'r1', disabled: true } }],
        manifest,
    );
    const nonOp = NonOperationalEntries(audit);
    assert.equal(nonOp.cards.length, 1);
    assert.equal(nonOp.items.length, 1);
    assert.equal(audit.activeNonOperational, 1);
});
