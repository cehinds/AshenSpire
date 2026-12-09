// Unit tests for the procedural Content Generator (decks, loadouts, classes, enemies, tags,
// weapons, armors, relics) and its Score Studio menu wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    GenerateClasses,
    GenerateDecks,
    GenerateEnemies,
    GenerateEquipment,
    GenerateLoadouts,
    GenerateTags,
    MergeCustomTagsDocument,
} from '../tools/score-studio/studio/contentGeneratorModel.js';
import { GenerateCardBatch } from '../src/model/cardGenerator.js';
import { GenerateItemBatch } from '../src/model/itemGenerator.js';
import menuMap from '../tools/score-studio/studio/workspace/menus/menuMap.json' with { type: 'json' };
import generatorConfig from '../tools/score-studio/studio/contentGenerator.json' with { type: 'json' };
import { StudioText } from '../tools/score-studio/studioText.js';

const fixture = JSON.parse(
    readFileSync(new URL('./fixtures/content-generator.json', import.meta.url), 'utf8'),
);

function mockGenerateCards(criteria)
{
    return GenerateCardBatch(
        {
            ...criteria,
            idPrefix: 'testCard',
        },
    );
}

function mockGenerateItems(criteria)
{
    return GenerateItemBatch(
        {
            ...criteria,
            idPrefix: 'testItem',
        },
    );
}

test('GenerateDecks is deterministic and fills missing cards when configured', () =>
{
    const criteria = {
        count: 3,
        seed: fixture.seed,
        classId: 'cls_alpha',
        archetype: 'aggro',
        deckSize: 8,
        maxCopies: 1,
        cardSource: 'existingOrGenerate',
        setActiveFirst: true,
    };
    const context = {
        cards: fixture.sampleCards,
        classIds: fixture.sampleClassIds,
        generateCards: mockGenerateCards,
    };
    const first = GenerateDecks(criteria, context);
    const second = GenerateDecks(criteria, context);

    assert.equal(first.decks.length, 3);
    assert.deepEqual(first.decks, second.decks);
    assert.equal(first.decks[0].isActiveDeckList, true);
    assert.equal(first.decks[1].isActiveDeckList, false);
    assert.ok(first.cards.length > 0, 'generates missing cards to fill deck size');
    for (const deck of first.decks)
    {
        assert.equal(deck.assignedClassId, 'cls_alpha');
        assert.ok(deck.cardIds.length >= 6);
    }
});

test('GenerateLoadouts composes requested weapon, armor, and relic counts', () =>
{
    const result = GenerateLoadouts(
        {
            count: 2,
            seed: fixture.seed,
            classId: 'cls_beta',
            weaponCount: 1,
            armourCount: 1,
            relicCount: 3,
            itemSource: 'existingOrGenerate',
        },
        {
            items: fixture.sampleItems,
            classIds: fixture.sampleClassIds,
            generateItems: mockGenerateItems,
        },
    );

    assert.equal(result.loadouts.length, 2);
    assert.ok(result.items.length >= 2, 'generates extra relics beyond the 2 sample relics');
    for (const loadout of result.loadouts)
    {
        assert.equal(loadout.assignedClassId, 'cls_beta');
        assert.equal(loadout.itemKeys.length, 5);
    }
});

test('GenerateClasses builds custom classes and linked starter decks and loadouts', () =>
{
    const result = GenerateClasses(
        {
            count: 2,
            seed: fixture.seed,
            archetype: 'guardian',
            minHp: 70,
            maxHp: 90,
            includeStarterKit: true,
        },
        {
            cards: fixture.sampleCards,
            items: fixture.sampleItems,
            generateCards: mockGenerateCards,
            generateItems: mockGenerateItems,
        },
    );

    assert.equal(result.classes.length, 2);
    assert.equal(result.decks.length, 2);
    assert.equal(result.loadouts.length, 2);
    for (let index = 0; index < result.classes.length; index += 1)
    {
        const cls = result.classes[index];
        assert.equal(cls._custom, true);
        assert.equal(cls.deckId, result.decks[index].id);
        assert.equal(result.decks[index].assignedClassId, cls.id);
        assert.equal(result.loadouts[index].assignedClassId, cls.id);
        assert.ok(cls.maxHp >= 20 && cls.maxHp <= 300);
        assert.match(cls.tint, /^#[0-9a-f]{6}$/i);
    }
});

test('GenerateEnemies builds enemy rosters with attributes, gear, and AI moves', () =>
{
    const result = GenerateEnemies(
        {
            count: 3,
            seed: fixture.seed,
            role: 'enemy',
            tier: 'elite',
            archetype: 'bruiser',
            minLevel: 2,
            maxLevel: 5,
            deckSize: 4,
            equipFromPool: true,
        },
        {
            cards: fixture.sampleCards,
            items: fixture.sampleItems,
            attributeIds: fixture.sampleAttributeIds,
            generateCards: mockGenerateCards,
            generateItems: mockGenerateItems,
        },
    );

    assert.equal(result.characters.length, 3);
    for (const enemy of result.characters)
    {
        assert.equal(enemy.enemy, true);
        assert.equal(enemy.tier, 'elite');
        assert.equal(enemy.enemyProfile.tier, 'elite');
        assert.equal(enemy.enemyProfile.moves.length, 4);
        assert.equal(enemy.deck.entries.length, 4);
        assert.ok(enemy.loadout.mainHand);
        assert.ok(enemy.loadout.armor);
        for (const attr of fixture.sampleAttributeIds)
        {
            assert.ok(enemy.attributes[attr] >= 1);
        }
    }
});

test('GenerateTags creates valid custom tags and merges without overwriting existing tags', () =>
{
    const generated = GenerateTags(
        {
            count: 4,
            seed: fixture.seed,
            theme: 'elemental',
            includeMembers: true,
            includeEffects: true,
            includeTriggers: true,
        },
        {
            availableTags: fixture.sampleAvailableTags,
            existingTagIds: ['custom:existingOne'],
        },
    );

    assert.equal(generated.tags.length, 4);
    for (const tag of generated.tags)
    {
        assert.ok(tag.id.startsWith('custom:'));
        assert.ok(tag.members.length > 0);
        assert.ok(tag.effects.length > 0);
        assert.ok(Array.isArray(tag.triggers) && tag.triggers.length > 0);
    }

    const merged = MergeCustomTagsDocument(fixture.existingTagsDoc, generated.tags);
    assert.equal(merged.addedCount, 4);
    assert.equal(merged.document.tags.length, 5);
    assert.equal(merged.document.tags[0].id, 'custom:existingOne');
});

test('GenerateEquipment produces typed weapons, armors, and relics', () =>
{
    const context = { generateItems: mockGenerateItems };
    for (const kind of ['weapon', 'armour', 'relic'])
    {
        const result = GenerateEquipment(
            {
                count: 3,
                seed: fixture.seed,
                kind,
                rarity: 'uncommon',
                rank: 2,
            },
            context,
        );
        assert.equal(result.items.length, 3);
        for (const item of result.items)
        {
            assert.equal(item.kind, kind);
            assert.equal(item.rarity, 'uncommon');
        }
    }
});

test('Tools menu maps every content generator command and all dialog text keys resolve', () =>
{
    const toolCommands = new Set(
        (menuMap.menus.Tools || [])
            .map(row => (typeof row === 'object' ? row.command : null))
            .filter(Boolean),
    );
    for (const commandId of fixture.expectedMenuCommands)
    {
        assert.ok(toolCommands.has(commandId), `Tools menu includes ${commandId}`);
    }
    for (const key of Object.values(generatorConfig.text))
    {
        const resolved = StudioText(key);
        assert.notEqual(resolved, key, `StudioText resolves ${key}`);
    }
});
