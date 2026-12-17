// The Triggers section (E6): its rows, the edits + Add and the toggles make to the card, and that
// the section is shown in the card sections and Window > Card sections.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { VOCAB_KINDS, VocabEntries, VocabEntry } from '../src/model/ruleVocab.js';
import { balance } from '../src/content/balance.js';

const HIGHLIGHT = balance.combatRules.handGlow.triggerFlag;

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

test('the amount, target, event, cadence and limit edits change the card cleanly', () =>
{
    const card = cardWithTrigger();
    edits.SetTriggerCount(card, 0, 0, 'amount', 9);
    edits.SetTriggerTarget(card, 0, 0, 'enemy');
    edits.SetTriggerCadence(card, 0, 'perCombat', { perCombat: 3 });
    const [trigger] = card.triggers;
    assert.equal(trigger.do[0].amount, 9);
    assert.equal(trigger.do[0].target, 'enemy');
    assert.equal(trigger.limitPerCombat, 3);
    assert.equal(trigger.limitPerTurn, undefined);
    assert.equal(trigger.once, undefined);
    edits.SetTriggerCadence(card, 0, 'perTurn', { perTurn: 2 });
    assert.equal(trigger.limitPerTurn, 2);
    assert.equal(trigger.limitPerCombat, undefined);
    edits.SetTriggerCadence(card, 0, 'both', { perTurn: 2, perCombat: 2 });
    assert.equal(trigger.limitPerTurn, 2);
    assert.equal(trigger.limitPerCombat, 3, 'perCombat stays strictly greater than perTurn');
    edits.SetTriggerLimitCount(card, 0, 'limitPerTurn', 4);
    assert.equal(trigger.limitPerTurn, 4);
    assert.equal(trigger.limitPerCombat, 5);
    edits.SetTriggerCadence(card, 0, 'unlimited');
    assert.equal(trigger.once, undefined);
    assert.equal(trigger.limitPerTurn, undefined);
    assert.equal(trigger.limitPerCombat, undefined);
    edits.SetTriggerEvent(card, 0, OTHER_EVENT);
    assert.equal(card.triggers[0].on, OTHER_EVENT);
    assert.equal(card.triggers[0].if, undefined, 'the old event preset leaves with it');
});

test('triggered effects can be swapped, added, duplicated, reordered, and configured dynamically', async () =>
{
    const { state } = await import('../tools/score-studio/studio/studioState.js');
    const { AttributeChoices } = await import('../tools/score-studio/studio/dynamicChoices.js');
    const card = cardWithTrigger();
    edits.ReplaceTriggerEffect(card, 0, 0, 'effect:changeAttribute');
    assert.equal(card.triggers[0].do[0].op, 'changeAttribute');
    assert.equal(card.triggers[0].do[0].target, 'self');
    assert.ok(card.triggers[0].do[0].attribute, 'default attribute loaded from attributes.json');
    edits.SetTriggerEffectField(card, 0, 0, 'thisTurn', true);
    edits.SetTriggerCount(card, 0, 0, 'amount', -2, 'signedAmount');
    assert.equal(card.triggers[0].do[0].amount, -2);
    assert.equal(card.triggers[0].do[0].thisTurn, true);
    edits.AddTriggerEffect(card, 0, 'effect:draw');
    assert.deepEqual(card.triggers[0].do.map(effect => effect.op), ['changeAttribute', 'draw']);
    edits.MoveTriggerEffect(card, 0, 1, -1);
    assert.deepEqual(card.triggers[0].do.map(effect => effect.op), ['draw', 'changeAttribute']);
    edits.DuplicateTriggerEffect(card, 0, 0);
    assert.equal(card.triggers[0].do.length, 3);
    edits.DuplicateTriggerIn(card, 0);
    assert.equal(card.triggers.length, 2);
    edits.MoveTriggerIn(card, 1, -1);
    assert.equal(card.triggers.length, 2);

    const prevGameContent = state.gameContent;
    state.gameContent = {
        ...(prevGameContent || {}),
        'games/ashenspire/content/attributes.json': [
            { id: 'might', label: 'Might', shortLabel: 'MGT', order: 1 },
            { id: 'mind', label: 'Mind', shortLabel: 'MND', order: 2 },
        ],
    };
    try
    {
        const attrs = AttributeChoices();
        assert.deepEqual(attrs.map(choice => choice.value), ['might', 'mind']);
        assert.deepEqual(attrs.map(choice => choice.label), ['Might', 'Mind']);
    }
    finally
    {
        state.gameContent = prevGameContent;
    }
});

test('the default trigger effect catalog includes changeAttribute and groups ops by category', async () =>
{
    const { TriggerEffectChoices } = await import(
        '../tools/score-studio/studio/workspace/inspector/triggerEffectChoices.js'
    );
    const catalog = TriggerEffectChoices();
    const attrChoice = catalog.find(choice => choice.value === 'effect:changeAttribute');
    assert.ok(attrChoice, 'changeAttribute is present in the default trigger effect catalog');
    assert.equal(attrChoice.groupId, 'attributes');
    assert.ok(catalog.some(choice => choice.value === 'effect:block' && choice.groupId === 'defense'));
    assert.ok(catalog.some(choice => choice.value === 'effect:draw' && choice.groupId === 'cards'));
    assert.ok(!catalog.some(choice => choice.value === 'effect:moveCards'));
    assert.ok(!catalog.some(choice => choice.value === 'effect:completeCombatAction'));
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

test('IF combinator (ALL/ANY), per-chip NOT negation, advanced fields, CP delta, and preview work', async () =>
{
    const { TriggerFilterWords } = await import('../tools/score-studio/studio/triggerWords.js');
    const { CardEffectChoices } = await import(
        '../tools/score-studio/studio/workspace/inspector/triggerEffectChoices.js'
    );
    const card = cardWithTrigger();
    edits.AddTagFilter(card, 0, 'card', 'school:fire');
    edits.AddConditionPredicate(card, 0, { p: 'hasStatus', of: 'owner', status: 'strength' });
    edits.SetIfCombinator(card, 0, 'any');
    assert.equal(card.triggers[0].if.p, 'any');
    edits.ToggleIfPredicateNegation(card, 0, 1);
    assert.equal(card.triggers[0].if.preds[1].p, 'not');
    assert.match(TriggerFilterWords(card.triggers[0]), /is not tagged school:fire/);

    edits.SetTriggerAdvancedField(card, 0, 'chance', 50);
    edits.SetTriggerAdvancedField(card, 0, 'limitPerAction', 2);
    edits.SetTriggerAdvancedField(card, 0, 'priority', 3);
    assert.equal(card.triggers[0].chance, 0.5);
    assert.equal(card.triggers[0].limitPerAction, 2);
    assert.equal(card.triggers[0].priority, 3);

    const [row] = model.TriggerRows(card);
    assert.equal(row.combinator, 'any');
    assert.equal(row.conditions[1].negated, true);
    assert.equal(row.advanced.chancePct, 50);
    assert.equal(row.advanced.limitPerAction, 2);
    assert.equal(row.advanced.priority, 3);
    assert.equal(row.advanced.hasAny, true);
    assert.ok(row.previewText.length > 0, 'live preview sentence is populated');

    edits.SetTriggerAdvancedField(card, 0, 'chance', 100);
    edits.SetTriggerAdvancedField(card, 0, 'limitPerAction', 0);
    edits.SetTriggerAdvancedField(card, 0, 'priority', 0);
    assert.equal(card.triggers[0].chance, undefined);
    assert.equal(card.triggers[0].limitPerAction, undefined);
    assert.equal(card.triggers[0].priority, undefined);

    edits.SetTriggerAdvancedField(card, 0, HIGHLIGHT, true);
    assert.equal(card.triggers[0][HIGHLIGHT], true);
    assert.equal(model.TriggerRows(card)[0].advanced[HIGHLIGHT], true);
    edits.SetTriggerAdvancedField(card, 0, HIGHLIGHT, false);
    assert.equal(card.triggers[0][HIGHLIGHT], undefined);

    const cardCatalog = CardEffectChoices();
    assert.ok(cardCatalog.some(choice => choice.value === 'effect:changeAttribute' && choice.groupId === 'attributes'));
});

test('UpdateIfPredicateField updates condition parameters in place and preserves NOT negation', () =>
{
    const card = cardWithTrigger();
    edits.AddConditionPredicate(card, 0, { p: 'hasStatus', of: 'owner', status: 'frail', atLeast: 1 });
    edits.ToggleIfPredicateNegation(card, 0, 1);
    edits.UpdateIfPredicateField(card, 0, 1, { status: 'weak', atLeast: 3 });
    assert.equal(card.triggers[0].if.preds[1].p, 'not', 'NOT wrapper preserved');
    assert.equal(card.triggers[0].if.preds[1].pred.status, 'weak');
    assert.equal(card.triggers[0].if.preds[1].pred.atLeast, 3);
    edits.UpdateIfPredicateField(card, 0, 1, { atLeast: undefined });
    assert.equal(card.triggers[0].if.preds[1].pred.atLeast, undefined);
});

test('TriggerRows emits contextual engine warnings with 1-click quick fixes', () =>
{
    const emptyCard = {
        id: 'fixture.warn.empty',
        triggers: [{ on: 'playerTurnEnd', do: [] }],
    };
    const [emptyRow] = model.TriggerRows(emptyCard);
    assert.ok(emptyRow.warnings.some(w => w.code === 'emptyEffects' && w.fix?.action === 'addEffect'));

    const untargetedCard = {
        id: 'fixture.warn.target',
        triggers: [{
            on: 'playerTurnEnd',
            do: [
                { op: 'damage', target: 'enemy', amount: 4 },
                { op: 'changeAttribute', target: 'self', attribute: 'nonexistentStat', amount: 1 },
                { op: 'enterStance', target: 'self', stance: 'nonexistentStance' },
            ],
        }],
    };
    const [warnRow] = model.TriggerRows(untargetedCard);
    const enemyWarn = warnRow.warnings.find(w => w.code === 'untargetedEnemy');
    assert.ok(enemyWarn, 'warns on target: enemy during untargeted playerTurnEnd event');
    assert.equal(enemyWarn.fix.action, 'setTarget');
    assert.equal(enemyWarn.fix.target, 'randomEnemy');
    assert.ok(warnRow.warnings.some(w => w.code === 'missingAttribute'));
    assert.ok(warnRow.warnings.some(w => w.code === 'missingStance'));
});

test('TriggerTemplateChoices & AddTriggerTemplateTo stamp dynamic 1-click recipes', () =>
{
    const choices = edits.TriggerTemplateChoices();
    assert.ok(choices.length >= 4);
    const card = { id: 'fixture.tpl', effects: [] };
    assert.equal(edits.AddTriggerTemplateTo(card, 'damageAttr'), true);
    assert.equal(card.triggers.length, 1);
    assert.equal(card.triggers[0].on, 'damageDealt');
    assert.equal(card.triggers[0].limitPerCombat, 2);
    assert.equal(card.triggers[0].do[0].op, 'changeAttribute');
    assert.ok(card.triggers[0].do[0].attribute, 'uses dynamic first attribute');
    assert.equal(edits.AddTriggerTemplateTo(card, 'blockCounter'), true);
    assert.equal(card.triggers[1].do[0].target, 'randomEnemy');
});

test('inStance condition choices list live in-game combat stances and update dynamically', async () =>
{
    const {
        CombatStanceChoices,
        CombatStanceLabel,
        StanceChoices,
    } = await import('../tools/score-studio/studio/dynamicChoices.js');
    const { ApprovedStanceList } = await import('../tools/score-studio/studio/stanceTags.js');
    const {
        ApplyStudioStanceOverrides,
    } = await import('../tools/score-studio/studio/studioCore.js');
    const { state } = await import('../tools/score-studio/studio/studioState.js');
    const { TriggerFilterWords } = await import('../tools/score-studio/studio/triggerWords.js');

    const shippedStanceIds = ApprovedStanceList()
        .filter(entry => entry.kind !== 'tag' && entry.enabled !== false)
        .map(entry => entry.id);
    const initial = CombatStanceChoices();
    const initialIds = initial.map(choice => choice.value);
    assert.deepEqual(initialIds, shippedStanceIds);
    assert.ok(!initialIds.includes('bulwark'));
    assert.ok(!initialIds.includes('gorefire'));
    assert.ok(!initialIds.includes('counter'));
    assert.ok(StanceChoices().some(choice => choice.value === 'gorefire'));
    assert.equal(CombatStanceLabel('gorefire'), 'Gorefire Stance');

    const prevGameContent = state.gameContent;
    try
    {
        ApplyStudioStanceOverrides([
            { id: 'attack', kind: 'stance', enabled: true, name: 'Attack' },
            { id: 'guardStance', kind: 'stance', enabled: true, name: 'Defense' },
            { id: 'smash', kind: 'stance', enabled: false, name: 'Smash' },
            { id: 'skill', kind: 'stance', enabled: true, name: 'Skill' },
            { id: 'parry', kind: 'stance', enabled: true, name: 'Parry' },
            { id: 'rebuttal', kind: 'tag', enabled: true, name: 'Rebuttal', maneuver: 'rebuttal' },
        ]);
        const live = CombatStanceChoices();
        assert.deepEqual(live.map(choice => choice.value), ['attack', 'guardStance', 'skill', 'parry']);
        assert.deepEqual(
            live.map(choice => choice.label),
            ['Attack', 'Defense', 'Skill', 'Parry'],
        );

        const card = cardWithTrigger();
        edits.AddConditionPredicate(card, 0, { p: 'inStance', of: 'owner', stance: 'parry' });
        const [row] = model.TriggerRows(card);
        assert.equal(row.conditions[1].label, 'In Parry stance');
        assert.match(TriggerFilterWords(card.triggers[0]), /you are in Parry stance/);

        ApplyStudioStanceOverrides(null);
        state.gameContent = {
            ...(prevGameContent || {}),
            'games/ashenspire/bundles/core/bundle.json': JSON.stringify({
                modules: {
                    stances: {
                        settings: {
                            triangle: {
                                stances: [
                                    { id: 'attack', kind: 'stance', enabled: true, name: 'Attack' },
                                    { id: 'lungeStance', kind: 'stance', enabled: true, name: 'Lunge' },
                                ],
                            },
                        },
                    },
                },
            }),
        };
        assert.deepEqual(
            CombatStanceChoices().map(choice => choice.value),
            ['attack', 'lungeStance'],
        );
        assert.equal(CombatStanceLabel('lungeStance'), 'Lunge');

        state.gameContent = {
            ...(prevGameContent || {}),
            'games/ashenspire/bundles/core/bundle.json': JSON.stringify({
                modules: { progression: { settings: { cardRanks: true } } },
            }),
        };
        assert.deepEqual(
            CombatStanceChoices().map(choice => choice.value),
            shippedStanceIds,
        );
    }
    finally
    {
        ApplyStudioStanceOverrides(null);
        state.gameContent = prevGameContent;
    }
});
