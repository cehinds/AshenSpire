// The Undo and Redo drop-downs: which steps they list and how many undos or redos a pick means.
import assert from 'node:assert/strict';
import test from 'node:test';

const { HistoryMenuSteps } = await import('../tools/score-studio/studio/workspace/gallery/rowBHistorySteps.js');
const { VisibleCodeTools } = await import('../tools/score-studio/studio/workspace/gallery/rowBCodeTools.js');
const timeline = (await import('../tools/score-studio/studio/history/historyTimeline.json', { with: { type: 'json' } })).default;

function entriesOf(pastCount, futureCount)
{
    const { past, current, future } = timeline.kinds;
    const kinds = [
        ...Array(pastCount).fill(past),
        current,
        ...Array(futureCount).fill(future),
    ];
    return kinds.map((kind, index) => ({ index, kind, areas: [] }));
}

const CASES = [
    { name: 'nothing to undo or redo', past: 0, future: 0, cap: 5, undo: 0, redo: 0 },
    { name: 'only undo steps', past: 3, future: 0, cap: 5, undo: 3, redo: 0 },
    { name: 'both directions', past: 4, future: 2, cap: 5, undo: 4, redo: 2 },
    { name: 'capped', past: 9, future: 9, cap: 3, undo: 3, redo: 3 },
];

CASES.forEach(({ name, past, future, cap, undo, redo }) =>
{
    test(`steps: ${name}`, () =>
    {
        const result = HistoryMenuSteps(entriesOf(past, future), cap);
        assert.equal(result.undo.length, undo);
        assert.equal(result.redo.length, redo);
        result.undo.forEach((row, index) =>
        {
            assert.deepEqual(row.steps, { undo: index + 1, redo: 0 });
            assert.equal(row.labelIndex, past - index);
        });
        result.redo.forEach((row, index) =>
        {
            assert.deepEqual(row.steps, { undo: 0, redo: index + 1 });
            assert.equal(row.labelIndex, past + index + 1);
        });
    });
});

test('steps: no current entry lists nothing', () =>
{
    assert.deepEqual(HistoryMenuSteps([], 5), { undo: [], redo: [] });
});

test('code tools: hidden tools and the separator they would leave first are skipped', () =>
{
    const tools = [
        { id: 'a', hidden: true },
        { separator: true },
        { id: 'b' },
        { separator: true },
        { separator: true },
        { id: 'c' },
    ];
    const ids = VisibleCodeTools(tools).map(tool => tool.id ?? 'sep');
    assert.deepEqual(ids, ['b', 'sep', 'c']);
});
