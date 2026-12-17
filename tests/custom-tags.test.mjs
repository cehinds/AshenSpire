// Custom composite tags: ExpandCustomTags parity across resolveCard, combat play,
// CP scoring, card face text, and the Score Studio Add feature picker.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { contentBundle } from '../src/content/index.js';
import { createRegistries, resolveCard } from '../src/model/registries.js';
import { createCombat, dispatch } from '../src/engine/combat.js';
import { createRng } from '../src/engine/rng.js';
import { CardDefinitionToScoreFace } from '../src/model/cardUpgradeCp.js';
import { CombatPower, ScoreCard } from '../src/model/combatPower.js';
import { scoring } from '../src/content/generated/scoring.js';
import { cardFaceLines } from '../src/model/cardFaceText.js';
import {
    ExpandCustomTags,
    SetActiveCustomTags,
} from '../src/model/customTags.js';
import { botCardTargetId } from '../tools/simbot.mjs';

const SWEEP_SMASH = {
    id: 'custom:sweepSmash',
    name: 'Sweep Smash',
    icon: 'smash',
    members: [
        'maneuver:sweep',
        'maneuver:smash',
    ],
    effects: [
        {
            op: 'damage',
            target: 'enemy',
            amount: 3,
        },
    ],
};
const CUSTOM_CONFIG = { tags: [SWEEP_SMASH] };

function memoryStorage()
{
    const store = new Map();
    return {
        getItem: key => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: key => store.delete(key),
    };
}

globalThis.localStorage ??= memoryStorage();
globalThis.location ??= { search: '', pathname: '/tools/score-studio/' };
globalThis.addEventListener ??= () => {};

const { TagOptions } = await import('../tools/score-studio/studio/addFeatureList.js');

after(() =>
{
    SetActiveCustomTags(null);
});

function sampleCard(extraTags, extraEffects = [])
{
    const base = createRegistries(contentBundle);
    const template = base.cards.all().find(card => card.type === 'attack' && card.effects?.length);
    const card = {
        ...template,
        name: 'Composite Test Card',
        cost: 1,
        staminaCost: 1,
        manaCost: 0,
        costRule: 'fixed',
        target: 'enemy',
        tags: [
            'camp:physical',
            'source:weapon',
            ...extraTags,
        ],
        cardTags: [
            'kind.attack',
            'camp:physical',
            'source:weapon',
            ...extraTags,
        ],
        effects: [
            {
                op: 'damage',
                target: 'enemy',
                amount: 4,
            },
            ...extraEffects,
        ],
        textTemplate: 'Deal {damage} damage.',
    };
    delete card.gradeProfiles;
    delete card.abilityRank;
    delete card.legacyFace;
    return card;
}

function playAndMeasureEnemyHp(card, customTagsConfig)
{
    const base = createRegistries(contentBundle);
    const registries = {
        ...base,
        balance: {
            ...base.balance,
            customTags: customTagsConfig,
        },
        cards: {
            ...base.cards,
            get: id => id === card.id ? card : base.cards.get(id),
            has: id => id === card.id || base.cards.has(id),
        },
    };
    const deck = Array.from({ length: 10 }, (_, index) => ({
        instanceId: `c${index}`,
        cardId: card.id,
        upgraded: false,
    }));
    const combat = createCombat({
        registries,
        rng: createRng(11),
        player: {
            id: 'p1',
            classId: 'reaver',
            maxHp: 80,
            hp: 80,
            maxMana: 10,
            mana: 10,
            maxStamina: 10,
            stamina: 10,
            energyMax: 10,
            drawPerTurn: 5,
            relicIds: [],
            deck,
        },
        enemyIds: [contentBundle.enemies[0].id],
    });
    combat.enemies[0].hp = combat.enemies[0].maxHp = 200;
    combat.enemies[0].block = 0;
    const handCard = combat.piles.hand[0];
    const targetId = botCardTargetId(registries, combat, handCard, combat.enemies[0].id);
    dispatch(combat, {
        type: 'playCard',
        cardInstanceId: handCard.instanceId,
        targetId,
    });
    return combat.enemies[0].hp;
}

test('ExpandCustomTags expands members and effects idempotently and guards cycles', () =>
{
    const raw = sampleCard(['custom:sweepSmash']);
    const expanded = ExpandCustomTags(raw, CUSTOM_CONFIG);
    assert.ok(expanded.tags.includes('maneuver:sweep'));
    assert.ok(expanded.tags.includes('maneuver:smash'));
    assert.equal(expanded.effects.length, 2);
    assert.equal(expanded.effects[1].amount, 3);
    assert.equal(raw.effects.length, 1, 'source card is never mutated');
    assert.equal(ExpandCustomTags(expanded, CUSTOM_CONFIG), expanded, 'second call is idempotent');

    const cyclic = {
        tags: [
            {
                id: 'custom:a',
                members: ['custom:b'],
                effects: [{ op: 'draw', target: 'self', amount: 1 }],
            },
            { id: 'custom:b', members: ['custom:a'], effects: [] },
        ],
    };
    const cycleExpanded = ExpandCustomTags(sampleCard(['custom:a']), cyclic);
    assert.equal(cycleExpanded.effects.length, 2);
});

test('custom tag matches direct members + effects in resolveCard, combat, CP, and face', () =>
{
    const withCustom = sampleCard(['custom:sweepSmash']);
    const direct = sampleCard(SWEEP_SMASH.members, SWEEP_SMASH.effects);

    const base = createRegistries(contentBundle);
    const reg = {
        ...base,
        balance: {
            ...base.balance,
            customTags: CUSTOM_CONFIG,
        },
        cards: {
            ...base.cards,
            get: id => id === withCustom.id ? withCustom : base.cards.get(id),
            has: id => id === withCustom.id || base.cards.has(id),
        },
    };
    const resolved = resolveCard(reg, { instanceId: 'r0', cardId: withCustom.id, upgraded: false });
    assert.equal(resolved.effects.length, direct.effects.length);
    for (const member of SWEEP_SMASH.members)
    {
        assert.ok(resolved.tags.includes(member));
    }

    const hpWithCustom = playAndMeasureEnemyHp(withCustom, CUSTOM_CONFIG);
    const hpDirect = playAndMeasureEnemyHp(direct, { tags: [] });
    const hpBase = playAndMeasureEnemyHp(sampleCard([]), { tags: [] });
    assert.equal(hpWithCustom, hpDirect, 'combat damage matches direct members + effects');
    assert.ok(hpWithCustom < hpBase, 'custom tag effect dealt extra damage in combat');

    SetActiveCustomTags(CUSTOM_CONFIG);
    const customFace = CardDefinitionToScoreFace(withCustom, { scoring });
    const directFace = CardDefinitionToScoreFace(direct, { scoring });
    const baseFace = CardDefinitionToScoreFace(sampleCard([]), { scoring });
    const customCp = CombatPower(ScoreCard(customFace, scoring).raw, withCustom.rarity, scoring);
    const directCp = CombatPower(ScoreCard(directFace, scoring).raw, direct.rarity, scoring);
    const baseCp = CombatPower(ScoreCard(baseFace, scoring).raw, withCustom.rarity, scoring);
    assert.equal(customCp, directCp, 'CP matches direct members + effects');
    assert.ok(customCp > baseCp, 'CP increased when custom tag added');

    const linesCustom = cardFaceLines(resolved, { registries: reg });
    const linesBase = cardFaceLines(sampleCard([]), { registries: base });
    assert.ok(linesCustom && linesBase);
    const textCustom = linesCustom.map(line => line.html).join(' ');
    const textBase = linesBase.map(line => line.html).join(' ');
    assert.notEqual(textCustom, textBase, 'card face text updates for expanded custom tag');
});

test('Add feature picker offers active custom tags like any tag', () =>
{
    SetActiveCustomTags(CUSTOM_CONFIG);
    const offered = TagOptions();
    const hit = offered.find(([value]) => value === 'tag:custom:sweepSmash');
    assert.ok(hit, 'custom tag is listed in TagOptions');
    assert.match(hit[1], /Sweep Smash/);
});
