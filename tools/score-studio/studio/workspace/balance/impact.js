import { mulberry32 } from '../../../engineAdapter.js';
import table from './balance.json' with { type: 'json' };

const {
    words,
    analysis,
    types,
} = table;
const total = numbers => numbers.reduce((sum, value) => sum + value, 0);
const mean = numbers => total(numbers) / (numbers.length || 1);
const difference = (
    name,
    current,
    proposed,
) => ({
    name,
    current,
    proposed,
    change: proposed - current,
});

function measure(
    entry,
    group,
    type,
    score,
)
{
    const result = score(entry);
    const values = [
        result.raw,
        result.cp,
        result.rank,
        ...Object.values(result.parts),
    ];
    if (!values.every(value => Number.isFinite(value) && Math.abs(value) < Number.MAX_SAFE_INTEGER))
    {
        throw new Error([entry.name || entry.id, words.badScore].join(table.format.sep));
    }
    return {
        id: entry.key || entry.id,
        name: entry.name || entry.id,
        group: group || words.unassigned,
        type,
        result,
    };
}

/**
 * Evaluates the live Studio roster with the same card and item scorers as the gallery.
 * @param {object} source Editable cards, items, property rules and scorer adapters.
 * @param {object} scoring The configuration to evaluate.
 * @returns {Array} Scored objects in roster order.
 */
export function MeasureRoster(source, scoring)
{
    const card = entry => source.scoreCard(entry, scoring);
    const item = entry =>
        source.scoreItem(
            entry,
            scoring,
            source.itemRules,
        );
    return [
        ...source.cards.map(entry =>
            measure(
                entry,
                entry.class,
                types.card,
                card,
            )
        ),
        ...source.items.map(entry =>
            measure(
                entry,
                entry.kind,
                types.item,
                item,
            )
        ),
    ];
}

function comparison(row, index)
{
    return JSON.stringify([
        row.type,
        row.id,
        index,
    ]);
}

/**
 * Counts changed parts even when rounding or a rank override conceals the change.
 * @param {Array} applied Current scores.
 * @param {Array} proposed Proposed scores for the same roster.
 * @returns {Array} Per-object deltas and drill-down inputs.
 */
export function ImpactRows(applied, proposed)
{
    if (applied.length !== proposed.length)
    {
        throw new Error(words.stale);
    }
    return applied.map((row, index) =>
    {
        const key = comparison(row, index);
        if (key !== comparison(proposed[index], index))
        {
            throw new Error(words.stale);
        }
        const before = row.result;
        const after = proposed[index].result;
        const rankShift = before.rank !== after.rank;
        const changed = rankShift || before.cp !== after.cp || before.raw !== after.raw
            || before.rarity !== after.rarity
            || JSON.stringify(before.parts) !== JSON.stringify(after.parts);
        return {
            ...row,
            ...difference(
                row.name,
                before.cp,
                after.cp,
            ),
            key,
            before,
            after,
            changed,
            rankShift,
        };
    });
}

/**
 * Summarizes the unfiltered roster.
 * @param {Array} rows Object comparisons.
 * @returns {object} Counts for the apply toolbar.
 */
export function ImpactTotals(rows)
{
    const changed = rows.filter(row => row.changed);
    return {
        cards: changed.filter(row => row.type === types.card).length,
        items: changed.filter(row => row.type === types.item).length,
        ranks: changed.filter(row => row.rankShift).length,
    };
}

/**
 * Reconciles both scorers' parts with the final overridden combat power.
 * @param {object} row A comparison row.
 * @returns {Array} Signed contributions with rounding, adjustments and total.
 */
export function ScoreParts({ before, after })
{
    const names = new Set([...Object.keys(before.parts), ...Object.keys(after.parts)]);
    const parts = [...names].map(key =>
        difference(
            key,
            before.parts[key] ?? 0,
            after.parts[key] ?? 0,
        )
    );
    const round = score => score.raw - total(Object.values(score.parts));
    return [
        ...parts,
        difference(
            words.rounding,
            round(before),
            round(after),
        ),
        difference(
            words.rarity,
            before.cp - before.raw,
            after.cp - after.raw,
        ),
        difference(
            words.total,
            before.cp,
            after.cp,
        ),
    ];
}

/**
 * Groups by actual card class or item kind, without pooling unequal class sizes.
 * @param {Array} rows Filtered object comparisons.
 * @returns {Array} Group means and movement.
 */
export function ClassSummary(rows)
{
    const groups = new Map();
    for (const row of rows)
    {
        const key = JSON.stringify([row.type, row.group]);
        if (!groups.has(key))
        {
            groups.set(key, []);
        }
        groups.get(key).push(row);
    }
    return [...groups.values()].map(group =>
    {
        const now = mean(group.map(row => row.current));
        const next = mean(group.map(row => row.proposed));
        const counts = ImpactTotals(group);
        return {
            ...difference(
                group[0].group,
                now,
                next,
            ),
            count: group.length,
            affected: counts.cards + counts.items,
            ranks: counts.ranks,
        };
    });
}

/**
 * Measures population z-scores within the visible comparison pool.
 * @param {Array} rows Filtered object comparisons.
 * @param {number} threshold Absolute standard deviations to flag.
 * @returns {Array} Largest deviations first.
 */
export function OutlierRows(rows, threshold = analysis.threshold)
{
    const average = mean(rows.map(row => row.proposed));
    const squares = rows.map(row => (row.proposed - average) * (row.proposed - average));
    const sigma = Math.sqrt(mean(squares));
    if (!sigma)
    {
        return [];
    }
    return rows.map(row => ({ ...row, z: (row.proposed - average) / sigma }))
        .filter(row => Math.abs(row.z) >= threshold)
        .sort((first, second) => Math.abs(second.z) - Math.abs(first.z));
}

/**
 * Bins both populations on the same axis, including negative scores.
 * @param {Array} rows Filtered object comparisons.
 * @returns {Array} Lower bound, exclusive upper bound and both counts.
 */
export function Distribution(rows)
{
    if (!rows.length)
    {
        return [];
    }
    const scores = rows.flatMap(row => [row.current, row.proposed]);
    const start = Math.floor(Math.min(...scores));
    const end = Math.floor(Math.max(...scores)) + 1;
    const width = Math.ceil((end - start) / analysis.bins);
    const bins = [];
    for (let low = start; low < end; low += width)
    {
        bins.push({
            low,
            high: low + width,
            current: 0,
            proposed: 0,
        });
    }
    for (const row of rows)
    {
        bins[Math.floor((row.current - start) / width)].current++;
        bins[Math.floor((row.proposed - start) / width)].proposed++;
    }
    return bins;
}

function valuesOf(
    picks,
    score,
    examined,
)
{
    const values = Object.values(table.performance.keys);
    const selected = picks.map(item => item.index);
    const summary = Object.fromEntries(values.map(key => [
        key,
        total(picks.map(item => item.face[key] ?? 0)),
    ]));
    return {
        ...summary,
        count: picks.length,
        score,
        examined,
        selected,
    };
}

function bestHand(cards, budgets)
{
    let best = 0;
    let selection = [];
    const chosen = [];
    let examined = 0;
    function search(index, remaining)
    {
        const { sp, mp } = remaining;
        const score = remaining.score ?? 0;
        examined++;
        if (score > best)
        {
            best = score;
            selection = [...chosen];
        }
        for (let next = index; next < cards.length; next++)
        {
            const { cp, face } = cards[next];
            if (cp > 0 && face.sp <= sp && face.mp <= mp)
            {
                chosen.push({ face, index: next });
                search(next + 1, {
                    sp: sp - face.sp,
                    mp: mp - face.mp,
                    score: score + cp,
                });
                chosen.pop();
            }
        }
    }
    search(0, { sp: budgets.sp, mp: budgets.mp });
    return valuesOf(
        selection,
        best,
        examined,
    );
}

function draw(
    pool,
    count,
    random,
)
{
    const choices = [...pool];
    for (let index = 0; index < count; index++)
    {
        const pick = index + Math.floor(random() * (choices.length - index));
        [choices[index], choices[pick]] = [choices[pick], choices[index]];
    }
    return choices.slice(0, count);
}

function checkedPool(rows, options)
{
    const pool = rows.filter(row => row.type === types.card);
    for (const [key, limits] of Object.entries(table.draws))
    {
        const value = options[key];
        if (
            !Number.isSafeInteger(value) || value < limits.min || value > limits.max
            || options.hand > pool.length
        )
        {
            throw new Error(words.noDraw);
        }
    }
    return pool;
}

function metricRows(before, after)
{
    const current = before.map(result => result.score);
    const proposed = after.map(result => result.score);
    const zeroes = values => values.filter(value => !value).length;
    const metrics = [
        difference(
            words.drawMean,
            mean(current),
            mean(proposed),
        ),
        difference(
            words.drawLow,
            Math.min(...current),
            Math.min(...proposed),
        ),
        difference(
            words.drawHigh,
            Math.max(...current),
            Math.max(...proposed),
        ),
        difference(
            words.drawZero,
            zeroes(current),
            zeroes(proposed),
        ),
    ];
    for (const [id, key] of Object.entries(table.performance.keys))
    {
        metrics.push(difference(
            table.performance.statNames[id],
            mean(before.map(result => result[key])),
            mean(after.map(result => result[key])),
        ));
    }
    return metrics;
}

/**
 * Profiles paired hands and measures selected card faces for the same seeded draws.
 * @param {Array} rows Card comparisons in draw order.
 * @param {object} options Hand size, budgets, trial count and seed.
 * @returns {object} Metrics, stable pool IDs and observed execution cost.
 */
export function ProfileDraws(rows, options)
{
    const pool = checkedPool(rows, options);
    const random = mulberry32(options.seed);
    const current = [];
    const proposed = [];
    let shifts = 0;
    let examined = 0;
    const start = performance.now();
    for (let trial = 0; trial < options.trials; trial++)
    {
        const hand = draw(
            pool,
            options.hand,
            random,
        );
        const before = bestHand(hand.map(row => row.before), options);
        const after = bestHand(hand.map(row => row.after), options);
        current.push(before);
        proposed.push(after);
        examined += before.examined + after.examined;
        if (JSON.stringify(before.selected) !== JSON.stringify(after.selected))
        {
            shifts++;
        }
    }
    return {
        metrics: metricRows(current, proposed),
        pool: pool.map(row => row.id),
        options: {
            ...options,
        },
        elapsed: performance.now() - start,
        shifts,
        examined,
    };
}

/**
 * Returns just the deterministic aggregate values, excluding elapsed wall time.
 * @param {Array} rows Object comparisons.
 * @param {object} options Draw parameters.
 * @returns {Array} Paired performance rows.
 */
export function DrawReport(rows, options)
{
    return ProfileDraws(rows, options).metrics;
}
