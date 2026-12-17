// The Character kind: its rows map to records from the kind file's map, the containment rules
// are checked and nest records in the explorer, and a character's tile marks an enemy. Fixture
// rows only; no real character, class or card id.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { KindOf } from '../tools/score-studio/studio/workspace/kinds/kindRegistry.js';
import { MapRow } from '../tools/score-studio/studio/workspace/kinds/kindRowMap.js';
import {
    ChildrenOf,
    Rules,
    RulesHeldBy,
    RulesHolding,
    ValidateRules,
} from '../tools/score-studio/studio/workspace/kinds/hierarchy.js';
import {
    FolderPathOf,
    IsNested,
    NestingOf,
    NewBaseFor,
} from '../tools/score-studio/studio/workspace/explorer/explorerHierarchy.js';
import { FolderKind, NewKindsFor } from '../tools/score-studio/studio/workspace/explorer/explorerMenuModel.js';
import { ExplorerFiles } from '../tools/score-studio/studio/workspace/explorer/explorerModel.js';
import { BuildGalleryEntries } from '../tools/score-studio/studio/workspace/gallery/galleryEntries.js';

const CHARACTER = 'character';
const CLASS = 'class';
const LOADOUT = 'loadout';
const ENEMY_TAG = 'character.enemy';
const SEPARATOR = '/';
const ROWS_FILE = fileURLToPath(new URL(
    `../games/ashenspire/studio/kinds/${KindOf(CHARACTER).source.rowsFile}`,
    import.meta.url,
));
const map = KindOf(CHARACTER).source.map;

const playerRow = {
    id: 'hero',
    name: 'Hero',
    tags: ['character.player', 'class.knight'],
    level: 2,
    defaultDeck: [{ pool: 'poolA', copies: 3 }, { pool: 'poolB', copies: 2 }],
    defaultGear: [{ key: 'mainHand', id: 'sword' }, { key: 'offHand', id: 'shield' }],
    presentation: { art: 'hero' },
};
const enemyRow = {
    id: 'grunt',
    name: 'Grunt_Brute',
    tags: [ENEMY_TAG, 'tier.minion'],
    levelProfile: { min: 1, max: 3 },
    defaultDeck: ['a', 'b', 'c'],
    defaultGear: [],
    presentation: { art: 'grunt' },
};

function idOf(kind, record)
{
    return record[KindOf(kind).source.idField];
}

test('a player row and an enemy row map to records from the kind file alone', () =>
{
    assert.deepEqual(MapRow(playerRow, map), {
        id: 'hero',
        name: 'Hero',
        enemy: false,
        mode: 'built',
        tier: '',
        classId: 'knight',
        art: 'hero',
        level: 2,
        gear: 'sword, shield',
        deckEntries: 2,
    });
    assert.deepEqual(MapRow(enemyRow, map), {
        id: 'grunt',
        name: 'Grunt Brute',
        enemy: true,
        mode: 'scripted',
        tier: 'minion',
        classId: '',
        art: 'grunt',
        level: '1-3',
        gear: '',
        deckEntries: 3,
    });
});

test('every row of the game characters file maps to one record with its id and a mode', () =>
{
    const rows = JSON.parse(readFileSync(ROWS_FILE, 'utf8'));
    const records = rows.map(row => MapRow(row, map));
    assert.equal(new Set(records.map(record => record.id)).size, rows.length);
    assert.ok(records.some(record => record.enemy));
    assert.ok(records.some(record => !record.enemy));
    for (const record of records)
    {
        assert.equal(record.mode, record.enemy ? 'scripted' : 'built');
        assert.ok(record.name);
    }
});

test('the character kind names fields its sections, tile facts and flag use', () =>
{
    const kind = KindOf(CHARACTER);
    const fieldIds = new Set(kind.fields.map(field => field.id));
    const named = [
        ...kind.sections.flatMap(section => section.fields),
        ...kind.tile.facts,
        kind.tile.flag.field,
    ];
    named.forEach(id => assert.ok(fieldIds.has(id), id));
    kind.fields.forEach(field => assert.ok(field.id in kind.source.map, field.id));
    assert.equal(kind.actions.new, 'newCharacter');
});

test('the containment rules read as the model: character, class, loadout, then what a loadout holds', () =>
{
    assert.deepEqual(RulesHeldBy(CHARACTER).map(rule => rule.child), [CLASS]);
    assert.deepEqual(RulesHeldBy(CLASS).map(rule => rule.child), [LOADOUT]);
    assert.deepEqual(RulesHolding(LOADOUT).map(rule => rule.parent), [CLASS]);
    assert.ok(Rules.every(rule => 'min' in rule && 'max' in rule && 'ordered' in rule));
});

test('a rule naming a missing kind, or listed twice, is refused', () =>
{
    const isKind = id => ['a', 'b'].includes(id);
    assert.throws(() => ValidateRules([{ parent: 'a', child: 'gone', field: 'x' }], isKind), /not a kind/);
    const rule = { parent: 'a', child: 'b', field: 'x' };
    assert.throws(() => ValidateRules([rule, { ...rule, field: 'y' }], isKind), /listed twice/);
    assert.throws(
        () => ValidateRules([rule, { parent: 'a', child: 'a', field: 'x' }], isKind),
        /two containment rules on its field x/,
    );
});

test('a link reads a single field or a list; a rule with no link holds nothing', () =>
{
    const scalar = { link: { parent: 'classId', child: 'id' } };
    const list = { link: { parent: 'ids', child: 'id' } };
    const children = [{ id: 'one' }, { id: 'two' }, { id: '' }];
    assert.deepEqual(ChildrenOf(scalar, { classId: 'two' }, children), [{ id: 'two' }]);
    assert.deepEqual(ChildrenOf(list, { ids: ['one', 'two'] }, children), [{ id: 'one' }, { id: 'two' }]);
    assert.deepEqual(ChildrenOf({}, { classId: 'two' }, children), []);
    assert.deepEqual(ChildrenOf(scalar, { classId: '' }, children), []);
});

function nestingFixture()
{
    const recordsByKind = {
        [CHARACTER]: [{ id: 'hero', classId: 'knight' }, { id: 'grunt', classId: '' }],
        [CLASS]: [{ id: 'knight' }, { id: 'lone' }],
        [LOADOUT]: [{ id: 'kit', assignedClassId: 'knight' }],
    };
    const rules = Rules.filter(rule => rule.nested && rule.link);
    return NestingOf(rules, recordsByKind, idOf, ChildrenOf);
}

test('nesting puts a class under its character and a loadout under its class', () =>
{
    const nesting = nestingFixture();
    assert.ok(IsNested(CLASS, 'knight', nesting));
    assert.ok(IsNested(LOADOUT, 'kit', nesting));
    assert.ok(!IsNested(CLASS, 'lone', nesting));
    assert.ok(!IsNested(CHARACTER, 'hero', nesting));
});

test('a record that holds others gets a folder; one that holds none stays flat', () =>
{
    const nesting = nestingFixture();
    const folderOf = kind => KindOf(kind).explorer.folder;
    const pathOf = (kind, id) => FolderPathOf(kind, id, nesting, folderOf, String, SEPARATOR);
    const characters = folderOf(CHARACTER);
    const classes = folderOf(CLASS);
    assert.equal(pathOf(CHARACTER, 'grunt'), characters);
    assert.equal(pathOf(CHARACTER, 'hero'), `${characters}/hero`);
    assert.equal(pathOf(CLASS, 'knight'), `${characters}/hero/${classes}/knight`);
    assert.equal(pathOf(LOADOUT, 'kit'), `${characters}/hero/${classes}/knight/${folderOf(LOADOUT)}`);
    assert.equal(pathOf(CLASS, 'lone'), classes);
});

test('the explorer lists a nested read-only class and hides one nothing nests', () =>
{
    const files = ExplorerFiles({
        characters: [{ id: 'hero', name: 'Hero' }],
        classes: [
            { id: 'knight', name: 'Knight', builtin: true },
            { id: 'lone', name: 'Lone', builtin: true },
            { id: 'mine', name: 'Mine' },
        ],
        nesting: nestingFixture(),
    });
    const byRef = new Map(files.map(file => [file.ref, file]));
    assert.ok(byRef.get('knight').path.startsWith(`${KindOf(CHARACTER).explorer.folder}/hero/`));
    assert.ok(!byRef.has('lone'));
    assert.equal(byRef.get('mine').path, `${KindOf(CLASS).explorer.folder}/mine.json`);
    assert.equal(byRef.get('hero').kind, CHARACTER);
});

function characterRow(overrides)
{
    return {
        ...MapRow(playerRow, map),
        ...overrides,
    };
}

test('an enemy character tile says enemy in the kind chip and a player says player', () =>
{
    const rows = BuildGalleryEntries({
        cards: [],
        items: [],
        decks: [],
        loadouts: [],
        characters: [characterRow({}), characterRow({ id: 'grunt', name: 'Grunt', enemy: true, mode: 'scripted' })],
        galleryOrder: {},
        classNameOf: id => id,
    }).filter(row => row.kind === CHARACTER);
    const [player, enemy] = rows;
    assert.equal(player.badgeText, 'player');
    assert.equal(player.badgeClass, undefined);
    assert.equal(enemy.badgeText, 'enemy');
    assert.equal(enemy.badgeClass, KindOf(CHARACTER).tile.flag.badgeClass);
    assert.equal(enemy.typeText, 'enemy');
    assert.equal(player.builtin, true);
    assert.ok(player.items.some(line => line.startsWith('Mode: Built')));
    assert.ok(!player.items.some(line => line.startsWith('Tier')));
});

function newBaseContext()
{
    const records = {
        [CLASS]: [{ id: 'knight' }],
        [CHARACTER]: [{ id: 'hero', classId: 'knight' }],
    };
    return {
        kindOfFolder: folder => [CHARACTER, CLASS, LOADOUT].find(kind => KindOf(kind).explorer.folder === folder),
        rules: Rules,
        findRecord: (kind, ref) => records[kind]?.find(record => record.id === ref),
        idFieldOf: kind => KindOf(kind).source.idField,
        separator: SEPARATOR,
    };
}

test('a nested kind folder keeps its kind, so it keeps its New entry', () =>
{
    const characters = KindOf(CHARACTER).explorer.folder;
    const classes = KindOf(CLASS).explorer.folder;
    const loadouts = KindOf(LOADOUT).explorer.folder;
    assert.equal(FolderKind(characters), CHARACTER);
    assert.equal(FolderKind(`${characters}/hero/${classes}`), CLASS);
    assert.equal(FolderKind(`${characters}/hero/${classes}/knight/${loadouts}`), LOADOUT);
    assert.deepEqual(NewKindsFor({ key: `${characters}/hero/${classes}/knight/${loadouts}` }), [LOADOUT]);
    assert.deepEqual(NewKindsFor({ key: `${characters}/hero/${classes}` }), [CLASS]);
});

test('a new loadout made in a class folder is given that class; a top folder gives nothing', () =>
{
    const characters = KindOf(CHARACTER).explorer.folder;
    const classes = KindOf(CLASS).explorer.folder;
    const loadouts = KindOf(LOADOUT).explorer.folder;
    const context = newBaseContext();
    const nested = `${characters}/hero/${classes}/knight/${loadouts}`;
    assert.deepEqual(NewBaseFor(nested, LOADOUT, context), { assignedClassId: 'knight' });
    assert.deepEqual(NewBaseFor(loadouts, LOADOUT, context), {});
    assert.deepEqual(NewBaseFor(`${characters}/hero/${classes}`, CLASS, context), {});
});
