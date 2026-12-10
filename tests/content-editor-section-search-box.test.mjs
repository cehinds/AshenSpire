// Unit tests for the unified Google/YouTube-style searchable dropdown in Game Rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    FilterSuggestions,
    HighlightParts,
} from '../tools/score-studio/contentEditor/sectionSearchBox.js';

const SECTIONS = [
    { id: 'statuses', label: 'Statuses', file: 'games/ashenspire/content/statuses.json' },
    { id: 'attributes', label: 'Attributes', file: 'games/ashenspire/content/attributes.json' },
    { id: 'coreStats', label: 'Core stat rules', file: 'packs/core/stats.json' },
    { id: 'derivedStats', label: 'Stat formulas', file: 'games/ashenspire/content/derivedStatRules.json' },
    { id: 'playerClasses', label: 'Player classes', file: 'games/ashenspire/content/playerClasses.json' },
];

const ENTRIES = [
    { key: 'timing', label: 'Timing' },
    { key: 'statCap', label: 'Stat cap' },
    { key: 'limits', label: 'Card limits' },
];

test('FilterSuggestions returns all sections when query is empty or showAllSections is set', () =>
{
    const empty = FilterSuggestions(SECTIONS, ENTRIES, '');
    assert.deepEqual(empty.sections.map((item) => item.id), SECTIONS.map((s) => s.id));
    assert.deepEqual(empty.entries, []);

    const forced = FilterSuggestions(SECTIONS, ENTRIES, 'stat', { showAllSections: true });
    assert.equal(forced.sections.length, SECTIONS.length);
    assert.deepEqual(forced.entries, []);
});

test('FilterSuggestions ranks prefix matches before word-start matches and includes current-section entries', () =>
{
    const result = FilterSuggestions(SECTIONS, ENTRIES, 'stat');
    // 'Stat formulas' and 'Statuses' start with 'stat' (prefix), then 'Core stat rules' (word-start).
    assert.deepEqual(
        result.sections.map((item) => item.id),
        ['statuses', 'derivedStats', 'coreStats'],
    );
    assert.deepEqual(
        result.entries.map((item) => item.key),
        ['statCap'],
    );
});

test('FilterSuggestions narrows progressively as more letters are typed', () =>
{
    const s1 = FilterSuggestions(SECTIONS, ENTRIES, 'a');
    assert.ok(s1.sections.some((item) => item.id === 'attributes'));
    assert.ok(s1.sections.length > 1);

    const s2 = FilterSuggestions(SECTIONS, ENTRIES, 'attr');
    assert.deepEqual(s2.sections.map((item) => item.id), ['attributes']);
});

test('HighlightParts isolates the first case-insensitive matching span', () =>
{
    assert.deepEqual(HighlightParts('Core stat rules', 'STAT'), [
        { text: 'Core ', match: false },
        { text: 'stat', match: true },
        { text: ' rules', match: false },
    ]);
    assert.deepEqual(HighlightParts('Attributes', ''), [
        { text: 'Attributes', match: false },
    ]);
    assert.deepEqual(HighlightParts('Attributes', 'xyz'), [
        { text: 'Attributes', match: false },
    ]);
});
