// The Triggers section (E6): its rows, the edits + Add and the toggles make to the card, and that
// the section is shown in the card sections and Window > Card sections.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { VOCAB_KINDS, VocabEntries, VocabEntry } from '../src/model/ruleVocab.js';

const STUDIO_URL = '../tools/score-studio/';
const TRIGGERS_ID = 'E6';
const readJson = path => JSON.parse(readFileSync(
    fileURLToPath(new URL(STUDIO_URL + path, import.meta.url)),
    'utf8',
));
const inspector = readJson('studio/workspace/config/inspector.json');
const panes = readJson('studio/workspace/config/panes.json');
const menuMap = readJson('studio/workspace/menus/menuMap.json');
const tools = readJson('studio/workspace/config/sectionTools.json');
const words = readJson('studioText/workspaceInspector.json');
const triggerConfig = readJson('studio/config/cardTriggers.json');

const store = new Map();
globalThis.localStorage ??= {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
};
globalThis.location ??= {
    pathname: '/',
    search: '',
    href: 'http://localhost/',
};
await import('../tools/score-studio/studio/cardEdit.js');
const model = await import('../tools/score-studio/studio/workspace/inspector/triggersModel.js');
const edits = await import('../tools/score-studio/studio/workspace/inspector/triggersEdits.js');

const DAMAGE_EVENT = 'hpLost';
const OTHER_EVENT = 'cardPlayed';

function plainCard()
{
    return {
        id: 'fixture.trigger.inspector',
        tags: [],
        keywords: [],
        effects: [
            {
                op: 'block',
                target: 'self',
                amount: 4,
            },
        ],
    };
}

function cardWithTrigger()
{
    const card = plainCard();
    edits.AddTriggerTo(card, DAMAGE_EVENT, 'effect:block');
    return card;
}

test('the Triggers section is shown, in the menu, with tools and code', () =>
{
    const pane = panes.panes.find(own => own.id === TRIGGERS_ID);
    assert.equal(pane.hidden, undefined);
    assert.ok(panes.cardSections.includes(TRIGGERS_ID));
    const inWindowMenu = menuMap.menus.Window.some(entry => entry.arg === TRIGGERS_ID);
    assert.ok(inWindowMenu);
    assert.equal(inspector.ids.triggers, TRIGGERS_ID);
    assert.deepEqual(tools.memory.keys[TRIGGERS_ID], ['triggers']);
    for (const list of ['withTools', 'withMore', 'withCode'])
    {
        assert.ok(inspector.sectionMenu[list].includes(TRIGGERS_ID), list);
    }
});

test('a card with no triggers has no rows', () =>
{
    assert.deepEqual(model.TriggerRows(plainCard()), []);
    assert.deepEqual(model.TriggerRows(null), []);
});

test('+ Add makes a trigger on the event, with its preset condition and one effect', () =>
{
    const card = plainCard();
    edits.AddTriggerTo(card, DAMAGE_EVENT, 'effect:block');
    assert.equal(card.triggers.length, 1);
    const [trigger] = card.triggers;
    assert.equal(trigger.on, DAMAGE_EVENT);
    assert.deepEqual(trigger.if, VocabEntry(VOCAB_KINDS.events, DAMAGE_EVENT).cardIf);
    assert.equal(trigger.do.length, 1);
    assert.equal(trigger.do[0].op, 'block');
    assert.equal(card.effects.length, 1, 'the card keeps its own effects');
});

test('a trigger reads as a row: event, effect, amount, target, switches', () =>
{
    const [row] = model.TriggerRows(cardWithTrigger());
    assert.equal(row.eventText, 'You take damage');
    const [effect] = row.effects;
    assert.equal(effect.id, 'block');
    assert.equal(effect.count.field, 'amount');
    assert.equal(effect.target, 'self');
    assert.deepEqual([row.once, row.perTurn, row.effects.length], [false, false, 1]);
});

test('the amount, target, event, once and per-turn edits change the card', () =>
{
    const card = cardWithTrigger();
    edits.SetTriggerCount(card, 0, 0, 'amount', 9);
    edits.SetTriggerTarget(card, 0, 0, 'enemy');
    edits.ToggleTriggerOnce(card, 0);
    edits.ToggleTriggerPerTurn(card, 0);
    const [trigger] = card.triggers;
    assert.equal(trigger.do[0].amount, 9);
    assert.equal(trigger.do[0].target, 'enemy');
    assert.equal(trigger.once, true);
    assert.equal(trigger.limitPerTurn, triggerConfig.newTrigger.limitPerTurn);
    edits.SetTriggerEvent(card, 0, OTHER_EVENT);
    assert.equal(card.triggers[0].on, OTHER_EVENT);
    assert.equal(card.triggers[0].if, undefined, 'the old event preset leaves with it');
    edits.ToggleTriggerOnce(card, 0);
    edits.ToggleTriggerPerTurn(card, 0);
    assert.equal(card.triggers[0].once, undefined);
    assert.equal(card.triggers[0].limitPerTurn, undefined);
});

test('every effect of a trigger is a row part, and one can be removed alone', () =>
{
    const card = cardWithTrigger();
    card.triggers[0].do.push({
        op: 'draw',
        amount: 2,
    });
    const [row] = model.TriggerRows(card);
    assert.deepEqual(row.effects.map(part => [part.doIndex, part.id]), [[0, 'block'], [1, 'draw']]);
    edits.RemoveTriggerEffect(card, 0, 0);
    assert.deepEqual(card.triggers[0].do.map(effect => effect.op), ['draw']);
});

test('a typed amount stays inside its range, and removing the last trigger drops the key', () =>
{
    assert.equal(edits.ClampTriggerCount('amount', 500), inspector.triggersSection.ranges.amount.max);
    assert.equal(edits.ClampTriggerCount('stacks', 0), inspector.triggersSection.ranges.stacks.min);
    const card = cardWithTrigger();
    edits.RemoveTriggerFrom(card, 0);
    assert.equal(card.triggers, undefined);
});

test('the event picker offers labelled engine events only', () =>
{
    const choices = model.TriggerEventChoices();
    assert.equal(
        choices.length,
        VocabEntries(VOCAB_KINDS.events).filter(entry => entry.pickerOrder !== undefined).length,
    );
    assert.ok(choices.every(choice => choice.label && choice.label !== choice.value));
});

test('the Triggers words exist', () =>
{
    for (const key of ['add', 'addTip', 'none', 'added', 'removed', 'onceTip', 'perTurnTip'])
    {
        assert.ok(words.triggers[key], key);
    }
});

test('tag filters join the trigger condition and can be removed one by one', () =>
{
    const card = cardWithTrigger();
    edits.AddTagFilter(card, 0, 'card', 'school:fire');
    assert.equal(card.triggers[0].if.p, 'all', 'the event preset and the filter are one all');
    edits.AddTagFilter(card, 0, 'target', 'undead');
    const [row] = model.TriggerRows(card);
    assert.deepEqual(
        row.filters.map(filter => [filter.kind, filter.tag]),
        [['card', 'school:fire'], ['target', 'undead']],
    );
    assert.deepEqual(card.triggers[0].if.preds[2], { p: 'entityTagIs', of: 'target', tag: 'undead' });
    edits.RemoveIfPredicate(card, 0, 1);
    edits.RemoveIfPredicate(card, 0, 1);
    assert.deepEqual(card.triggers[0].if, VocabEntry(VOCAB_KINDS.events, DAMAGE_EVENT).cardIf, 'one part is no all');
    edits.RemoveIfPredicate(card, 0, 0);
    assert.equal(card.triggers[0].if, undefined);
});

test('the trigger effect picker leaves out the card-zone moves and keeps discard', async () =>
{
    const { TriggerEffectChoices } = await import(
        '../tools/score-studio/studio/workspace/inspector/triggerEffectChoices.js'
    );
    const groups = {
        Effects: [
            ['effect:discard', 'Discard Cards'],
            ['effect:moveCards', 'Move Cards'],
            ['effect:modifyCards', 'Modify Cards'],
            ['effect:block', 'Block'],
        ],
    };
    const values = TriggerEffectChoices({ groupsOf: () => groups, recentOf: () => [] })
        .map(choice => choice.value);
    assert.deepEqual(values, ['effect:discard', 'effect:block']);
});
