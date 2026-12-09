// Stance matchup grid: grid <-> flat keys round-trip and deep-merge neutralisation on uncheck.
// Stance roles come from the shipped stance rules, never from literals.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
    ApplyMatchupCell,
    DefaultMatchupCell,
    GridStances,
    MatchupPairKey,
    ReadMatchupCell,
} from '../src/model/stanceMatchupGrid.js';
import {
    EFFECT_FLAT,
    EFFECT_MULTIPLIER,
    EFFECT_STACKS,
    IsNoEffect,
    NEUTRAL_AMOUNT,
    TriangleActionEffect,
    TriangleOutcome,
} from '../src/model/stanceTriangle.js';

const TEXT_ENCODING = 'utf8';
const KIND_TAG = 'tag';
const FLAT_BONUS_AMOUNT = 4;
const STACK_PENALTY_AMOUNT = 2;
const BASE_FLAT_BONUS = 5;
const BASE_FLAT_PENALTY = -2;

function readJson(path)
{
    return JSON.parse(readFileSync(
        new URL(path, import.meta.url),
        TEXT_ENCODING,
    ));
}

const DEFAULTS = readJson('../engine/modules/stances/defaults.json');
const STATUSES = readJson('../content/source/statuses.json');
const STATUS_ID = Object.keys(STATUSES.statuses || STATUSES)[0];

function castFromDefaults()
{
    const triangle = DEFAULTS.triangle;
    const guard = triangle.blockBonus.stances[0];
    const breaker = Object.keys(triangle.beats)
        .find((stance) => triangle.beats[stance].includes(guard));
    return {
        guard,
        hitter: triangle.beats[guard][0],
        breaker,
        idle: triangle.neutral[0],
    };
}

function deepMerge(base, patch)
{
    if (!patch || typeof patch !== 'object' || Array.isArray(patch))
    {
        return structuredClone(patch ?? base);
    }
    const merged = structuredClone(base && typeof base === 'object'
        ? base
        : {});
    for (const [key, value] of Object.entries(patch))
    {
        merged[key] = value && typeof value === 'object' && !Array.isArray(value)
            ? deepMerge(merged[key], value)
            : structuredClone(value);
    }
    return merged;
}

test('GridStances lists only enabled stance entries (no tags, no disabled)', () =>
{
    const triangle = structuredClone(DEFAULTS.triangle);
    const cast = castFromDefaults();
    const disabled = triangle.stances.find((entry) => entry.id === cast.idle);
    disabled.enabled = false;
    const ids = GridStances(triangle).map((entry) => entry.id);
    assert.equal(ids.includes(cast.guard), true);
    assert.equal(ids.includes(cast.breaker), true);
    assert.equal(ids.includes(cast.hitter), true);
    assert.equal(ids.includes(cast.idle), false);
    const tagIds = triangle.stances
        .filter((entry) => entry.kind === KIND_TAG)
        .map((entry) => entry.id);
    for (const tagId of tagIds)
    {
        assert.equal(ids.includes(tagId), false);
    }
});

test('a new cell takes the triangle winner multiplier, never a literal', () =>
{
    const triangle = structuredClone(DEFAULTS.triangle);
    assert.equal(DefaultMatchupCell(triangle).bonusAmount, triangle.winnerMultiplier);
    const bare = {};
    assert.equal(DefaultMatchupCell(bare, triangle).bonusAmount, triangle.winnerMultiplier);
    assert.equal(DefaultMatchupCell(bare).bonusAmount, NEUTRAL_AMOUNT[EFFECT_MULTIPLIER]);
});

test('grid cell writes flat winner>loser keys and round-trips through TriangleOutcome', () =>
{
    const base = structuredClone(DEFAULTS.triangle);
    const cast = castFromDefaults();
    const key = MatchupPairKey(cast.breaker, cast.guard);
    const updated = ApplyMatchupCell(
        base,
        cast.breaker,
        cast.guard,
        {
            beats: true,
            bonusType: EFFECT_FLAT,
            bonusAmount: FLAT_BONUS_AMOUNT,
            bonusStatus: '',
            hasPenalty: true,
            penaltyType: EFFECT_STACKS,
            penaltyAmount: STACK_PENALTY_AMOUNT,
            penaltyStatus: STATUS_ID,
        },
        base,
    );
    assert.equal(updated.outcomes.bonusType[key], EFFECT_FLAT);
    assert.equal(updated.outcomes.bonusAmount[key], FLAT_BONUS_AMOUNT);
    assert.equal(updated.outcomes.penaltyType[key], EFFECT_STACKS);
    assert.equal(updated.outcomes.penaltyAmount[key], STACK_PENALTY_AMOUNT);
    assert.equal(updated.outcomes.penaltyStatus[key], STATUS_ID);
    const readBack = ReadMatchupCell(updated, cast.breaker, cast.guard, base);
    assert.equal(readBack.beats, true);
    assert.equal(readBack.bonusType, EFFECT_FLAT);
    assert.equal(readBack.bonusAmount, FLAT_BONUS_AMOUNT);
    assert.equal(readBack.hasPenalty, true);
    assert.equal(readBack.penaltyType, EFFECT_STACKS);
    assert.equal(readBack.penaltyAmount, STACK_PENALTY_AMOUNT);
    assert.equal(readBack.penaltyStatus, STATUS_ID);
    const outcome = TriangleOutcome(updated, cast.breaker, cast.guard);
    assert.equal(outcome.bonus.type, EFFECT_FLAT);
    assert.equal(outcome.bonus.amount, FLAT_BONUS_AMOUNT);
    assert.equal(outcome.penalty.type, EFFECT_STACKS);
    assert.equal(outcome.penalty.amount, STACK_PENALTY_AMOUNT);
    assert.equal(outcome.penalty.status, STATUS_ID);
    assert.equal(TriangleActionEffect(updated, cast.breaker, cast.guard).flat, FLAT_BONUS_AMOUNT);
    assert.deepEqual(TriangleActionEffect(updated, cast.guard, cast.breaker).stacks, {
        status: STATUS_ID,
        amount: STACK_PENALTY_AMOUNT,
    });
});

test('the grid writes the same stances list the stance rules picker edits', () =>
{
    const base = structuredClone(DEFAULTS.triangle);
    const cast = castFromDefaults();
    const checked = ApplyMatchupCell(
        base,
        cast.guard,
        cast.breaker,
        {
            ...DefaultMatchupCell(base),
            beats: true,
        },
        base,
    );
    const winnerEntry = checked.stances.find((entry) => entry.id === cast.guard);
    assert.equal(winnerEntry.beats.includes(cast.breaker), true);
    assert.equal(checked.beats[cast.guard].includes(cast.breaker), true);
    assert.equal(checked.stances.length, base.stances.length);
});

test('checking a cell clears neutral on both stances', () =>
{
    const base = structuredClone(DEFAULTS.triangle);
    const cast = castFromDefaults();
    const checked = ApplyMatchupCell(
        base,
        cast.idle,
        cast.guard,
        {
            ...DefaultMatchupCell(base),
            beats: true,
        },
        base,
    );
    const idleEntry = checked.stances.find((entry) => entry.id === cast.idle);
    assert.equal(Boolean(idleEntry.neutral), false);
    assert.equal(checked.neutral.includes(cast.idle), false);
});

test('unchecking a base-bundle pair yields a neutral outcome even after deep-merge', () =>
{
    const base = structuredClone(DEFAULTS.triangle);
    const cast = castFromDefaults();
    const key = MatchupPairKey(cast.breaker, cast.guard);
    base.outcomes = {
        bonusType: { [key]: EFFECT_FLAT },
        bonusAmount: { [key]: BASE_FLAT_BONUS },
        penaltyType: { [key]: EFFECT_FLAT },
        penaltyAmount: { [key]: BASE_FLAT_PENALTY },
    };
    const draft = ApplyMatchupCell(
        {},
        cast.breaker,
        cast.guard,
        { beats: false },
        base,
    );
    const merged = deepMerge(base, draft);
    assert.equal(TriangleOutcome(merged, cast.breaker, cast.guard), null);
    assert.equal(IsNoEffect(TriangleActionEffect(merged, cast.breaker, cast.guard)), true);
    assert.equal(IsNoEffect(TriangleActionEffect(merged, cast.guard, cast.breaker)), true);
    assert.equal(merged.outcomes.bonusAmount[key], NEUTRAL_AMOUNT[EFFECT_MULTIPLIER]);
    assert.equal(merged.outcomes.penaltyAmount[key], NEUTRAL_AMOUNT[EFFECT_FLAT]);
});
