// Unit tests for the all-rules text search: ranking, snippets, exclusion, limits and caching.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RankRows, RulesSearchIndex } from '../tools/score-studio/contentEditor/rulesSearchIndex.js';
import { FilterSuggestions } from '../tools/score-studio/contentEditor/sectionSearchBox.js';
import {
    SnippetAround,
    StringLeavesText,
} from '../tools/score-studio/contentEditor/searchScoring.js';
import searchConfig from '../tools/score-studio/contentEditor/rulesSearchIndex.json' with { type: 'json' };

const NEEDLE = 'drain';
const LABEL_HIT = 'Drain strike';
const KEY_HIT = 'drainKey';
const TEXT_HIT = 'Gain {x} guard and then drain the foe';
const LONG_PADDING = 'word '.repeat(30);

const ROWS = [
    {
        sectionId: 'alpha',
        sectionLabel: 'Alpha',
        key: 'textOnly',
        label: 'Plain',
        text: TEXT_HIT,
    },
    {
        sectionId: 'alpha',
        sectionLabel: 'Alpha',
        key: 'labelRow',
        label: LABEL_HIT,
        text: '',
    },
    {
        sectionId: 'beta',
        sectionLabel: 'Beta',
        key: KEY_HIT,
        label: 'Other',
        text: '',
    },
    {
        sectionId: 'beta',
        sectionLabel: 'Beta',
        key: 'miss',
        label: 'Nothing',
        text: 'unrelated',
    },
];

test('RankRows ranks label and key matches before text matches', () =>
{
    const ranked = RankRows(ROWS, NEEDLE).map((row) => row.key);
    assert.deepEqual(ranked, ['labelRow', KEY_HIT, 'textOnly']);
});

test('RankRows shows a snippet centred on a text match and the key for a key match', () =>
{
    const ranked = RankRows(ROWS, NEEDLE);
    const textRow = ranked.find((row) => row.key === 'textOnly');
    const keyRow = ranked.find((row) => row.key === KEY_HIT);
    assert.ok(textRow.meta.startsWith('Alpha'));
    assert.ok(textRow.meta.includes(NEEDLE));
    assert.ok(keyRow.meta.includes(KEY_HIT));
});

test('RankRows leaves out the excluded section', () =>
{
    const ranked = RankRows(ROWS, NEEDLE, { excludeSectionId: 'alpha' });
    assert.ok(ranked.length > 0);
    assert.ok(ranked.every((row) => row.sectionId !== 'alpha'));
});

test('RankRows ignores queries shorter than the minimum', () =>
{
    const shortQuery = NEEDLE.slice(0, searchConfig.minQueryLength - 1);
    assert.deepEqual(RankRows(ROWS, shortQuery), []);
});

test('RankRows caps the result count', () =>
{
    const many = Array.from({ length: searchConfig.maxResults + 5 }, (_, index) => ({
        sectionId: 'beta',
        sectionLabel: 'Beta',
        key: `row${index}`,
        label: `${NEEDLE} ${index}`,
        text: '',
    }));
    assert.equal(RankRows(many, NEEDLE).length, searchConfig.maxResults);
});

test('SnippetAround centres on the match, collapses whitespace and adds ellipses', () =>
{
    const text = `${LONG_PADDING}\n  ${NEEDLE}   here ${LONG_PADDING}`;
    const snippet = SnippetAround(text, NEEDLE);
    assert.ok(snippet.includes(`${NEEDLE} here`));
    assert.ok(!snippet.includes('\n'));
    assert.ok(snippet.startsWith(searchConfig.snippet.ellipsis));
    assert.ok(snippet.endsWith(searchConfig.snippet.ellipsis));
    assert.equal(SnippetAround('short', 'zzz'), '');
});

test('StringLeavesText joins nested strings and skips numbers', () =>
{
    const text = StringLeavesText({ a: 'one', b: [{ c: 'two' }, 7], d: { e: 'three' } });
    assert.equal(text, 'one two three');
});

test('FilterSuggestions matches entry text after key and label matches', () =>
{
    const entries = [
        { key: 'a', label: 'Plain', text: TEXT_HIT },
        { key: 'b', label: LABEL_HIT, text: '' },
    ];
    const result = FilterSuggestions([], entries, NEEDLE);
    assert.deepEqual(result.entries.map((item) => item.key), ['b', 'a']);
    assert.ok(result.entries[1].meta.includes(NEEDLE));
});

function fakeStore(files)
{
    let loads = 0;
    return {
        loadCount: () => loads,
        Load: async (path) =>
        {
            loads += 1;
            if (!(path in files))
            {
                throw new Error('missing');
            }
            return files[path];
        },
    };
}

test('RulesSearchIndex builds once, skips broken sections, and rebuilds after Invalidate', async () =>
{
    const files = { 'a.json': { Gain: { text: TEXT_HIT } } };
    const store = fakeStore(files);
    const sections = [
        { id: 'broken', label: 'Broken', file: 'missing.json' },
        { id: 'skipped', kind: searchConfig.skipKinds[0], file: 'a.json' },
    ];
    const index = new RulesSearchIndex({ sections, fieldSets: {}, store });
    await index.Build();
    await index.Build();
    assert.deepEqual(index.Search(NEEDLE), []);
    assert.equal(store.loadCount(), 1);
    index.Invalidate();
    await index.Build();
    assert.equal(store.loadCount(), 2);
});

test('RankRows ranks a dotted and camelCase word start above a plain contains match', () =>
{
    const rows = ['reward.close', 'combat.reaction.loseHp'].map((key) => ({
        sectionId: 'beta',
        sectionLabel: 'Beta',
        key,
        label: key,
        text: '',
    }));
    const ranked = RankRows(rows, 'lose').map((row) => row.key);
    assert.deepEqual(ranked, ['combat.reaction.loseHp', 'reward.close']);
});

test('RankRows meta shows the text start when it does not match, else the key', () =>
{
    const rows = [
        { sectionId: 'beta', sectionLabel: 'Beta', key: 'k.one', label: 'k.one', text: 'Lose 3 HP' },
        { sectionId: 'beta', sectionLabel: 'Beta', key: 'k.two', label: 'Other', text: '' },
    ];
    const [first, second] = RankRows(rows, 'k.');
    assert.equal(first.meta, 'Beta · Lose 3 HP');
    assert.equal(second.meta, 'Beta · k.two');
});
