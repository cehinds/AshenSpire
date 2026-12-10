import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { validateEffects } from '../src/model/validate/effectGrammar.js';
import { cardFaceLines } from '../src/model/cardFaceText.js';
import { CardDefinitionToScoreFace } from '../src/model/cardUpgradeCp.js';

function memoryStorage()
{
    const store = new Map();
    return {
        getItem: (key) => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: (key) => store.delete(key),
    };
}

globalThis.localStorage ??= memoryStorage();
globalThis.location ??= { search: '', pathname: '/tools/score-studio/', href: 'http://localhost/' };
globalThis.addEventListener ??= () => {};

await import('../tools/score-studio/studio/cardEdit.js');
const { NewEffect } = await import('../tools/score-studio/studio/featureDefaults.js');
const { TextFromEffects } = await import('../tools/score-studio/studio/effectText.js');
const {
    CardEffectChoices,
    TriggerEffectChoices,
} = await import('../tools/score-studio/studio/workspace/inspector/triggerEffectChoices.js');
const { EffectRows } = await import(
    '../tools/score-studio/studio/workspace/inspector/effectsViewModel.js'
);
const {
    AddTriggerTo,
    SetTriggerEvent,
    SetTriggerExhaustMode,
} = await import('../tools/score-studio/studio/workspace/inspector/triggersEdits.js');
const {
    TriggerRows,
    TriggeredEffectRows,
} = await import('../tools/score-studio/studio/workspace/inspector/triggersModel.js');

const fixture = JSON.parse(readFileSync(
    new URL('./fixtures/studio-exhaust-recurring-trigger.json', import.meta.url),
));

function registriesWithFixture()
{
    const tagRows = fixture.cards.flatMap((card) => fixture.tags.map((tagId) => (
        {
            family: 'card',
            scope: '',
            objectId: card.id,
            tagId,
        }
    )));
    return createRegistries({
        ...contentBundle,
        cards: [...contentBundle.cards, ...fixture.cards],
        tagging: [...contentBundle.tagging, ...tagRows],
    });
}

function makeInstance(cardId, index = 0)
{
    return {
        instanceId: `${cardId}#${index}`,
        cardId,
        upgraded: false,
    };
}

function startFight(registries, handCardIds)
{
    const deck = Array.from(
        { length: 10 },
        (_, index) => makeInstance(fixture.cards[0].id, `d${index}`),
    );
    const combat = createCombat({
        registries,
        gameProfile: registries.gameProfile,
        rng: createRng(17),
        enemyIds: [fixture.enemyId],
        player: {
            classId: 'reaver',
            hp: 500,
            maxHp: 500,
            maxStamina: 50,
            stamina: 40,
            maxMana: 50,
            mana: 40,
            energyMax: 50,
            drawPerTurn: 5,
            deck,
        },
    });
    combat.piles.hand = handCardIds.map((id, index) => makeInstance(id, index));
    combat.player.block = 0;
    return combat;
}

test('engine: playing a card with exhaust self gains Block and moves that card to exhaust pile', () =>
{
    const registries = registriesWithFixture();
    const combat = startFight(registries, ['test.exhaustSelfPlay']);
    const playedId = combat.piles.hand[0].instanceId;

    dispatch(combat, {
        type: 'playCard',
        cardInstanceId: playedId,
    });

    assert.ok(combat.player.block >= 1);
    assert.ok(combat.piles.exhaust.some((card) => card.instanceId === playedId));
    assert.ok(!combat.piles.discard.some((card) => card.instanceId === playedId));
    assert.ok(combat.eventLog.some(
        (event) => event.type === 'cardExhausted' && event.cardInstanceId === playedId,
    ));
});

test('engine: card trigger with exhaust self gains Block and exhausts that card from hand', () =>
{
    const registries = registriesWithFixture();
    const combat = startFight(registries, ['test.exhaustSelfTrigger']);
    const triggerCardId = combat.piles.hand[0].instanceId;

    dispatch(combat, { type: 'endTurn' });

    assert.ok(combat.piles.exhaust.some((card) => card.instanceId === triggerCardId));
    assert.ok(!combat.piles.discard.some((card) => card.instanceId === triggerCardId));
    assert.ok(combat.eventLog.some(
        (event) => event.type === 'blockGained' && event.amount >= 1,
    ));
    assert.ok(combat.eventLog.some(
        (event) => event.type === 'cardExhausted' && event.cardInstanceId === triggerCardId,
    ));
});

test('engine: recurring effect fires again at the start of the next turn even after exhaust self', () =>
{
    const registries = registriesWithFixture();
    const combat = startFight(registries, ['test.recurringBlockExhaust']);
    const cardId = combat.piles.hand[0].instanceId;

    dispatch(combat, {
        type: 'playCard',
        cardInstanceId: cardId,
    });

    assert.ok(combat.player.block >= 3);
    assert.ok(combat.piles.exhaust.some((card) => card.instanceId === cardId));
    assert.equal(combat.player.recurringBuffs?.length, 1);

    const logBeforeTurnEnd = combat.eventLog.length;
    dispatch(combat, { type: 'endTurn' });

    const nextTurnBlockEvents = combat.eventLog
        .slice(logBeforeTurnEnd)
        .filter((event) => event.type === 'blockGained' && event.amount >= 3);
    assert.ok(nextTurnBlockEvents.length >= 1, 'recurring Block should fire on next turn start');
});

test('validation: accepts exhaust self and recurring booleans, rejects non-booleans', () =>
{
    const errors = [];
    const vctx = {
        err: (path, msg) => errors.push(`${path}: ${msg}`),
        ids: {
            statuses: new Set(['weak']),
            cards: new Set([fixture.cards[0].id]),
            stances: new Set(['bulwark']),
            classes: new Set(['reaver']),
            relics: new Set([]),
            flasks: new Set([]),
            encounters: new Set([]),
        },
        tags: new Set([]),
    };

    validateEffects(
        [
            { op: 'block', target: 'self', amount: 1, recurring: true },
            { op: 'exhaust', self: true },
        ],
        'effects',
        vctx,
    );
    assert.deepEqual(errors, []);

    validateEffects(
        [
            { op: 'block', target: 'self', amount: 1, recurring: 'yes' },
            { op: 'exhaust', self: 1 },
        ],
        'effects',
        vctx,
    );
    assert.equal(errors.length, 2);
});

test('cardFaceLines, TextFromEffects, and CP scoring handle exhaust self and recurring', () =>
{
    const registries = registriesWithFixture();
    const [playCard, , recurringCard] = fixture.cards;

    assert.equal(TextFromEffects(playCard), 'Gain {block} Block. Exhaust this card.');
    assert.equal(
        TextFromEffects(recurringCard),
        'Every turn: Gain {block} Block. Exhaust this card.',
    );

    const playFace = cardFaceLines(playCard, null, registries);
    assert.ok(playFace?.some((line) => line.html.includes('Exhaust this card')));

    const recurringFace = cardFaceLines(recurringCard, null, registries);
    assert.ok(recurringFace?.some((line) => line.html.includes('Every turn:')));
    assert.ok(recurringFace?.some((line) => line.html.includes('Exhaust this card')));

    const playScoreFace = CardDefinitionToScoreFace(playCard, { registries });
    assert.equal(playScoreFace.cull, 0);
    assert.ok(playScoreFace.kw.includes('exhaust'));

    const recurringScoreFace = CardDefinitionToScoreFace(recurringCard, { registries });
    assert.ok(recurringScoreFace.tags.includes('trait:recurring'));
    assert.ok(recurringScoreFace.kw.includes('exhaust'));
});

test('Studio pickers, view-models, and trigger edits support exhaust self, recurring, and condition sync', () =>
{
    assert.ok(CardEffectChoices().some((choice) => choice.value === 'effect:exhaustSelf'));
    assert.ok(TriggerEffectChoices().some((choice) => choice.value === 'effect:exhaustSelf'));
    assert.deepEqual(NewEffect({}, 'exhaustSelf'), { op: 'exhaust', self: true });

    const card = structuredClone(fixture.cards[2]);
    const effectRows = EffectRows(card, {
        scoreOf: () => ({ parts: {}, face: {} }),
        rowsOf: () => [],
        chipsOf: () => [],
        hpCostOf: () => ({}),
        faceAmountOf: (def, index) => def.effects[index]?.amount,
        formatScore: (value) => `${value}`,
        statusWeightOf: () => 0,
        statusIds: () => [],
        tipOf: () => '',
        warningOf: () => null,
    });
    assert.equal(effectRows[0].recurring, true);
    assert.equal(effectRows[0].canRecur, true);
    assert.equal(effectRows[1].name, 'Exhaust Self');
    assert.equal(effectRows[1].exhaustMode, 'self');
    assert.equal(effectRows[1].count, null);
    assert.equal(effectRows[1].canRecur, false);

    const triggerCard = {
        id: 'test.syncCard',
        name: 'Sync Card',
        effects: [],
        keywords: [],
        tags: [],
    };
    AddTriggerTo(triggerCard, 'cardPlayed', 'effect:damage');
    assert.equal(triggerCard.triggers[0].do[0].target, 'enemy');

    SetTriggerEvent(triggerCard, 0, 'playerTurnEnd');
    assert.equal(triggerCard.triggers[0].do[0].target, 'randomEnemy');

    triggerCard.triggers[0].do.push({ op: 'exhaust', amount: 1 });
    SetTriggerExhaustMode(triggerCard, 0, 1, 'self');
    assert.deepEqual(triggerCard.triggers[0].do[1], { op: 'exhaust', self: true });

    const [tRow] = TriggerRows(triggerCard);
    assert.equal(tRow.effects[1].name, 'Exhaust Self');
    assert.equal(tRow.effects[1].exhaustMode, 'self');
    assert.equal(tRow.effects[1].count, null);

    const syncedEffects = TriggeredEffectRows(triggerCard);
    assert.equal(syncedEffects.length, 2);
    assert.equal(syncedEffects[1].name, 'Exhaust Self');
    assert.match(syncedEffects[0].conditionText, /Your turn ends/i);
});
