import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoring } from '../src/content/generated/scoring.js';
import { BaseFace, ScoreCard } from '../src/model/combatPower.js';
import {
    ClassSummary,
    Distribution,
    DrawReport,
    ImpactRows,
    ImpactTotals,
    MeasureRoster,
    ProfileDraws,
    OutlierRows,
    ScoreParts,
} from '../tools/score-studio/studio/workspace/balance/impact.js';
import {
    BulkWeights,
    ProfileValues,
    UpdateWeights,
    WeightRows,
} from '../tools/score-studio/studio/workspace/balance/weights.js';
import {
    BalanceHistory,
    ProfileStore,
} from '../tools/score-studio/studio/workspace/balance/profiles.js';
import {
    CompareRuns,
    RunHistory,
} from '../tools/score-studio/studio/workspace/balance/runHistory.js';
import { BalanceSession } from '../tools/score-studio/studio/workspace/balance/session.js';
import config from '../tools/score-studio/studio/workspace/balance/balance.json' with {
    type: 'json',
};
import cases from './fixtures/score-studio-balance-workspace.json' with { type: 'json' };

const {
    names,
    proposed,
    simulation,
} = cases;
const keys = Object.fromEntries(
    Object.entries(cases.ids).map(([id, path]) => [id, JSON.stringify(path)]),
);
const changed = (
    base,
    id,
    value,
) => UpdateWeights(base, [{
    id,
    value,
}]);
const sum = numbers => numbers.reduce((first, second) => first + second, 0);
const batch = base => BulkWeights(base, {
    selected: new Set([keys.sp, keys.mp]),
    operation: config.operations.add,
    amount: proposed.amount,
});

test(names.sign, () =>
{
    const rows = new Map(WeightRows(scoring).map(row => [row.id, row]));
    assert.equal(rows.get(keys.sp).value, proposed.sp);
    assert.equal(rows.get(keys.mp).value, proposed.mp);
    assert.equal(rows.get(keys.rarity).value, -proposed.discount);
    const next = batch(scoring);
    assert.equal(next.costs.sp.weight, proposed.sp + proposed.amount);
    assert.equal(next.costs.mp.weight, proposed.mp + proposed.amount);
    const discount = changed(
        next,
        keys.rarity,
        proposed.weight,
    );
    assert.equal(discount.rarity.discount.rare, -proposed.weight);
    assert.equal(scoring.costs.sp.weight, proposed.sp);
});

test(names.formulas, () =>
{
    const face = Object.assign(BaseFace(), { dmg: proposed.discount, sp: proposed.per });
    const formula = UpdateWeights(scoring, [{
        id: keys.sp,
        value: -proposed.power,
        per: proposed.per,
        power: true,
    }]);
    const result = ScoreCard(face, formula);
    assert.equal(result.parts.SP, -result.positive * proposed.power);
    const disabled = UpdateWeights(formula, [{
        id: keys.sp,
        enabled: false,
    }]);
    assert.equal(ScoreCard(face, disabled).parts.SP, undefined);
});

test(names.guard, () =>
{
    const before = structuredClone(scoring);
    assert.throws(() => UpdateWeights(scoring, [
        {
            id: keys.sp,
            value: proposed.weight,
        },
        {
            id: keys.invalid,
            value: 1,
        },
    ]));
    assert.throws(() => UpdateWeights(scoring, [{
        id: keys.damage,
        per: 0,
    }]));
    assert.throws(() =>
        changed(
            scoring,
            keys.damage,
            Infinity,
        )
    );
    assert.throws(() => UpdateWeights(scoring, [{
        id: keys.sp,
        power: 1,
    }]));
    assert.deepEqual(scoring, before);
    assert.equal({}.polluted, undefined);
});

test(names.analysis, () =>
{
    const rows = simulation.pool.map(({
        cp,
        after,
        sp,
        mp,
    }) => ({
        type: config.types.card,
        before: {
            cp,
            face: {
                sp,
                mp,
            },
        },
        after: {
            cp: after,
            face: {
                sp,
                mp,
            },
        },
    }));
    const result = DrawReport(rows, simulation.settings);
    assert.equal(result[0].current, simulation.mean);
    assert.equal(result[0].proposed, simulation.after);
    assert.equal(result[0].change, simulation.expectedChange);
    const options = { ...simulation.settings, hand: simulation.reducedHand };
    assert.deepEqual(DrawReport(rows, options), DrawReport(rows, options));
    const identical = rows.map(row => ({ ...row, after: row.before }));
    assert.ok(DrawReport(identical, options).every(row => row.change === 0));
    assert.throws(() => DrawReport([], simulation.settings));
    assert.throws(() => DrawReport(rows, { ...options, trials: Infinity }));
});

test(names.stats, () =>
{
    const rows = cases.observations.map(value => ({ current: value - 1, proposed: value }));
    const bins = Distribution(rows);
    assert.equal(sum(bins.map(row => row.current)), rows.length);
    assert.equal(sum(bins.map(row => row.proposed)), rows.length);
    assert.deepEqual(OutlierRows([], cases.threshold), []);
    assert.deepEqual(OutlierRows(rows, cases.threshold).map(row => row.proposed), [cases.outlier]);
    assert.deepEqual(OutlierRows(rows.slice(0, 1)), []);
});

function storage()
{
    const values = new Map();
    return {
        getItem: key => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
    };
}

test(names.store, () =>
{
    const data = storage();
    const store = ProfileStore(data);
    store.save(proposed.profile, scoring);
    assert.throws(() => store.save(proposed.profile, scoring));
    assert.throws(() => store.save('', scoring));
    assert.equal(store.list().length, 1);
    data.setItem(config.profileKey, proposed.corrupt);
    assert.throws(() => store.save(proposed.second, scoring));
    assert.equal(data.getItem(config.profileKey), proposed.corrupt);
    const denied = () =>
    {
        throw new Error(proposed.note);
    };
    assert.throws(() => ProfileStore({ getItem: denied }).list());
    assert.throws(() =>
        ProfileStore({ ...storage(), setItem: denied }).save(proposed.note, scoring)
    );
});

test(names.profile, () =>
{
    const store = ProfileStore(storage());
    const original = batch(scoring);
    store.save(proposed.profile, original);
    const target = structuredClone(scoring);
    target.overrides[proposed.note] = { cp: proposed.override };
    const result = store.stage(target, store.list()[0]);
    assert.deepEqual(ProfileValues(result), ProfileValues(original));
    assert.deepEqual(result.overrides, target.overrides);
    store.remove(proposed.profile);
    assert.deepEqual(store.list(), []);
});

function fakeState()
{
    return {
        applied: scoring,
        proposal: changed(
            scoring,
            keys.rarity,
            proposed.weight,
        ),
        baseline: scoring,
        revision: 0,
        cards: [],
        items: [],
        history: [],
    };
}

function fakeHost()
{
    const source = fakeState();
    let redo;
    const set = value =>
    {
        source.applied = value;
        source.proposal = value;
        source.revision++;
    };
    return {
        read: () => ({ ...source }),
        stage: next =>
        {
            source.proposal = next;
        },
        apply()
        {
            source.history.push(JSON.stringify({ scoring: source.applied }));
            set(source.proposal);
        },
        undo()
        {
            redo = source.applied;
            set(JSON.parse(source.history.pop()).scoring);
        },
        redo: () => set(redo),
        discard: () =>
        {
            source.proposal = source.applied;
        },
        subscribe: () => () =>
        {},
    };
}

test(names.session, () =>
{
    const host = fakeHost();
    const session = BalanceSession(host);
    const first = host.read().proposal;
    const proposedBatch = batch(first);
    session.edit(proposedBatch);
    assert.deepEqual(host.read().applied, scoring);
    assert.deepEqual(host.read().proposal, proposedBatch);
    session.undo();
    assert.deepEqual(host.read().proposal, first);
    session.redo();
    session.apply();
    assert.equal(host.read().history.length, 1);
    assert.deepEqual(host.read().applied, proposedBatch);
    session.undo();
    assert.deepEqual(host.read().applied, scoring);
    session.redo();
    assert.deepEqual(host.read().applied, proposedBatch);
});

test(names.stale, () =>
{
    const host = fakeHost();
    const session = BalanceSession(host);
    host.stage(batch(scoring));
    assert.throws(() => session.apply());
    assert.deepEqual(host.read().applied, scoring);
    assert.deepEqual(session.source.proposal, host.read().proposal);
});

test(names.history, () =>
{
    const host = fakeHost();
    host.apply();
    host.apply();
    const entries = BalanceHistory(host.read());
    assert.equal(entries.length, 1);
    assert.deepEqual(entries[0].changes, [cases.ids.rarity]);
});

async function studio()
{
    globalThis.localStorage = storage();
    globalThis.location = new URL(cases.url);
    const { ScoreCardEntry } = await import('../tools/score-studio/studio/cardModel.js');
    const { BuildCardList } = await import('../tools/score-studio/studio/studioCore.js');
    const { buildItemRoster, scoreItemEntry } = await import('../tools/score-studio/itemStudio.js');
    const { contentBundle } = await import('../src/content/index.js');
    const roster = buildItemRoster(contentBundle);
    return {
        cards: BuildCardList(),
        items: roster.items,
        itemRules: roster.rules,
        scoreCard: ScoreCardEntry,
        scoreItem: scoreItemEntry,
    };
}

test(names.roster, async () =>
{
    const roster = await studio();
    const next = changed(
        scoring,
        keys.sp,
        proposed.weight,
    );
    const rows = ImpactRows(MeasureRoster(roster, scoring), MeasureRoster(roster, next));
    const counts = ImpactTotals(rows);
    assert.ok(counts.cards > 0);
    assert.ok(counts.items > 0);
    assert.ok(counts.ranks > 0);
    assert.equal(rows.length, roster.cards.length + roster.items.length);
    assert.equal(sum(ClassSummary(rows).map(group => group.count)), rows.length);
    for (const row of rows)
    {
        const parts = ScoreParts(row);
        const subtotal = sum(parts.slice(0, -1).map(part => part.proposed));
        assert.ok(Math.abs(subtotal - row.proposed) < proposed.fraction);
        assert.equal(parts.at(-1).change, row.change);
    }
});

function savedTrial()
{
    const pool = simulation.pool.map(({
        cp,
        after,
        sp,
        mp,
    }, index) =>
    {
        const { damage, block } = cases.history;
        const face = {
            sp,
            mp,
            dmg: damage,
            blk: block,
        };
        return {
            type: config.types.card,
            id: String(index),
            before: {
                cp,
                face,
            },
            after: {
                cp: after,
                face: {
                    ...face,
                    sp: simulation.settings.sp,
                },
            },
        };
    });
    const run = ProfileDraws(pool, simulation.settings);
    return {
        run,
        changes: cases.history.changes,
        query: '',
        group: cases.history.group,
    };
}

test(names.historyRuns, () =>
{
    const data = storage();
    const trial = savedTrial();
    const copy = structuredClone(trial);
    const { name } = cases.history;
    RunHistory(data).save(name, trial);
    trial.run.pool.reverse();
    const previous = RunHistory(data).list()[0];
    assert.deepEqual(previous.run, copy.run);
    assert.ok(previous.run.shifts > 0);
    assert.ok(previous.run.examined >= simulation.settings.trials);
    assert.ok(previous.run.elapsed >= 0);
    const changes = CompareRuns(previous.run, trial.run);
    assert.equal(changes.comparable, false);
    const comparison = CompareRuns(previous.run, copy.run);
    assert.equal(comparison.comparable, true);
    assert.ok(comparison.rows.every(row => row.delta === 0));
    const damage = previous.run.metrics.find(row =>
        row.name === config.performance.statNames.drawDamage
    );
    assert.equal(damage.change, -cases.history.damage);
    assert.throws(() => RunHistory(data).save(name, trial));
    RunHistory(data).remove(name);
    assert.deepEqual(RunHistory(data).list(), []);
    data.setItem(config.performance.storage, proposed.corrupt);
    assert.throws(() => RunHistory(data).save(name, trial));
    assert.equal(data.getItem(config.performance.storage), proposed.corrupt);
});

test(names.global, () =>
{
    const {
        damage,
        targets,
        rounds,
    } = cases.history;
    const face = Object.assign(BaseFace(), { dmg: damage, tags: [scoring.cardModel.areaTag] });
    const proposed = changed(
        scoring,
        keys.targets,
        targets,
    );
    const originalValue = ScoreCard(face, scoring).parts.damage;
    const updated = ScoreCard(face, proposed).parts.damage;
    assert.equal(updated, originalValue * targets / scoring.model.ENEMIES);
    assert.throws(() =>
        changed(
            scoring,
            keys.rounds,
            rounds,
        )
    );
    assert.throws(() =>
        changed(
            scoring,
            keys.rounds,
            0,
        )
    );
});
