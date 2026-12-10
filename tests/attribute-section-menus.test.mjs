// The Attributes section menus: items, order, words, the Show disabled tick and what each calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-section-menus.json' with { type: 'json' };
import menuConfig from '../tools/score-studio/studio/attributeSectionUi.json' with { type: 'json' };
import { SectionMenuEntries } from '../tools/score-studio/studio/attributeSectionMenus.js';
import { SystemsText } from '../tools/score-studio/studio/kit/systemsText.js';

const PRESET_WORD = 'presets';

function stubContext(calls, showsDisabled = false)
{
    const record = name => (...args) => calls.push([name, ...args]);
    return {
        addAttribute: record('addAttribute'),
        migrate: record('migrate'),
        collapseRows: record('collapseRows'),
        addStat: record('addStat'),
        addRule: record('addRule'),
        presets: () => fixture.presets.map(label => (
            {
                label,
                add: record('preset', label),
            }
        )),
        setAllEnabled: record('setAllEnabled'),
        showsDisabled: () => showsDisabled,
        toggleShowDisabled: record('toggleShowDisabled'),
        setExpanded: record('setExpanded'),
        resetInputs: record('resetInputs'),
    };
}

function stubKit(calls)
{
    const record = name => () => calls.push([name]);
    return {
        entry: (word, onPick, options = {}) => (
            {
                word,
                onPick,
                ...options,
            }
        ),
        text: word => word,
        reset: record('reset'),
        copyJson: record('copyJson'),
        exportJson: record('exportJson'),
        copyReadout: record('copyReadout'),
        copyInputsJson: record('copyInputsJson'),
    };
}

function entriesOf(id, calls = [], showsDisabled = false)
{
    return SectionMenuEntries({
        id,
        context: stubContext(calls, showsDisabled),
        kit: stubKit(calls),
    });
}

test(fixture.titles.order, () =>
{
    for (const [id, words] of Object.entries(fixture.menus))
    {
        const expected = words.flatMap(word => (
            word === PRESET_WORD
                ? fixture.presets
                : [word]
        ));
        const wordOf = entry => entry.word ?? entry.label.split(menuConfig.presetJoin)[1];
        const actual = entriesOf(id).map(wordOf);
        assert.deepEqual(actual, expected, id);
    }
});

test(fixture.titles.words, () =>
{
    const words = [...new Set(Object.values(fixture.menus).flat())].filter(
        word => word !== PRESET_WORD,
    );
    const missing = words
        .map(word => [fixture.textGroup, word].join('.'))
        .filter(path => SystemsText(path) === path);
    assert.deepEqual(missing, []);
    assert.ok(SystemsText([fixture.textGroup, menuConfig.words.addPreset].join('.')));
});

test(fixture.titles.checked, () =>
{
    const find = shown => entriesOf('formulas', [], shown).find(
        entry => entry.word === menuConfig.words.showDisabled,
    );
    assert.equal(find(true).hint, menuConfig.checkedHint);
    assert.equal(find(false).hint, undefined);
});

test(fixture.titles.actions, () =>
{
    const calls = [];
    entriesOf('triggers', calls).forEach(entry => entry.onPick?.());
    const names = calls.map(call => call.join(':'));
    assert.ok(names.includes('setAllEnabled:triggers:true'));
    assert.ok(names.includes('setAllEnabled:triggers:false'));
    assert.ok(names.includes('setExpanded:triggers:false'));
    assert.ok(names.includes('addRule'));
    assert.ok(names.includes('exportJson'));
});
