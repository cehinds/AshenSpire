// The Score Breakdown lists every contribution once: an all-enemies card's multiplier is its own
// part, the parts add up to Raw, and the scorer's raw and CP do not change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { scoring } from '../src/content/generated/scoring.js';
import { CombatPower, Rnd, ScoreCard } from '../src/model/combatPower.js';
import { MemoryStorage } from './helpers/studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= { search: '' };
await import('../tools/score-studio/studio/scoringControls.js');
const { CardDefToFace } = await import('../tools/score-studio/studio/cardModel.js');
const { AreaPartKey, PartsWithAreaSplit } = await import(
    '../tools/score-studio/studio/scorePartsSplit.js'
);

const FIXTURE_PATH = fileURLToPath(new URL('./fixtures/studio-score-parts-split.json', import.meta.url));
const ROOT_PATH = fileURLToPath(new URL('../', import.meta.url));
const TEXT_ENCODING = 'utf8';
const Case = JSON.parse(readFileSync(FIXTURE_PATH, TEXT_ENCODING));
const packCards = JSON.parse(readFileSync(ROOT_PATH + Case.cardsFile, TEXT_ENCODING));

const isSweep = card => card.effects?.some(effect =>
    effect.op === Case.damageOp && effect.target === Case.areaTarget);

function sumOf(parts)
{
    return Object.values(parts).reduce((total, value) => total + value, 0);
}

function scoredCard(card)
{
    const face = CardDefToFace(card, scoring);
    return {
        ...ScoreCard(face, scoring),
        face,
    };
}

test('every core card: the shown parts add up to the scorer raw, and CP is the scorer CP', () =>
{
    let areaCards = 0;
    for (const card of packCards)
    {
        const scored = scoredCard(card);
        const shown = PartsWithAreaSplit(scored, scoring);
        assert.ok(Math.abs(sumOf(shown) - sumOf(scored.parts)) < Case.tolerance, card.id);
        assert.equal(Rnd(sumOf(shown)), scored.raw, `${card.id} raw`);
        assert.equal(
            CombatPower(scored.raw, card.rarity, scoring),
            CombatPower(Rnd(sumOf(shown)), card.rarity, scoring),
            `${card.id} CP`,
        );
        areaCards += Object.hasOwn(shown, AreaPartKey)
            ? 1
            : 0;
    }
    assert.ok(areaCards > 0, 'at least one core card has an All enemies part');
});

test('an all-enemies card keeps no enemy count inside its damage part', () =>
{
    const scored = scoredCard(packCards.find(isSweep));
    const shown = PartsWithAreaSplit(scored, scoring);
    assert.ok(shown[AreaPartKey] > 0, 'the multiplier is a part of its own');
    assert.ok(shown.damage < scored.parts.damage, 'damage is scored against one enemy');
});
