// Stance matchup grid (§14): grid <-> flat keys round-trip, deep-merge neutralisation on uncheck,
// and MatchupGridRenderer DOM interaction. Stance roles come from config, never literals.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
    ApplyMatchupCell,
    GridStances,
    MatchupPairKey,
    ReadMatchupCell,
} from '../src/model/stanceMatchupGrid.js';
import {
    IsNoEffect,
    TriangleActionEffect,
    TriangleOutcome,
} from '../src/model/stanceTriangle.js';
import { MatchupGridRenderer } from '../tools/score-studio/contentEditor/formKit/matchupGrid.js';
import { withKitDom } from './helpers/dom.mjs';

const DEFAULTS = JSON.parse(readFileSync(
    new URL('../engine/modules/stances/defaults.json', import.meta.url),
    'utf8',
));
const FIELDS = JSON.parse(readFileSync(
    new URL('../engine/modules/stances/fields.json', import.meta.url),
    'utf8',
));
const EDITOR_UI = JSON.parse(readFileSync(
    new URL('../tools/score-studio/contentEditor/contentEditorUi.json', import.meta.url),
    'utf8',
));
const STATUSES = JSON.parse(readFileSync(
    new URL('../content/source/statuses.json', import.meta.url),
    'utf8',
));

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

test('stances/fields.json declares the matchupGrid control', () =>
{
    const field = FIELDS.fields.find((item) => item.control === 'matchupGrid');
    assert.ok(field, 'matchupGrid field declared');
    assert.equal(field.type, 'matchupGrid');
    assert.equal(field.path, 'triangle');
    assert.deepEqual(field.bonusTypes, [
        'multiplier',
        'flat',
        'stacks',
    ]);
});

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
        .filter((entry) => entry.kind === 'tag')
        .map((entry) => entry.id);
    for (const tagId of tagIds)
    {
        assert.equal(ids.includes(tagId), false);
    }
});

test('grid cell writes flat winner>loser keys and round-trips through TriangleOutcome', () =>
{
    const base = structuredClone(DEFAULTS.triangle);
    const cast = castFromDefaults();
    const statusId = Object.keys(STATUSES.statuses || STATUSES)[0];
    const key = MatchupPairKey(cast.breaker, cast.guard);
    const updated = ApplyMatchupCell(
        base,
        cast.breaker,
        cast.guard,
        {
            beats: true,
            bonusType: 'flat',
            bonusAmount: 4,
            bonusStatus: '',
            hasPenalty: true,
            penaltyType: 'stacks',
            penaltyAmount: 2,
            penaltyStatus: statusId,
        },
        base,
    );
    assert.equal(updated.outcomes.bonusType[key], 'flat');
    assert.equal(updated.outcomes.bonusAmount[key], 4);
    assert.equal(updated.outcomes.penaltyType[key], 'stacks');
    assert.equal(updated.outcomes.penaltyAmount[key], 2);
    assert.equal(updated.outcomes.penaltyStatus[key], statusId);
    const readBack = ReadMatchupCell(updated, cast.breaker, cast.guard, base);
    assert.equal(readBack.beats, true);
    assert.equal(readBack.bonusType, 'flat');
    assert.equal(readBack.bonusAmount, 4);
    assert.equal(readBack.hasPenalty, true);
    assert.equal(readBack.penaltyType, 'stacks');
    assert.equal(readBack.penaltyAmount, 2);
    assert.equal(readBack.penaltyStatus, statusId);
    const outcome = TriangleOutcome(updated, cast.breaker, cast.guard);
    assert.equal(outcome.bonus.type, 'flat');
    assert.equal(outcome.bonus.amount, 4);
    assert.equal(outcome.penalty.type, 'stacks');
    assert.equal(outcome.penalty.amount, 2);
    assert.equal(outcome.penalty.status, statusId);
    assert.equal(TriangleActionEffect(updated, cast.breaker, cast.guard).flat, 4);
    assert.deepEqual(TriangleActionEffect(updated, cast.guard, cast.breaker).stacks, {
        status: statusId,
        amount: 2,
    });
});

test('unchecking a base-bundle pair yields a neutral outcome even after deep-merge', () =>
{
    const base = structuredClone(DEFAULTS.triangle);
    const cast = castFromDefaults();
    const key = MatchupPairKey(cast.breaker, cast.guard);
    base.outcomes = {
        bonusType: { [key]: 'flat' },
        bonusAmount: { [key]: 5 },
        penaltyType: { [key]: 'flat' },
        penaltyAmount: { [key]: -2 },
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
    assert.equal(merged.outcomes.bonusAmount[key], 1);
    assert.equal(merged.outcomes.penaltyAmount[key], 0);
});

test('MatchupGridRenderer renders diagonal disabled cells and edits beats, bonus, and loser', () =>
{
    withKitDom((dom) =>
    {
        const field = FIELDS.fields.find((item) => item.control === 'matchupGrid');
        const cast = castFromDefaults();
        const pairKey = MatchupPairKey(cast.breaker, cast.guard);
        const renderer = new MatchupGridRenderer(EDITOR_UI, {});
        let current = structuredClone(DEFAULTS.triangle);
        let refreshes = 0;
        const statusId = Object.keys(STATUSES.statuses || STATUSES)[0];
        const context = {
            kit: EDITOR_UI.formKit,
            options: () => [statusId],
            root: () => DEFAULTS,
            onChange: (next) =>
            {
                current = next;
            },
            refresh: () =>
            {
                refreshes += 1;
            },
        };
        const host = dom.document.createElement('div');
        const render = () =>
        {
            host.replaceChildren(renderer.Control(field, current, context));
        };
        render();
        const stances = GridStances(current, DEFAULTS.triangle);
        assert.equal(host.querySelectorAll('.ce-matchup-diagonal').length, stances.length);
        const typeSelect = host.querySelector(`[data-matchup-bonus-type="${pairKey}"]`);
        assert.ok(typeSelect);
        typeSelect.value = 'flat';
        typeSelect.dispatchEvent(new Event('change'));
        render();
        const amountInput = host.querySelector(`[data-matchup-bonus-amount="${pairKey}"]`);
        amountInput.value = '6';
        amountInput.dispatchEvent(new Event('change'));
        render();
        const loserToggle = host.querySelector(`[data-matchup-loser-toggle="${pairKey}"]`);
        loserToggle.click();
        render();
        assert.ok(host.querySelector(`[data-matchup-penalty-type="${pairKey}"]`));
        assert.equal(current.outcomes.bonusType[pairKey], 'flat');
        assert.equal(current.outcomes.bonusAmount[pairKey], 6);
        assert.ok(refreshes >= 3);
        const beatsBox = host.querySelector(`[data-matchup-beats="${pairKey}"]`);
        beatsBox.checked = false;
        beatsBox.dispatchEvent(new Event('change'));
        assert.equal(TriangleOutcome(current, cast.breaker, cast.guard), null);
    });
});
