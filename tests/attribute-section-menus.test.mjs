// The Attributes section menus: items, order, words, the Show disabled tick and what each calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/attribute-section-menus.json' with { type: 'json' };
import menuConfig from '../tools/score-studio/studio/attributeSectionUi.json' with { type: 'json' };
import { SectionMenuEntries } from '../tools/score-studio/studio/attributeSectionMenus.js';
import { SystemsText } from '../tools/score-studio/studio/kit/systemsText.js';

function recorders(names, calls, record)
{
    return Object.fromEntries(names.map(name => [name, record(name)]));
}

function stubContext(calls, showsDisabled = false)
{
    const record = name => (...args) => calls.push([name, ...args]);
    return {
        ...recorders(fixture.contextRecorders, calls, record),
        presets: () => fixture.presets.map(label => (
            {
                label,
                add: record(fixture.presetCall),
            }
        )),
        showsDisabled: () => showsDisabled,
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
        ...recorders(fixture.kitRecorders, calls, record),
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
            word === fixture.presetWord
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
        word => word !== fixture.presetWord,
    );
    const missing = words
        .map(word => [fixture.textGroup, word]
        .join(fixture.pathJoin))
        .filter(path => SystemsText(path) === path);
    assert.deepEqual(missing, []);
    assert.ok(
        SystemsText([fixture.textGroup, menuConfig.words.addPreset].join(fixture.pathJoin)),
    );
});

test(fixture.titles.checked, () =>
{
    const find = shown => entriesOf(fixture.formulasMenu, [], shown).find(
        entry => entry.word === menuConfig.words.showDisabled,
    );
    assert.equal(find(true).hint, menuConfig.checkedHint);
    assert.equal(find(false).hint, undefined);
});

test(fixture.titles.actions, () =>
{
    const calls = [];
    entriesOf(fixture.triggersMenu, calls).forEach(entry => entry.onPick?.());
    const names = calls.map(call => call.join(fixture.callJoin));
    fixture.expectedCalls.forEach(name => assert.ok(names.includes(name), name));
});
