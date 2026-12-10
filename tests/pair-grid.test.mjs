// Pair grid and its stance matchup adapter. Cases come from tests/fixtures/pair-grid-cases.json
// and the shipped stance rules; each test states a property over every pair, side and type.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeGameSettings, validateGameSchema } from '../engine/kernel/gameConfig.js';
import DEFAULTS from '../games/ashenspire/modules/stances/defaults.json' with { type: 'json' };
import FIELDS from '../games/ashenspire/modules/stances/fields.json' with { type: 'json' };
import SCHEMA from '../games/ashenspire/modules/stances/settings.schema.json' with { type: 'json' };
import STATUSES from '../games/ashenspire/content/statuses.json' with { type: 'json' };
import { StanceListEngineKeys } from '../src/model/stanceList.js';
import {
    ApplyMatchupCell,
    DefaultMatchupCell,
    GridStances,
    MatchupPairKey,
    ReadMatchupCell,
} from '../src/model/stanceMatchupGrid.js';
import {
    BONUS_SIDE,
    EFFECT_MULTIPLIER,
    EFFECT_STACKS,
    IsNoEffect,
    NEUTRAL_AMOUNT,
    OutcomeSideKeys,
    PENALTY_SIDE,
    TriangleActionEffect,
    TriangleOutcome,
} from '../src/model/stanceTriangle.js';
import { FillTemplate } from '../src/model/textTemplate.js';
import EDITOR_UI
    from '../tools/score-studio/contentEditor/contentEditorUi.json' with { type: 'json' };
import { PairGridRenderer } from '../tools/score-studio/contentEditor/formKit/pairGrid.js';
import {
    ResolvePairGridAdapter,
} from '../tools/score-studio/contentEditor/formKit/pairGridAdapters.js';
import { DomEvent, DomTag } from '../tools/score-studio/studio/kit/dom.js';
import CASES from './fixtures/pair-grid-cases.json' with { type: 'json' };
import { withKitDom } from './helpers/dom.mjs';

const SIDES = [BONUS_SIDE, PENALTY_SIDE];
const { names, parts, selectors, titles } = CASES;
const KIND_TAG = names.tagKind;
const PAIR_GRID_TYPE = names.fieldType;
const STATUS_ID = Object.keys(STATUSES.statuses || STATUSES)[0];
const FIELD = FIELDS.fields.find((item) => item.type === PAIR_GRID_TYPE);
const ADAPTER = ResolvePairGridAdapter(FIELD.adapter);
const BASE = DEFAULTS.triangle;
const STANCES = GridStances(BASE);
const ACTIVE_STANCES = STANCES.filter((stance) => !stance.neutral);
const GRID_CLASSES = EDITOR_UI.formKit.pairGrid.classes;
const ATTRIBUTES = EDITOR_UI.formKit.pairGrid.attributes;

function isRecord(value)
{
    return value !== null && Object(value) === value && !Array.isArray(value);
}

function deepMerge(base, patch)
{
    if (!isRecord(patch))
    {
        return structuredClone(patch ?? base);
    }
    const merged = structuredClone(isRecord(base)
        ? base
        : {});
    for (const [key, value] of Object.entries(patch))
    {
        merged[key] = isRecord(value)
            ? deepMerge(merged[key], value)
            : structuredClone(value);
    }
    return merged;
}

function orderedPairs(stances)
{
    return stances.flatMap((winner) => stances
        .filter((loser) => loser.id !== winner.id)
        .map((loser) => [winner.id, loser.id]));
}

function statusFor(type)
{
    return type === EFFECT_STACKS
        ? STATUS_ID
        : '';
}

function cellOf(bonusType, penaltyType)
{
    return {
        beats: true,
        bonusType,
        bonusAmount: CASES.amounts[bonusType],
        bonusStatus: statusFor(bonusType),
        hasPenalty: true,
        penaltyType,
        penaltyAmount: CASES.amounts[penaltyType],
        penaltyStatus: statusFor(penaltyType),
    };
}

// A base bundle that already names one side of one pair, as a custom stance pack would.
function baseNaming(side, type, pairKey)
{
    const keys = OutcomeSideKeys(side);
    const outcomes = {
        [keys.type]: { [pairKey]: type },
        [keys.amount]: { [pairKey]: CASES.amounts[type] },
    };
    if (type === EFFECT_STACKS)
    {
        outcomes[keys.status] = { [pairKey]: STATUS_ID };
    }
    return {
        ...structuredClone(BASE),
        outcomes,
    };
}

function sideTypesOf(field)
{
    return field.bonusTypes;
}

test(titles.gridStances, () =>
{
    const triangle = structuredClone(BASE);
    const disabled = triangle.stances.find((entry) => entry.neutral);
    disabled.enabled = false;
    const ids = GridStances(triangle).map((entry) => entry.id);
    assert.equal(ids.includes(disabled.id), false);
    const enabled = triangle.stances.filter((entry) => entry.enabled !== false);
    for (const entry of enabled.filter((item) => item.kind !== KIND_TAG))
    {
        assert.equal(ids.includes(entry.id), true);
    }
    for (const entry of triangle.stances.filter((item) => item.kind === KIND_TAG))
    {
        assert.equal(ids.includes(entry.id), false);
    }
});

test(titles.defaultCell, () =>
{
    assert.equal(DefaultMatchupCell(BASE).bonusAmount, BASE.winnerMultiplier);
    assert.equal(DefaultMatchupCell({}, BASE).bonusAmount, BASE.winnerMultiplier);
    assert.equal(DefaultMatchupCell({}).bonusAmount, NEUTRAL_AMOUNT[EFFECT_MULTIPLIER]);
});

test(titles.roundTrip, () =>
{
    for (const [winner, loser] of orderedPairs(STANCES))
    {
        for (const bonusType of sideTypesOf(FIELD))
        {
            for (const penaltyType of sideTypesOf(FIELD))
            {
                const cell = cellOf(bonusType, penaltyType);
                const updated = ApplyMatchupCell(BASE, winner, loser, cell, BASE);
                assert.deepEqual(ReadMatchupCell(updated, winner, loser, BASE), cell);
                const outcome = TriangleOutcome(updated, winner, loser);
                assert.equal(outcome.bonus.type, bonusType);
                assert.equal(outcome.bonus.amount, cell.bonusAmount);
                assert.equal(outcome.penalty.type, penaltyType);
                assert.equal(outcome.penalty.amount, cell.penaltyAmount);
            }
        }
    }
});

test(titles.partialRows, () =>
{
    const [winner, loser] = orderedPairs(ACTIVE_STANCES)
        .find(([first, second]) => ReadMatchupCell(BASE, first, second, BASE).beats);
    const key = MatchupPairKey(winner, loser);
    for (const row of CASES.partialRows)
    {
        const mapKey = OutcomeSideKeys(row.side)[row.part];
        const triangle = {
            ...structuredClone(BASE),
            outcomes: { [mapKey]: { [key]: row.value } },
        };
        const cell = ReadMatchupCell(triangle, winner, loser, null);
        const engine = TriangleOutcome(triangle, winner, loser);
        assert.equal(cell.bonusType, engine.bonus.type);
        assert.equal(cell.bonusAmount, engine.bonus.amount);
        if (engine.penalty)
        {
            assert.equal(cell.penaltyType, engine.penalty.type);
            assert.equal(cell.penaltyAmount, engine.penalty.amount);
        }
    }
});

test(titles.sideOff, () =>
{
    const [winner, loser] = orderedPairs(ACTIVE_STANCES)[0];
    const key = MatchupPairKey(winner, loser);
    for (const type of sideTypesOf(FIELD))
    {
        const base = baseNaming(PENALTY_SIDE, type, key);
        const before = ReadMatchupCell(base, winner, loser, base);
        assert.equal(before.hasPenalty, true);
        const draft = ApplyMatchupCell(
            {},
            winner,
            loser,
            {
                ...before,
                beats: true,
                hasPenalty: false,
            },
            base,
        );
        const merged = deepMerge(base, draft);
        assert.equal(ReadMatchupCell(merged, winner, loser, base).hasPenalty, false);
        assert.ok(!TriangleOutcome(merged, winner, loser).penalty.status);
    }
});

test(titles.uncheckNeutral, () =>
{
    const [winner, loser] = orderedPairs(ACTIVE_STANCES)
        .find(([first, second]) => ReadMatchupCell(BASE, first, second, BASE).beats);
    const key = MatchupPairKey(winner, loser);
    for (const side of SIDES)
    {
        for (const type of sideTypesOf(FIELD))
        {
            const base = baseNaming(side, type, key);
            const draft = ApplyMatchupCell({}, winner, loser, { beats: false }, base);
            const merged = deepMerge(base, draft);
            assert.equal(TriangleOutcome(merged, winner, loser), null);
            assert.equal(IsNoEffect(TriangleActionEffect(merged, winner, loser)), true);
            assert.equal(IsNoEffect(TriangleActionEffect(merged, loser, winner)), true);
        }
    }
});

test(titles.clearedStatus, () =>
{
    const [winner, loser] = orderedPairs(ACTIVE_STANCES)
        .find(([first, second]) => ReadMatchupCell(BASE, first, second, BASE).beats);
    const key = MatchupPairKey(winner, loser);
    const otherType = sideTypesOf(FIELD).find((type) => type !== EFFECT_STACKS);
    for (const side of SIDES)
    {
        const base = baseNaming(side, EFFECT_STACKS, key);
        const before = ReadMatchupCell(base, winner, loser, base);
        const keys = OutcomeSideKeys(side);
        const edits = [{ [keys.type]: otherType }];
        if (side === PENALTY_SIDE)
        {
            edits.push({ hasPenalty: false });
        }
        for (const edit of edits)
        {
            const edited = ApplyMatchupCell({}, winner, loser, {
                ...before,
                beats: true,
                ...edit,
            }, base);
            assert.equal(edited.outcomes[keys.status][key], CASES.clearedStatus);
            const merged = deepMerge(base, edited);
            const settings = mergeGameSettings(DEFAULTS, { triangle: merged });
            assert.doesNotThrow(() => validateGameSchema(settings, SCHEMA));
            assert.ok(!TriangleOutcome(merged, winner, loser)[side].status);
        }
    }
});

test(titles.picker, () =>
{
    const [winner, loser] = orderedPairs(ACTIVE_STANCES)
        .find(([first, second]) => !ReadMatchupCell(BASE, first, second, BASE).beats);
    const checked = ApplyMatchupCell(
        BASE,
        winner,
        loser,
        {
            ...DefaultMatchupCell(BASE),
            beats: true,
        },
        BASE,
    );
    const entry = checked.stances.find((item) => item.id === winner);
    assert.equal(entry.beats.includes(loser), true);
    assert.deepEqual(checked.beats, StanceListEngineKeys(checked.stances).beats);
    assert.equal(checked.stances.length, BASE.stances.length);
});

test(titles.neutralClear, () =>
{
    const idle = STANCES.find((stance) => stance.neutral);
    const other = ACTIVE_STANCES[0];
    const checked = ApplyMatchupCell(
        BASE,
        idle.id,
        other.id,
        {
            ...DefaultMatchupCell(BASE),
            beats: true,
        },
        BASE,
    );
    const entry = checked.stances.find((item) => item.id === idle.id);
    assert.equal(Boolean(entry.neutral), false);
    assert.equal(checked.neutral.includes(idle.id), false);
});

test(titles.fieldDeclared, () =>
{
    assert.ok(FIELD);
    assert.ok(ADAPTER);
    const gridFields = FIELDS.fields.filter((item) => item.type === PAIR_GRID_TYPE);
    assert.equal(gridFields.length, 1);
    const prefix = `${FIELD.path}${names.flatOutcomesSuffix}`;
    const flatMaps = FIELDS.fields.filter((item) => item.path.startsWith(prefix));
    assert.deepEqual(flatMaps, []);
});

function engineBeats(triangle, winner, loser)
{
    return Boolean(TriangleOutcome(deepMerge(BASE, triangle), winner, loser));
}

function beatsByPair(triangle)
{
    return orderedPairs(STANCES).map(([winner, loser]) => ({
        winner,
        loser,
        beats: engineBeats(triangle, winner, loser),
    }));
}

// A triangle that overrides one stance's flat beats and carries no stances list of its own.
function flatOverride()
{
    const [winner, loser] = orderedPairs(ACTIVE_STANCES)
        .find(([first, second]) => !ReadMatchupCell(BASE, first, second, BASE).beats);
    return {
        winner,
        loser,
        triangle: { beats: { [winner]: [loser] } },
    };
}

test(titles.ownFlatRules, () =>
{
    const { triangle, winner, loser } = flatOverride();
    assert.equal(engineBeats(triangle, winner, loser), true);
    for (const pair of beatsByPair(triangle))
    {
        const cell = ReadMatchupCell(triangle, pair.winner, pair.loser, BASE);
        assert.equal(cell.beats, pair.beats);
    }
});

test(titles.editKeepsOthers, () =>
{
    const { triangle } = flatOverride();
    const [edited] = orderedPairs(ACTIVE_STANCES);
    const before = beatsByPair(triangle);
    const cell = ReadMatchupCell(triangle, edited[0], edited[1], BASE);
    const updated = ApplyMatchupCell(
        triangle,
        edited[0],
        edited[1],
        {
            ...cell,
            beats: !cell.beats,
        },
        BASE,
    );
    const after = beatsByPair(updated);
    const untouched = (pair) => pair.winner !== edited[0] || pair.loser !== edited[1];
    assert.deepEqual(after.filter(untouched), before.filter(untouched));
});

function withGrid(run)
{
    withKitDom((dom) =>
    {
        const renderer = new PairGridRenderer(EDITOR_UI, {});
        const state = { current: structuredClone(BASE) };
        const context = {
            kit: EDITOR_UI.formKit,
            options: () => [STATUS_ID],
            root: () => DEFAULTS,
            onChange: (next) =>
            {
                state.current = next;
            },
            refresh: () => {},
        };
        const host = dom.document.createElement(DomTag.Div);
        const render = () => host.replaceChildren(renderer.Control(FIELD, state.current, context));
        render();
        run({
            host,
            state,
            render,
        });
    });
}

function classSelector(name)
{
    return FillTemplate(selectors.class, { name });
}

function partSelector(side, part, pairKey)
{
    const attribute = FillTemplate(ATTRIBUTES.part, {
        side,
        part,
    });
    return FillTemplate(selectors.attribute, {
        attribute,
        value: pairKey,
    });
}

function keyedSelector(key, pairKey)
{
    return FillTemplate(selectors.attribute, {
        attribute: FillTemplate(ATTRIBUTES.keyed, { key }),
        value: pairKey,
    });
}

function change(grid, selector, value)
{
    const control = grid.host.querySelector(selector);
    assert.ok(control, selector);
    control.value = value;
    control.dispatchEvent(new Event(DomEvent.Change));
    grid.render();
}

function tickBox(grid, pairKey, checked)
{
    const box = grid.host.querySelector(keyedSelector(FIELD.toggle.dataKey, pairKey));
    box.checked = checked;
    box.dispatchEvent(new Event(DomEvent.Change));
    grid.render();
}

test(titles.structure, () =>
{
    withGrid((grid) =>
    {
        const count = STANCES.length;
        const diagonals = grid.host.querySelectorAll(classSelector(GRID_CLASSES.diagonal));
        assert.equal(diagonals.length, count);
        assert.equal(grid.host.querySelectorAll(classSelector(GRID_CLASSES.colHead)).length, count);
        assert.equal(
            grid.host.querySelectorAll(classSelector(GRID_CLASSES.cell)).length,
            count * (count - 1),
        );
    });
});

test(titles.shownParts, () =>
{
    withGrid((grid) =>
    {
        const [winner, loser] = orderedPairs(ACTIVE_STANCES)
            .find(([first, second]) => ReadMatchupCell(BASE, first, second, BASE).beats);
        const pairKey = MatchupPairKey(winner, loser);
        const cell = ReadMatchupCell(BASE, winner, loser, BASE);
        for (const side of FIELD.sides)
        {
            const specs = FIELD.partSets[side.partSet];
            const sideShown = !side.optional || cell[side.optional.cellKey];
            for (const spec of specs)
            {
                const watched = spec.showWhen
                    && cell[ADAPTER.PartKey(side.id, spec.showWhen.part)] === spec.showWhen.equals;
                const expected = sideShown && (!spec.showWhen || watched);
                const found = grid.host.querySelector(partSelector(side.id, spec.part, pairKey));
                assert.equal(Boolean(found), Boolean(expected));
            }
        }
    });
});

test(titles.editing, () =>
{
    withGrid((grid) =>
    {
        const [winner, loser] = orderedPairs(ACTIVE_STANCES)
            .find(([first, second]) => !ReadMatchupCell(BASE, first, second, BASE).beats);
        const pairKey = MatchupPairKey(winner, loser);
        tickBox(grid, pairKey, true);
        assert.equal(ReadMatchupCell(grid.state.current, winner, loser, BASE).beats, true);
        for (const side of FIELD.sides)
        {
            const keys = OutcomeSideKeys(side.id);
            if (side.optional)
            {
                grid.host.querySelector(keyedSelector(side.optional.dataKey, pairKey)).click();
                grid.render();
            }
            for (const type of sideTypesOf(FIELD))
            {
                change(grid, partSelector(side.id, parts.type, pairKey), type);
                const amountSelector = partSelector(side.id, parts.amount, pairKey);
                change(grid, amountSelector, String(CASES.editedAmount));
                const cell = ReadMatchupCell(grid.state.current, winner, loser, BASE);
                assert.equal(cell[keys.type], type);
                assert.equal(cell[keys.amount], CASES.editedAmount);
            }
            change(grid, partSelector(side.id, parts.status, pairKey), STATUS_ID);
            const stacked = ReadMatchupCell(grid.state.current, winner, loser, BASE);
            assert.equal(stacked[keys.status], STATUS_ID);
        }
        tickBox(grid, pairKey, false);
        assert.equal(TriangleOutcome(grid.state.current, winner, loser), null);
    });
});
