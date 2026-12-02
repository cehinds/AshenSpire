// A cost weighs `weight` points per `per` units; any weight row may carry `enabled: false`.
// Shipped defaults must leave every core card's raw, parts and CP unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    BaseFace,
    CombatPower,
    Rnd,
    ScoreCard,
} from '../src/model/combatPower.js';
import { scoring as shippedScoring } from '../src/content/generated/scoring.js';
import { scoringContract } from './helpers/scoring-contract.mjs';
import { ReadTestFixture } from './helpers/test-fixture.mjs';

const fixture = ReadTestFixture('scoring-cost-per.json');
const COSTS = 'costs';
const ACTION = 'action';

function faceWith(extra = {})
{
    return {
        ...BaseFace(),
        ...fixture.face,
        ...extra,
    };
}

function contractWith(
    section,
    key,
    entry,
)
{
    const scoring = scoringContract();
    scoring[COSTS][ACTION] = { ...fixture.actionRow };
    scoring[section][key] = {
        ...scoring[section][key],
        ...entry,
    };
    return scoring;
}

test('a cost scores weight x units / per', () =>
{
    for (const row of fixture.perCases)
    {
        const scoring = contractWith(
            COSTS,
            row.cost,
            { weight: row.weight, per: row.per },
        );
        assert.equal(
            ScoreCard(faceWith(), scoring).parts[row.part],
            row.expectedPart,
            row.cost,
        );
    }
});

test('a missing or non-positive per falls back to per 1', () =>
{
    const withPer = contractWith(
        COSTS,
        'sp',
        { per: 1 },
    );
    const without = contractWith(
        COSTS,
        'sp',
        {},
    );
    const zeroPer = contractWith(
        COSTS,
        'sp',
        { per: 0 },
    );
    assert.deepEqual(ScoreCard(faceWith(), withPer), ScoreCard(faceWith(), without));
    assert.deepEqual(ScoreCard(faceWith(), withPer), ScoreCard(faceWith(), zeroPer));
});

test('a fractional ratio keeps its fraction in the part and rounds once in the total', () =>
{
    const row = fixture.fractionCase;
    const scoring = contractWith(
        COSTS,
        row.cost,
        { weight: row.weight, per: row.per },
    );
    const face = faceWith({
        sp: row.sp,
        mp: 0,
        action: 0,
    });
    const scored = ScoreCard(face, scoring);
    assert.equal(scored.parts[row.part], row.expectedPart);
    assert.equal(scored.raw, Rnd(row.expectedPart));
});

test('enabled false drops that row and nothing else, including formula statuses', () =>
{
    for (const row of fixture.switchCases)
    {
        const face = faceWith(row.face);
        const on = ScoreCard(
            face,
            contractWith(
                row.section,
                row.key,
                { enabled: true },
            ),
        );
        const off = ScoreCard(
            face,
            contractWith(
                row.section,
                row.key,
                { enabled: false },
            ),
        );
        assert.ok(on.parts[row.part], `${row.key} scores while on`);
        assert.equal(
            off.parts[row.part],
            undefined,
            `${row.key} scores nothing while off`,
        );
        const others = Object.keys(on.parts).filter((part) => part !== row.part);
        for (const part of others)
        {
            assert.equal(
                off.parts[part],
                on.parts[part],
                `${row.key} off leaves ${part}`,
            );
        }
    }
    const burnFace = faceWith({
        statuses: [
            [
                'burn',
                2,
                'enemy',
            ],
        ],
    });
    const burnOff = ScoreCard(
        burnFace,
        contractWith(
            'statuses',
            'burn',
            { enabled: false },
        ),
    );
    assert.equal(burnOff.parts.burn, undefined);
});

test('shipped defaults: every core card scores the same with per and enabled left out', async () =>
{
    const { measureCards } = await import('../tools/combat-power-report.mjs');
    const stripped = structuredClone(shippedScoring);
    for (const row of Object.values(stripped[COSTS]))
    {
        delete row.per;
        delete row.enabled;
    }
    const faces = measureCards();
    assert.ok(Object.keys(faces).length > 0);
    for (const [id, face] of Object.entries(faces))
    {
        assert.deepEqual(
            ScoreCard(face, shippedScoring),
            ScoreCard(face, stripped),
            id,
        );
    }
});

test('ACTION on or off changes no core card (no card carries an action cost)', async () =>
{
    const { measureCards } = await import('../tools/combat-power-report.mjs');
    const on = structuredClone(shippedScoring);
    const off = structuredClone(shippedScoring);
    on[COSTS][ACTION].enabled = true;
    off[COSTS][ACTION].enabled = false;
    for (const [id, face] of Object.entries(measureCards()))
    {
        const scoredOn = ScoreCard(face, on);
        const scoredOff = ScoreCard(face, off);
        assert.deepEqual(
            scoredOff,
            scoredOn,
            id,
        );
        assert.equal(
            CombatPower(
                scoredOff.raw,
                face.rarity,
                off,
            ),
            CombatPower(
                scoredOn.raw,
                face.rarity,
                on,
            ),
            id,
        );
    }
});
