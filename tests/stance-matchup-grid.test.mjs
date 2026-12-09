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
import { MatchupGridRenderer } from '../tools/score-studio/contentEditor/formKit/matchupGrid.js';
import { withKitDom } from './helpers/dom.mjs';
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
const EDITED_AMOUNT = 6;
const MATCHUP_FIELD_CONTROL = 'matchupGrid';

function readJson(path)
{
    return JSON.parse(readFileSync(
        new URL(path, import.meta.url),
        TEXT_ENCODING,
    ));
}

const FIELDS = readJson('../engine/modules/stances/fields.json');
const EDITOR_UI = readJson('../tools/score-studio/contentEditor/contentEditorUi.json');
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

test('partly filled outcome rows read with the same defaults the engine uses', () =>
{
    const cast = castFromDefaults();
    const key = MatchupPairKey(cast.breaker, cast.guard);
    const partialRows = [
        { penaltyAmount: { [key]: EDITED_AMOUNT } },
        { penaltyType: { [key]: EFFECT_MULTIPLIER } },
        { bonusType: { [key]: EFFECT_FLAT } },
        { bonusAmount: { [key]: EDITED_AMOUNT } },
    ];
    for (const outcomes of partialRows)
    {
        const triangle = {
            ...structuredClone(DEFAULTS.triangle),
            outcomes,
        };
        const cell = ReadMatchupCell(triangle, cast.breaker, cast.guard, null);
        const engine = TriangleOutcome(triangle, cast.breaker, cast.guard);
        assert.equal(cell.bonusType, engine.bonus.type);
        assert.equal(cell.bonusAmount, engine.bonus.amount);
        if (engine.penalty)
        {
            assert.equal(cell.penaltyType, engine.penalty.type);
            assert.equal(cell.penaltyAmount, engine.penalty.amount);
        }
    }
});

test('turning off an inherited stacks penalty keeps it off', () =>
{
    const cast = castFromDefaults();
    const key = MatchupPairKey(cast.breaker, cast.guard);
    const base = {
        ...structuredClone(DEFAULTS.triangle),
        outcomes: {
            penaltyType: { [key]: EFFECT_STACKS },
            penaltyAmount: { [key]: STACK_PENALTY_AMOUNT },
            penaltyStatus: { [key]: STATUS_ID },
        },
    };
    const before = ReadMatchupCell(base, cast.breaker, cast.guard, base);
    assert.equal(before.hasPenalty, true);
    const edited = ApplyMatchupCell(
        {},
        cast.breaker,
        cast.guard,
        {
            ...before,
            hasPenalty: false,
        },
        base,
    );
    assert.equal(edited.outcomes.penaltyStatus[key], '');
    const merged = {
        ...base,
        ...edited,
        outcomes: {
            penaltyType: {
                ...base.outcomes.penaltyType,
                ...edited.outcomes.penaltyType,
            },
            penaltyAmount: {
                ...base.outcomes.penaltyAmount,
                ...edited.outcomes.penaltyAmount,
            },
            penaltyStatus: {
                ...base.outcomes.penaltyStatus,
                ...edited.outcomes.penaltyStatus,
            },
        },
    };
    assert.equal(ReadMatchupCell(edited, cast.breaker, cast.guard, base).hasPenalty, false);
    assert.equal(ReadMatchupCell(merged, cast.breaker, cast.guard, base).hasPenalty, false);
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

function matchupField()
{
    return FIELDS.fields.find((item) => item.control === MATCHUP_FIELD_CONTROL);
}

test('stances/fields.json declares one matchupGrid field and no flat outcomes map', () =>
{
    const field = matchupField();
    assert.ok(field, 'matchupGrid field declared');
    assert.equal(field.type, MATCHUP_FIELD_CONTROL);
    assert.equal(field.path, 'triangle');
    assert.deepEqual(field.bonusTypes, [
        EFFECT_MULTIPLIER,
        EFFECT_FLAT,
        EFFECT_STACKS,
    ]);
    const flatMaps = FIELDS.fields.filter((item) => item.path.startsWith('triangle.outcomes.'));
    assert.deepEqual(flatMaps, []);
});

test('MatchupGridRenderer renders disabled diagonal cells and edits beats, bonus and loser', () =>
{
    withKitDom((dom) =>
    {
        const field = matchupField();
        const cast = castFromDefaults();
        const pairKey = MatchupPairKey(cast.breaker, cast.guard);
        const renderer = new MatchupGridRenderer(EDITOR_UI, {});
        let current = structuredClone(DEFAULTS.triangle);
        const context = {
            kit: EDITOR_UI.formKit,
            options: () => [STATUS_ID],
            root: () => DEFAULTS,
            onChange: (next) =>
            {
                current = next;
            },
            refresh: () => {},
        };
        const host = dom.document.createElement('div');
        const render = () =>
        {
            host.replaceChildren(renderer.Control(field, current, context));
        };
        const change = (selector, value) =>
        {
            const control = host.querySelector(selector);
            assert.ok(control, selector);
            control.value = value;
            control.dispatchEvent(new Event('change'));
            render();
        };
        render();
        const stances = GridStances(current, DEFAULTS.triangle);
        const { diagonal } = EDITOR_UI.formKit.matchupGrid.classes;
        assert.equal(host.querySelectorAll(`.${diagonal}`).length, stances.length);
        change(`[data-matchup-bonus-type="${pairKey}"]`, EFFECT_FLAT);
        change(`[data-matchup-bonus-amount="${pairKey}"]`, String(EDITED_AMOUNT));
        host.querySelector(`[data-matchup-loser-toggle="${pairKey}"]`).click();
        render();
        assert.ok(host.querySelector(`[data-matchup-penalty-type="${pairKey}"]`));
        assert.equal(current.outcomes.bonusType[pairKey], EFFECT_FLAT);
        assert.equal(current.outcomes.bonusAmount[pairKey], EDITED_AMOUNT);
        const beatsBox = host.querySelector(`[data-matchup-beats="${pairKey}"]`);
        beatsBox.checked = false;
        beatsBox.dispatchEvent(new Event('change'));
        assert.equal(TriangleOutcome(current, cast.breaker, cast.guard), null);
    });
});
