import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hasImmediateHostileDamage, hasImmediateCombatImpact } from '../tools/click-impact-card.mjs';
import { contentBundle } from '../src/content/index.js';
import { applyCombatExpansionCard } from '../src/content/combatExpansionCards.js';
import { createRegistries, resolveCard } from '../src/model/registries.js';

const registries = createRegistries(contentBundle);
const { clickImpactCases } = JSON.parse(
    readFileSync(new URL('./fixtures/studio-test-cases.json', import.meta.url), 'utf8'),
);
const resolvedCards = contentBundle.cards.map((entry) =>
    resolveCard(registries, { cardId: entry.id, upgraded: false }));

function findRealCard(predicate, label)
{
    const match = resolvedCards.find(predicate);
    assert.ok(match, `expected a real shipped card for ${label}`);
    return match;
}

test('latency sample candidates use immediate hostile payload rather than Attack card class', () =>
{
    const counterAttack = findRealCard(
        (entry) => entry.type === 'attack'
            && !hasImmediateHostileDamage(entry)
            && (entry.tags || []).some((tag) => tag.includes('counter')),
        'attack-typed counter card without immediate hostile damage',
    );
    const directAttack = findRealCard(
        (entry) => entry.type === 'attack'
            && (entry.effects || []).some((effect) => effect.op === 'damage' && effect.target === 'enemy'),
        'immediate hostile damage attack',
    );
    const pureBlockSkill = findRealCard(
        (entry) => entry.type === 'skill'
            && (entry.effects || []).length > 0
            && (entry.effects || []).every((effect) => effect.op === 'block' && effect.target === 'self'),
        'pure self-block skill',
    );
    assert.equal(counterAttack.type, 'attack', 'fixture reproduces the old type-only picker');
    assert.equal(hasImmediateHostileDamage(counterAttack), false, 'Counter reply happens on enemy impact');
    assert.equal(hasImmediateHostileDamage(directAttack), true);
    assert.equal(hasImmediateHostileDamage(pureBlockSkill), false);
    assert.equal(hasImmediateHostileDamage(null), false);
});

test('hostile area/random payloads qualify, while self and non-damage effects do not', () =>
{
    for (const target of clickImpactCases.hostileTargets)
    {
        const synthetic = {
            effects: [{ ...clickImpactCases.damageEffect, target }],
        };
        assert.equal(hasImmediateHostileDamage(synthetic), true);
        assert.equal(hasImmediateHostileDamage(synthetic, { targeted: true }), target === 'enemy');
    }
    assert.equal(hasImmediateHostileDamage(clickImpactCases.nonHostileDamageCard), false);
    assert.equal(hasImmediateHostileDamage(clickImpactCases.nonDamageHostileImpactCard), false);
});

test('expanded counter-block cards sample immediate protection, never deferred Counter reply', () =>
{
    const expandedCandidate = resolvedCards
        .map((entry) => applyCombatExpansionCard(entry))
        .find((entry) => !hasImmediateHostileDamage(entry)
            && (entry.effects || []).some((effect) => effect.op === 'block' && effect.target === 'self')
            && (entry.effects || []).some((effect) => effect.op !== 'block'));
    assert.ok(expandedCandidate, 'expected a real card with immediate block and a secondary effect');
    assert.equal(hasImmediateHostileDamage(expandedCandidate), false);
    assert.equal(hasImmediateCombatImpact(expandedCandidate), true);
    const replyOnly = {
        ...expandedCandidate,
        effects: expandedCandidate.effects.filter((effect) => effect.op !== 'block'),
    };
    assert.equal(hasImmediateCombatImpact(replyOnly), false);
    assert.equal(hasImmediateCombatImpact(clickImpactCases.nonDamageHostileImpactCard), true);
    const pureBlockSkill = findRealCard(
        (entry) => entry.type === 'skill'
            && (entry.effects || []).some((effect) => effect.op === 'block' && effect.target === 'self'),
        'ordinary immediate protection card',
    );
    assert.equal(
        hasImmediateCombatImpact(pureBlockSkill),
        true,
        'ordinary immediate protection is a real contact sample (it draws no number: floater policy, 2026-11-07)',
    );
});
