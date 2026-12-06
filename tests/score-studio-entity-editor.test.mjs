// kit/entityEditor base class, CardEditor/ItemEditor overrides, and blank template resolution.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EntityEditor } from '../tools/score-studio/studio/kit/entityEditor.js';
import { StudioSettings } from '../tools/score-studio/studio/kit/studioConfig.js';
import { MemoryStorage } from './helpers/studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= {
    pathname: '/',
    search: '',
};
await import('../tools/score-studio/studio/cardEdit.js');
const { state } = await import('../tools/score-studio/studio/studioState.js');
const { BlankCardDefaults } = await import('../tools/score-studio/studio/cardCommands.js');
const { CardEditor, cardEditor } = await import('../tools/score-studio/studio/cardEdit.js');
const { ItemEditor, itemEditor } = await import('../tools/score-studio/studio/itemEdits.js');

function makeHarness(overrides = {})
{
    const log = [];
    const records = [
        {
            id: 'a',
            value: 1,
        },
        {
            id: 'b',
            value: 2,
        },
    ];
    const overrideMap = {};
    const editor = new EntityEditor({
        list: () => records,
        keyField: 'id',
        selectedKey: () => 'a',
        pushHistory: () => log.push('history'),
        saveDraft: opts => log.push(`draft:${opts.autoName}`),
        overrideRules: () => StudioSettings.overrides.item,
        overridesMap: () => overrideMap,
        entityOverrideField: 'scoringOverride',
        defaultAutoName: false,
        ...overrides,
    });
    return {
        editor,
        records,
        overrideMap,
        log,
    };
}

test('EntityEditor handles Selected, Edit, EditLive, Insert and Remove', () =>
{
    const { editor, records, log } = makeHarness();
    assert.equal(editor.Selected().id, 'a');
    editor.Edit(entity =>
    {
        entity.value = 10;
    });
    assert.equal(records[0].value, 10);
    assert.deepEqual(log, [
        'history',
        'draft:false',
    ]);
    let burstCount = 0;
    const burst = { begin: () => burstCount++ };
    assert.equal(editor.EditLive(burst, () => {}), false);
    assert.equal(burstCount, 0);
    assert.equal(editor.EditLive(burst, entity =>
    {
        entity.value = 12;
    }), true);
    assert.equal(burstCount, 1);
    editor.Insert(() => ({
        id: 'c',
        value: 3,
    }));
    assert.equal(records[0].id, 'c');
    editor.Remove(() => records.shift());
    assert.equal(records[0].id, 'a');
});

test('EntityEditor ReadOverride and ApplyOverride write and clear overrides', () =>
{
    const { editor, records, overrideMap } = makeHarness();
    const parsed = editor.ReadOverride({
        rank: '-2.3',
        cp: '11.6',
    });
    assert.deepEqual(parsed, {
        rank: 0,
        cp: 12,
    });
    editor.ApplyOverride(parsed);
    assert.deepEqual(overrideMap.a, parsed);
    assert.deepEqual(records[0].scoringOverride, parsed);
    editor.ApplyOverride(null);
    assert.equal(overrideMap.a, undefined);
    assert.equal(records[0].scoringOverride, undefined);
});

test('CardEditor and ItemEditor extend EntityEditor and read StudioSettings.overrides', () =>
{
    assert.equal(cardEditor instanceof EntityEditor, true);
    assert.equal(cardEditor instanceof CardEditor, true);
    assert.equal(itemEditor instanceof EntityEditor, true);
    assert.equal(itemEditor instanceof ItemEditor, true);
    assert.deepEqual(
        cardEditor.ReadOverride({
            rank: '-1.6',
            cp: '12.5',
        }),
        {
            rank: -2,
            cp: 12.5,
        },
    );
    assert.deepEqual(
        itemEditor.ReadOverride({
            rank: '-1.6',
            cp: '12.5',
        }),
        {
            rank: 0,
            cp: 13,
        },
    );
});

test('BlankCardDefaults resolves shipped blank template without leaking notes or empty fields', () =>
{
    const shipped = BlankCardDefaults();
    assert.equal(shipped.name, 'New card');
    assert.equal(shipped.class, 'colorless');
    assert.equal(shipped.rarity, 'common');
    assert.equal(shipped.type, 'skill');
    assert.equal(shipped.staminaCost, 1);
    assert.equal(shipped._autoText, true);
    assert.equal(shipped.textTemplate, undefined);
    assert.equal(shipped.flavor, undefined);
    assert.equal(Object.hasOwn(shipped, '$note'), false);
});

test('BlankCardDefaults reads live JSON-string gameContent edits and strips $note', () =>
{
    const saved = state.gameContent;
    const liveDoc = {
        kinds: {
            cards: {
                templates: {
                    cardBase: {
                        $note: 'base note',
                        class: 'colorless',
                        rarity: 'uncommon',
                        cost: 2,
                        staminaCost: 2,
                        manaCost: 0,
                        costRule: 'fixed',
                        keywords: [],
                        effects: [],
                        tags: [],
                    },
                    blank: {
                        $note: 'blank note',
                        extends: 'cardBase',
                        name: 'Custom blank',
                        type: 'attack',
                        icon: 'attack',
                        damageSchool: 'physical',
                    },
                },
            },
        },
    };
    try
    {
        state.gameContent = { 'templates.json': JSON.stringify(liveDoc) };
        const live = BlankCardDefaults();
        assert.equal(live.name, 'Custom blank');
        assert.equal(live.rarity, 'uncommon');
        assert.equal(live.staminaCost, 2);
        assert.equal(live.type, 'attack');
        assert.equal(Object.hasOwn(live, '$note'), false);
    }
    finally
    {
        state.gameContent = saved;
    }
});

test('BlankCardDefaults falls back to shipped template on malformed or broken live content', () =>
{
    const saved = state.gameContent;
    const brokenCases = [
        { bad: '{not json' },
        { nullBlank: JSON.stringify({ kinds: { cards: { templates: { blank: null } } } }) },
        {
            missingParent: JSON.stringify({
                kinds: { cards: { templates: { blank: { extends: 'gone' } } } },
            }),
        },
        {
            cycle: JSON.stringify({
                kinds: { cards: { templates: { blank: { extends: 'blank' } } } },
            }),
        },
    ];
    try
    {
        for (const content of brokenCases)
        {
            state.gameContent = content;
            const fallback = BlankCardDefaults();
            assert.equal(fallback.name, 'New card');
            assert.equal(fallback.type, 'skill');
            assert.equal(Object.hasOwn(fallback, '$note'), false);
        }
    }
    finally
    {
        state.gameContent = saved;
    }
});
