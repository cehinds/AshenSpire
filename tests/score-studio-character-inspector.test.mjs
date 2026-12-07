// Unit tests for the unified Character Inspector models: custom character factory, live derived
// stats + formula breakdowns, sprite resolution, and Character Gallery filters.
// Uses synthetic fixture ids only (no game card/enemy/class ids).
import assert from 'node:assert/strict';
import { test } from 'node:test';

const STORE = new Map();
globalThis.localStorage ??= {
    getItem: (key) => STORE.get(key) ?? null,
    setItem: (key, value) => STORE.set(key, String(value)),
    removeItem: (key) => STORE.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };

const { CreateCustomCharacterRecord } = await import(
    '../tools/score-studio/studio/workspace/character/characterFactory.js'
);
const { ComputeCharacterDerivedStats } = await import(
    '../tools/score-studio/studio/workspace/character/characterDerivedStats.js'
);
const {
    CharacterGalleryFilterState,
    MatchesCharacterGalleryFilter,
    ResetCharacterGalleryFilter,
    SetCharacterGalleryFilter,
} = await import(
    '../tools/score-studio/studio/workspace/character/characterGalleryFilter.js'
);
const {
    ResolveCharacterPortrait,
    ResolveCharacterSprites,
} = await import(
    '../tools/score-studio/studio/workspace/character/characterSprites.js'
);

function syntheticRegistries()
{
    const armaments = [
        {
            id: 'fixtureBlade',
            name: 'Fixture Blade',
            poise: 2,
            attackBonus: 3,
            blockBonus: 1,
        },
    ];
    const armour = [
        {
            id: 'fixtureMail',
            name: 'Fixture Mail',
            classId: 'fixtureClass',
            poise: 6,
            maxHp: 10,
            ward: 2,
        },
    ];
    const relicsMap = new Map([
        [
            'fixtureCharm',
            {
                id: 'fixtureCharm',
                name: 'Fixture Charm',
                maxHpBonus: 5,
                spBonus: 1,
                mpBonus: 2,
                poiseBonus: 1,
                wardBonus: 3,
            },
        ],
    ]);
    return {
        classes: new Map([
            [
                'fixtureClass',
                {
                    id: 'fixtureClass',
                    name: 'Fixture Class',
                    maxHp: 40,
                },
            ],
        ]),
        equipment: {
            armaments,
            armour,
        },
        relics: relicsMap,
        derivedStatRules: {
            rulesetVersion: 8,
            defaults: { perLevel: 0 },
            rules: {
                energy: { base: 3, perLevel: 0, min: 1 },
                hp: { base: 30, constitution: 5, perLevel: 5, min: 1 },
                stamina: { base: 3, dexterity: 1, perLevel: 0, min: 1 },
                mana: { base: 1, wisdom: 1, perLevel: 0, min: 0 },
                poise: { base: 8, constitution: 1, perLevel: 0, min: 0 },
                ward: { base: 0, wisdom: 1, perLevel: 0, min: 0 },
                openingHand: { base: 3, intelligence: 1, perLevel: 0, min: 1 },
                draw: { base: 3, intelligence: 1, perLevel: 0, min: 1 },
                handSize: { base: 10, perLevel: 0, min: 1 },
            },
        },
        gameProfile: null,
    };
}

test('CreateCustomCharacterRecord produces unique slugs and full player/enemy defaults', () =>
{
    const taken = new Set(['test_hero']);
    const hero = CreateCustomCharacterRecord({ name: 'Test Hero' }, taken);
    assert.equal(hero.id, 'test_hero_2');
    assert.equal(hero.builtin, false);
    assert.equal(hero.enemy, false);
    assert.equal(hero.mode, 'built');
    assert.equal(hero.attributes.strength, 1);

    const foe = CreateCustomCharacterRecord({ name: 'Test Foe', enemy: true, tier: 'elite' }, taken);
    assert.equal(foe.enemy, true);
    assert.equal(foe.mode, 'scripted');
    assert.equal(foe.tier, 'elite');
    assert.equal(foe.enemyProfile.tier, 'elite');
});

test('ComputeCharacterDerivedStats computes pools, secondary stats, combat bonuses, and breakdowns', () =>
{
    const regs = syntheticRegistries();
    const character = {
        id: 'fixtureHero',
        enemy: false,
        classId: 'fixtureClass',
        level: 3,
        attributes: {
            strength: 4,
            dexterity: 2,
            constitution: 3,
            wisdom: 2,
            intelligence: 5,
        },
        loadout: {
            mainHand: 'fixtureBlade',
            offHand: '',
            armor: 'fixtureMail',
            equipSlot: '',
            startingRelic: 'fixtureCharm',
            kitRelic: '',
            relics: [],
        },
    };
    const { pointTotal, byId } = ComputeCharacterDerivedStats(character, regs);
    assert.equal(pointTotal, 16);
    assert.equal(byId.hp.base, 30);
    assert.equal(byId.hp.attrBonus, 15);
    assert.equal(byId.hp.levelBonus, 10);
    assert.equal(byId.hp.gearBonus, 15);
    assert.equal(byId.hp.total, 70);
    assert.equal(byId.sp.total, 6);
    assert.equal(byId.mp.total, 5);
    assert.equal(byId.poise.total, 20);
    assert.equal(byId.ward.total, 7);
    assert.equal(byId.openingHand.total, 8);
    assert.equal(byId.draw.total, 8);
    assert.equal(byId.handSize.total, 10);
    assert.equal(byId.physical.total, 7);
    assert.equal(byId.block.total, 3);
    assert.equal(byId.magic.total, 5);

    for (const stat of Object.values(byId))
    {
        assert.equal(stat.base + stat.attrBonus + stat.levelBonus + stat.gearBonus, stat.total);
    }
});

test('Character Gallery filter narrows by kind (All/Player/Enemy), class, and tier', () =>
{
    ResetCharacterGalleryFilter();
    const player = { kind: 'character', classId: 'alpha', def: { enemy: false, tier: '' } };
    const minion = { kind: 'character', classId: '', def: { enemy: true, tier: 'minion' } };
    const boss = { kind: 'character', classId: '', def: { enemy: true, tier: 'boss' } };
    const card = { kind: 'card', classId: 'alpha', def: {} };

    assert.equal(MatchesCharacterGalleryFilter(player), true);
    assert.equal(MatchesCharacterGalleryFilter(minion), true);
    assert.equal(MatchesCharacterGalleryFilter(card), true);

    SetCharacterGalleryFilter({ kind: 'player' });
    assert.equal(MatchesCharacterGalleryFilter(player), true);
    assert.equal(MatchesCharacterGalleryFilter(minion), false);

    SetCharacterGalleryFilter({ kind: 'enemy', tier: 'boss' });
    assert.equal(MatchesCharacterGalleryFilter(minion), false);
    assert.equal(MatchesCharacterGalleryFilter(boss), true);

    SetCharacterGalleryFilter({ kind: 'all', tier: '', classId: 'alpha' });
    assert.equal(MatchesCharacterGalleryFilter(player), true);
    assert.equal(MatchesCharacterGalleryFilter(boss), false);
    assert.equal(CharacterGalleryFilterState().classId, 'alpha');
    ResetCharacterGalleryFilter();
});

test('ResolveCharacterPortrait and ResolveCharacterSprites reflect overrides and missing art cleanly', () =>
{
    const blank = {
        id: 'fixtureCustom',
        enemy: false,
        classId: '',
        presentation: { art: '', portraitDataUrl: '' },
        loadout: {},
        sprites: {},
    };
    const missing = ResolveCharacterPortrait(blank);
    assert.equal(missing.missing, true);

    const withOverride = {
        ...blank,
        presentation: {
            art: 'custom.png',
            portraitDataUrl: 'data:image/png;base64,AAAA',
        },
        sprites: {
            stances: {
                ready: { file: 'custom-ready.png', dataUrl: 'data:image/png;base64,BBBB' },
            },
            defeated: {
                file: 'custom-defeat.png',
                dataUrl: 'data:image/png;base64,CCCC',
                scale: 1.25,
                anchorX: 4,
                anchorY: -2,
            },
        },
    };
    const portrait = ResolveCharacterPortrait(withOverride);
    assert.equal(portrait.missing, false);
    assert.equal(portrait.src, 'data:image/png;base64,AAAA');

    const resolved = ResolveCharacterSprites(withOverride);
    assert.equal(resolved.triggers.length, 9);
    assert.equal(resolved.stances.find((s) => s.key === 'ready').sourceKind, 'override');
    assert.equal(resolved.defeated.sourceKind, 'override');
    assert.equal(resolved.defeated.scale, 1.25);
    assert.equal(resolved.defeated.anchorX, 4);
});
