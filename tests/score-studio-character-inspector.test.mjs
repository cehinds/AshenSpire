// Unit tests for the unified Character Inspector models: custom character factory, live derived
// stats + formula breakdowns, sprite resolution, and Character Gallery filters.
// Synthetic fixture ids for overrides and the current pose catalog for portrait coverage.
import assert from 'node:assert/strict';
import manifest from '../art-manifest.json' with { type: 'json' };
import { enemyExpansion } from '../src/content/enemyExpansion.js';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import poiseFixture from './fixtures/score-studio-character-poise.json' with { type: 'json' };

const STORE = new Map();
globalThis.localStorage ??= {
    getItem: (key) => STORE.get(key) ?? null,
    setItem: (key, value) => STORE.set(key, String(value)),
    removeItem: (key) => STORE.delete(key),
};
globalThis.location ??= { pathname: '/', search: '', href: 'http://localhost/' };

const { ActiveAttributeIds } = await import('../src/model/attributeCatalog.js');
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
    CharacterBoxArt,
    ResolveCharacterPortrait,
    ResolveCharacterSprites,
} = await import(
    '../tools/score-studio/studio/workspace/character/characterSprites.js'
);
const {
    LoadNaturalSize,
    PlaceBoxArt,
} = await import(
    '../tools/score-studio/studio/boxArt/boxArtView.js'
);
const {
    BuildCharacterDiffSummary,
    SerializeDefeatedArtEntry,
    SerializeEnemySheet,
    SerializePlayerRow,
} = await import(
    '../tools/score-studio/studio/workspace/character/characterPersistence.js'
);
const { saveStudioUploadedArt } = await import('../tools/score-studio-save.mjs');
const { BuildPlaySandboxSetup } = await import(
    '../tools/score-studio/studio/playDebug/playSandboxScenarioModel.js'
);
const { ValidateFightSetup } = await import('../src/dev/fightSetup.js');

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
    const taken = new Set(['testHero']);
    const hero = CreateCustomCharacterRecord({ name: 'Test Hero' }, taken);
    assert.equal(hero.id, 'testHero2');
    assert.equal(hero.builtin, false);
    assert.equal(hero.enemy, false);
    assert.equal(hero.mode, 'built');
    for (const attrId of ActiveAttributeIds())
    {
        assert.equal(hero.attributes[attrId], 1);
    }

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
    for (const id of Object.keys(enemyExpansion))
    {
        const portrait = ResolveCharacterPortrait({ id, enemy: true });
        assert.ok(Object.hasOwn(manifest.assets, portrait.src), portrait.src);
        assert.equal(CharacterBoxArt({ id, enemy: true }).asset, portrait.src);
    }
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

test('SerializePlayerRow and SerializeEnemySheet preserve structure and write full character edits', () =>
{
    const player = SerializePlayerRow(
        { id: 'fixtureHero', keepMe: true, player: { legacy: 1 } },
        {
            id: 'fixtureHero',
            name: 'Fixture Hero Updated',
            tags: ['character.player', 'tag.custom'],
            level: 4,
            attributes: { strength: 5, dexterity: 2, constitution: 3, wisdom: 1, intelligence: 2 },
            description: 'Custom hero blurb',
            presentation: { art: 'assets/studio-uploads/fixtureHero/p.png', size: 'medium', tint: '#123456', artFaces: 'right' },
            loadout: {
                mainHand: 'fixtureBlade',
                offHand: '',
                armor: 'fixtureMail',
                equipSlot: '',
                relics: ['fixtureCharm'],
                signatureCard: 'fixtureSig',
            },
            deck: {
                entries: [
                    { cardId: 'fixtureBase', copies: 3, source: 'class' },
                    { cardId: 'fixtureWeaponCard', copies: 2, source: 'weapon' },
                ],
            },
        },
    );
    assert.equal(player.keepMe, true);
    assert.equal(player.name, 'Fixture Hero Updated');
    assert.equal(player.level, 4);
    assert.deepEqual(player.defaultGear, [
        { key: 'mainHand', id: 'fixtureBlade' },
        { key: 'armor', id: 'fixtureMail' },
    ]);
    assert.deepEqual(player.defaultRelics, [{ key: 'relic1', id: 'fixtureCharm' }]);
    assert.deepEqual(player.defaultDeck, [{ card: 'fixtureBase', copies: 3 }]);
    assert.equal(player.player.specialCardId, 'fixtureSig');
    assert.equal(player.player.description, 'Custom hero blurb');
    assert.equal(player.player.legacy, 1);

    const enemy = SerializeEnemySheet(
        { id: 'fixtureFoe', derived: { maxHp: 42 }, ai: { 'card:fixtureSwing': { costSource: 'custom' } } },
        {
            id: 'fixtureFoe',
            name: 'Fixture Foe Updated',
            tags: ['character.enemy', 'tier.elite'],
            levelProfile: { min: 2, max: 5 },
            attributes: { strength: 3, dexterity: 2, constitution: 4, wisdom: 1, intelligence: 1 },
            presentation: { art: 'fixtureArt', size: 'large', tint: '#aa3333', artFaces: 'left' },
            loadout: { mainHand: 'fixtureClub', offHand: '', armor: '', equipSlot: '', relics: ['fixtureIdol'] },
            deck: { entries: [{ cardId: 'fixtureSwing', copies: 2, source: 'class' }] },
            enemyProfile: {
                poiseMax: 18,
                moves: [{ cardId: 'fixtureSwing', intent: 'attack', weight: 4, maxConsecutive: 2 }],
                weaknesses: [{ to: 'fire', effect: 'burn' }],
                arcaneExposure: { threshold: 5, mode: 'stagger' },
            },
        },
    );
    assert.deepEqual(enemy.derived, { maxHp: 42 });
    assert.equal(enemy.stats.poiseMax, 18);
    assert.deepEqual(enemy.stats.levelProfile, { min: 2, max: 5 });
    assert.deepEqual(enemy.equipment, [{ slot: 'mainHand', ref: 'gear:fixtureClub' }]);
    assert.deepEqual(
        enemy.relics.map(({ slot, ref }) => ({ slot, ref })),
        [{ slot: 'relic1', ref: 'relic:fixtureIdol' }],
    );
    assert.deepEqual(enemy.deck, ['card:fixtureSwing', 'card:fixtureSwing']);
    assert.equal(enemy.ai['card:fixtureSwing'].aiWeight, 4);
    assert.equal(enemy.ai['card:fixtureSwing'].costSource, 'custom');
    assert.deepEqual(enemy.behaviour.weaknesses, [{ to: 'fire', effect: 'burn' }]);
    assert.equal(enemy.behaviour.arcaneExposure.threshold, 5);
});

test('saveStudioUploadedArt writes sanitized PNGs under assets/studio-uploads and rejects invalid inputs', async () =>
{
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ashenspire-art-upload-'));
    try
    {
        const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Z0sQAAAAASUVORK5CYII=';
        const saved = saveStudioUploadedArt(tmpRoot, {
            characterId: '../evil/hero!',
            slot: 'portrait',
            fileName: 'My Hero Art.png',
            dataUrl: tinyPng,
        });
        assert.ok(saved.path.startsWith('assets/studio-uploads/evil_hero/portrait_my_hero_art'));
        assert.ok(saved.path.endsWith('.png'));
        const onDisk = await fs.readFile(path.join(tmpRoot, saved.path));
        assert.equal(onDisk.length, saved.bytes);

        assert.throws(() => saveStudioUploadedArt(tmpRoot, {
            characterId: 'hero',
            slot: 'portrait',
            fileName: 'bad.txt',
            dataUrl: 'data:text/plain;base64,SGVsbG8=',
        }));
    }
    finally
    {
        await fs.rm(tmpRoot, { recursive: true, force: true });
    }
});

test('BuildPlaySandboxSetup forwards derived playerStats and enemyStats as valid fightSetup overrides', () =>
{
    const setup = BuildPlaySandboxSetup(
        {
            classId: 'fixtureClass',
            enemyId: 'fixtureFoe',
            deckCardIds: ['fixtureCardA', 'fixtureCardB'],
            playerStats: {
                maxHp: 95,
                hp: 95,
                maxStamina: 6,
                stamina: 6,
                maxMana: 4,
                mana: 4,
                handSize: 8,
            },
            enemyStats: {
                hp: 64,
                maxHp: 64,
            },
        },
        null,
        {
            defaultClassId: 'fixtureClass',
            defaultEnemyId: 'fixtureFoe',
            defaultDeck: ['fixtureCardA'],
        },
    );
    assert.equal(setup.player.maxHp, 95);
    assert.equal(setup.player.maxStamina, 6);
    assert.equal(setup.player.maxMana, 4);
    assert.equal(setup.player.handSize, 8);
    assert.equal(setup.enemies[0].hp, 64);
    assert.equal(setup.enemies[0].maxHp, 64);

    assert.deepEqual(ValidateFightSetup(setup), []);
});

test('SerializeDefeatedArtEntry and BuildCharacterDiffSummary track defeated art and changed fields', () =>
{
    const defeated = SerializeDefeatedArtEntry(
        { file: 'assets/defeated-poses/old.webp', scale: 1 },
        {
            id: 'fixtureHero',
            enemy: false,
            sprites: {
                defeated: {
                    file: 'assets/studio-uploads/fixtureHero/defeated.png',
                    scale: 1.15,
                    anchorX: 6,
                    anchorY: -4,
                },
            },
        },
    );
    assert.equal(defeated.file, 'assets/studio-uploads/fixtureHero/defeated.png');
    assert.equal(defeated.scale, 1.15);
    assert.equal(defeated.anchorX, 6);
    assert.equal(defeated.anchorY, -4);
    assert.equal(defeated.kind, 'player');

    const stock = {
        id: 'fixtureHero',
        name: 'Fixture Hero',
        enemy: false,
        classId: 'classA',
        level: 1,
        attributes: { strength: 2, dexterity: 2, constitution: 2, wisdom: 1, intelligence: 1 },
        loadout: { mainHand: 'swordA', offHand: '', armor: '', equipSlot: '', relics: [] },
        deck: { entries: [{ cardId: 'cardA', copies: 2 }] },
        presentation: { art: 'fixtureHero' },
        sprites: {},
    };
    const edited = {
        ...stock,
        name: 'Fixture Hero II',
        level: 3,
        attributes: { ...stock.attributes, constitution: 4 },
        sprites: {
            defeated: {
                file: 'assets/studio-uploads/fixtureHero/defeated.png',
                scale: 1.2,
            },
        },
    };
    const diff = BuildCharacterDiffSummary(stock, edited);
    assert.ok(diff.entries.some((row) => row.key === 'header.diffName'));
    assert.ok(diff.entries.some((row) => row.key === 'header.diffLevel'));
    assert.ok(diff.entries.some((row) => row.key === 'header.diffAttributes'));
    assert.ok(diff.entries.some((row) => row.key === 'header.diffDefeated'));
    assert.ok(diff.targetFiles.includes('games/ashenspire/packs/core/characters.json'));
    assert.ok(diff.targetFiles.includes('games/ashenspire/content/defeatedArt.json'));
});

test('LoadNaturalSize and PlaceBoxArt keep path-based CharacterBoxArt valid after image load', async () =>
{
    const boxArt = CharacterBoxArt({
        id: 'fixtureFoe',
        enemy: true,
        presentation: { art: 'fixtureFoe' },
    });
    assert.equal(boxArt?.source, 'image');
    assert.ok(boxArt?.asset?.includes('fixtureFoe'));

    const prevImage = globalThis.Image;
    globalThis.Image = class FakeImage
    {
        set src(value)
        {
            this._src = value;
            this.naturalWidth = 512;
            this.naturalHeight = 512;
            queueMicrotask(() => this.onload?.());
        }
    };
    try
    {
        const sized = await LoadNaturalSize(boxArt);
        assert.deepEqual(sized, boxArt);

        const content = { style: {} };
        const zoomNode = { firstElementChild: content };
        PlaceBoxArt(zoomNode, sized, 0.875);
        assert.equal(content.style.backgroundSize, 'cover');
        assert.equal(content.style.backgroundPosition, 'center');
        assert.doesNotThrow(() => PlaceBoxArt(zoomNode, null, 0.875));
    }
    finally
    {
        globalThis.Image = prevImage;
    }
});


test(poiseFixture.titles.derived, () =>
{
    const { byId } = ComputeCharacterDerivedStats(poiseFixture.character, syntheticRegistries());
    assert.equal(byId.poise.total, poiseFixture.expectedPoise);
});

test(poiseFixture.titles.off, () =>
{
    const regs = syntheticRegistries();
    regs.gameProfile = poiseFixture.profileOff;
    const { byId } = ComputeCharacterDerivedStats(poiseFixture.character, regs);
    assert.equal(byId.poise.total, 0);
});
