// Unit tests for the all-rules text search: ranking, snippets, exclusion, limits and caching.
// Every case, name and expected value lives in tests/fixtures/rules-search-index-cases.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RankRows, RulesSearchIndex } from '../tools/score-studio/contentEditor/rulesSearchIndex.js';
import { FilterSuggestions } from '../tools/score-studio/contentEditor/sectionSearchBox.js';
import {
    SnippetAround,
    StringLeavesText,
} from '../tools/score-studio/contentEditor/searchScoring.js';
import cases from './fixtures/rules-search-index-cases.json' with { type: 'json' };
import searchConfig from '../tools/score-studio/contentEditor/rulesSearchIndex.json' with { type: 'json' };

const { names, rows, needle } = cases;
const keysOf = (list) => list.map((row) => row.key);
const FIRST = 0;
const SECOND = 1;

test(names.rankOrder, () =>
{
    assert.deepEqual(keysOf(RankRows(rows, needle)), cases.rankOrder);
});

test(names.metaKinds, () =>
{
    const ranked = RankRows(rows, needle);
    const textRow = ranked.find((row) => row.key === cases.textRowKey);
    const keyRow = ranked.find((row) => row.key === cases.keyRowKey);
    assert.ok(textRow.meta.startsWith(textRow.sectionLabel));
    assert.ok(textRow.meta.includes(needle));
    assert.ok(keyRow.meta.includes(cases.keyRowKey));
});

test(names.exclude, () =>
{
    const ranked = RankRows(rows, needle, { excludeSectionId: cases.excludedSectionId });
    assert.ok(ranked.length > 0);
    assert.ok(ranked.every((row) => row.sectionId !== cases.excludedSectionId));
});

test(names.minLength, () =>
{
    const shortQuery = needle.slice(FIRST, searchConfig.minQueryLength - 1);
    assert.deepEqual(RankRows(rows, shortQuery), []);
});

test(names.cap, () =>
{
    const { generated } = cases;
    const many = Array.from({ length: searchConfig.maxResults + generated.extra }, (_, index) => ({
        sectionId: generated.sectionId,
        sectionLabel: generated.sectionLabel,
        key: String(index),
        label: `${needle}${generated.labelSuffix}`,
        text: cases.emptyText,
    }));
    assert.equal(RankRows(many, needle).length, searchConfig.maxResults);
});

test(names.snippet, () =>
{
    const { snippet } = cases;
    const found = SnippetAround(snippet.text, needle);
    assert.ok(found.includes(snippet.expectedPart));
    assert.ok(!/\s{2}|\n/.test(found));
    assert.ok(found.startsWith(searchConfig.snippet.ellipsis));
    assert.ok(found.endsWith(searchConfig.snippet.ellipsis));
    assert.equal(SnippetAround(snippet.noMatchText, snippet.noMatchQuery), cases.emptyText);
});

test(names.leaves, () =>
{
    assert.equal(StringLeavesText(cases.leaves.value), cases.leaves.expected);
});

test(names.filter, () =>
{
    const result = FilterSuggestions([], cases.filterEntries, needle);
    assert.deepEqual(keysOf(result.entries), cases.filterOrder);
    assert.ok(result.entries[SECOND].meta.includes(needle));
});

function fakeStore(files, errorText)
{
    let loads = 0;
    return {
        loadCount: () => loads,
        Load: async (path) =>
        {
            loads += 1;
            if (!(path in files))
            {
                throw new Error(errorText);
            }
            return files[path];
        },
    };
}

test(names.index, async () =>
{
    const store = fakeStore(cases.indexFiles, cases.indexError);
    const skipKind = searchConfig.skipKinds[FIRST];
    const sections = cases.indexSections.map(({ kindFromSkipList, ...section }) =>
    {
        return kindFromSkipList
            ? { ...section, kind: skipKind }
            : section;
    });
    const index = new RulesSearchIndex({ sections, fieldSets: {}, store });
    await index.Build();
    await index.Build();
    assert.deepEqual(index.Search(needle), []);
    assert.equal(store.loadCount(), cases.expectedLoadsAfterBuild);
    index.Invalidate();
    await index.Build();
    assert.equal(store.loadCount(), cases.expectedLoadsAfterInvalidate);
});

test(names.dotted, () =>
{
    const { dotted } = cases;
    const dottedRows = dotted.keys.map((key) => ({
        sectionId: dotted.sectionId,
        sectionLabel: dotted.sectionLabel,
        key,
        label: key,
        text: cases.emptyText,
    }));
    assert.deepEqual(keysOf(RankRows(dottedRows, dotted.query)), dotted.expected);
});

test(names.metaText, () =>
{
    const { metaText } = cases;
    const metas = RankRows(metaText.rows, metaText.query).map((row) => row.meta);
    assert.deepEqual(metas, metaText.expected);
});
