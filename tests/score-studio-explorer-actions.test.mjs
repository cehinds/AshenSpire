// The Solution Explorer's actions: the menu model per row kind, the filter predicates, the drag
// target rules and the remembered filter state. All pure, so fixtures stand in for Studio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import actions from '../tools/score-studio/studio/workspace/config/explorerActions.json' with { type: 'json' };
import {
    NotifyGallerySelected,
    OnGallerySelected,
} from '../tools/score-studio/studio/workspace/gallery/galleryRedraw.js';
import {
    OnDeployChange,
    ToggleRowOpen,
} from '../tools/score-studio/studio/workspace/deploy/deployState.js';
import {
    FindBinding,
    FindBindings,
    KeyBindings,
} from '../tools/score-studio/studio/workspace/keys/workspaceKeys.js';
import {
    ExplorerFiles,
    ExplorerRows,
} from '../tools/score-studio/studio/workspace/explorer/explorerModel.js';
import {
    ExplorerMenu,
    IsKeyTaken,
    MenuIds,
    NewKindsFor,
    NodeClass,
} from '../tools/score-studio/studio/workspace/explorer/explorerMenuModel.js';
import {
    ActivePaths,
    DefaultFilters,
    FilterFiles,
    IsEnginePath,
    IsFiltering,
    SelectedPath,
    ReadFilters,
    WriteFilters,
} from '../tools/score-studio/studio/workspace/explorer/explorerFilters.js';
import {
    AddPayload,
    CanAddTo,
    IsDraggable,
} from '../tools/score-studio/studio/workspace/explorer/explorerDrop.js';

const textOf = (path) => JSON.parse(readFileSync(
    fileURLToPath(new URL(`../tools/score-studio/studioText/${path}`, import.meta.url)),
    'utf8',
));
const words = textOf('workspaceExplorer.json');

const source = {
    saveFiles: [
        {
            name: 'cards',
            path: 'games/ashenspire/packs/core/cards.json',
        },
        {
            name: 'decks',
            path: 'games/ashenspire/content/studio/decks.json',
        },
    ],
    cards: [
        {
            id: 'fixture.cardA',
            name: 'Strike',
            changed: true,
        },
        {
            id: 'core.guard',
            name: 'Guard',
            changed: false,
        },
    ],
    items: [
        {
            key: 'weapon.sword',
            name: 'Sword',
        },
    ],
    decks: [
        {
            id: 'starter',
            name: 'Starter',
        },
    ],
    loadouts: [
        {
            id: 'warrior',
            name: 'Warrior',
        },
    ],
};
const files = ExplorerFiles(source);
const fileAt = (path) => files.find((file) => file.path === path);
const strike = fileAt('cards/fixture.cardA.json');
const guard = fileAt('cards/core.guard.json');
const sword = fileAt('equipment/weapon.sword.json');
const deck = fileAt('decks/starter.json');
const loadout = fileAt('loadouts/warrior.json');
const cardsSave = fileAt('games/ashenspire/packs/core/cards.json');

const idsOf = (menu) => menu.filter((entry) => !entry.separator).map((entry) => entry.id);
const entryOf = (menu, id) => menu.find((entry) => entry.id === id);

test('a row is a folder, a record or a Save file', () =>
{
    assert.equal(NodeClass({ key: 'cards' }), actions.nodeClasses.folder);
    assert.equal(NodeClass({ file: strike }), actions.nodeClasses.record);
    assert.equal(NodeClass({ file: cardsSave }), actions.nodeClasses.save);
});

test('a New entry shows only on the folder that holds its kind', () =>
{
    assert.deepEqual(NewKindsFor({ key: 'cards' }), ['card']);
    assert.deepEqual(NewKindsFor({ key: 'decks' }), ['deck']);
    assert.deepEqual(NewKindsFor({ key: 'loadouts' }), ['loadout']);
    assert.deepEqual(NewKindsFor({ key: 'equipment' }), ['item']);
    assert.deepEqual(NewKindsFor({ key: 'games/ashenspire' }), []);
});

test('a folder menu keeps its order and never starts or ends on a separator', () =>
{
    const menu = ExplorerMenu({ key: 'cards' });
    assert.deepEqual(idsOf(menu), ['newCard', 'toggleFold', 'copyPath']);
    assert.equal(menu[0].separator, undefined);
    assert.equal(menu.at(-1).separator, undefined);
    const engine = ExplorerMenu({ key: 'games' });
    assert.deepEqual(idsOf(engine), ['toggleFold', 'copyPath']);
    assert.ok(engine.every((entry, at) => !entry.separator || at > 0));
});

test('a record menu offers open, show, peek, code, references, rename, duplicate, delete and the copies', () =>
{
    for (const file of [strike, sword, deck, loadout])
    {
        assert.deepEqual(MenuIds({ file }), [
            'openInCode',
            'showInGallery',
            'peekJson',
            'goToCode',
            'findReferences',
            'rename',
            'duplicate',
            'delete',
            'copyPath',
            'copyName',
        ]);
    }
});

test('a Save file menu is read-only: no rename, duplicate or delete', () =>
{
    const ids = MenuIds({ file: cardsSave });
    assert.deepEqual(ids, ['openInCode', 'copyPath', 'copyName', 'showInGit']);
});

test('an entry with a reason is listed disabled and keeps its words', () =>
{
    const menu = ExplorerMenu({ key: 'equipment' }, { newItem: 'No creator yet' });
    assert.equal(entryOf(menu, 'newItem').enabled, false);
    assert.equal(entryOf(menu, 'newItem').reason, 'No creator yet');
    assert.equal(entryOf(menu, 'toggleFold').enabled, true);
});

test('delete is the one dangerous entry, with its key', () =>
{
    const menu = ExplorerMenu({ file: strike });
    assert.equal(entryOf(menu, 'delete').danger, true);
    assert.equal(entryOf(menu, 'delete').shortcut, 'Del');
    assert.equal(entryOf(menu, 'rename').shortcut, 'F2');
    assert.equal(menu.filter((entry) => entry.danger).length, 1);
});

test('every menu entry has words', () =>
{
    const ids = Object.keys(actions.entries).filter((id) => !id.startsWith('$'));
    for (const id of ids)
    {
        const key = actions.entries[id].textKey.split('.');
        assert.ok(words[key[0]]?.[key[1]], `no words for ${id}`);
    }
});

test('Active keeps the selected record, the open lists and the open tabs', () =>
{
    const active = ActivePaths(files, {
        tabPaths: [cardsSave.path],
        selected: { card: 'fixture.cardA' },
        openLists: { deck: ['starter'] },
    });
    assert.deepEqual([...active].sort(), [
        cardsSave.path,
        deck.path,
        strike.path,
    ].sort());
    const kept = FilterFiles(files, { ...DefaultFilters(), active: true }, active);
    assert.equal(kept.length, 3);
});

test('Active with nothing active shows nothing', () =>
{
    const none = ActivePaths(files, {});
    assert.equal(none.size, 0);
    assert.deepEqual(FilterFiles(files, { ...DefaultFilters(), active: true }, none), []);
});

test('Changed keeps the files with draft changes', () =>
{
    const kept = FilterFiles(files, { ...DefaultFilters(), changed: true });
    assert.deepEqual(kept.map((file) => file.path), [strike.path]);
});

test('Content only hides the engine and tool folders', () =>
{
    const kept = FilterFiles(files, { ...DefaultFilters(), contentOnly: true });
    assert.ok(kept.every((file) => !IsEnginePath(file.path)));
    assert.deepEqual(kept.map((file) => file.path).sort(), [
        deck.path,
        guard.path,
        loadout.path,
        strike.path,
        sword.path,
    ].sort());
    assert.ok(IsEnginePath('games/ashenspire/packs/core/cards.json'));
    assert.ok(!IsEnginePath('cards/fixture.cardA.json'));
});

test('search matches the path or the record name, any letter case', () =>
{
    const byName = FilterFiles(files, { ...DefaultFilters(), query: ' WARRIOR ' });
    assert.deepEqual(byName.map((file) => file.path), [loadout.path]);
    const byPath = FilterFiles(files, { ...DefaultFilters(), query: 'packs/core' });
    assert.deepEqual(byPath.map((file) => file.path), [cardsSave.path]);
});

test('filters combine: each one narrows what the others leave', () =>
{
    const state = {
        ...DefaultFilters(),
        changed: true,
        contentOnly: true,
        query: 'fixture',
    };
    assert.deepEqual(FilterFiles(files, state).map((file) => file.path), [strike.path]);
    const none = {
        ...state,
        query: 'warrior',
    };
    assert.deepEqual(FilterFiles(files, none), []);
});

test('the rows show only folders that still hold a match, open', () =>
{
    const state = {
        ...DefaultFilters(),
        contentOnly: true,
    };
    const result = ExplorerRows(
        files,
        {
            query: '',
            folded: new Set(['cards', 'decks']),
            onlyChanged: false,
            unfold: true,
            accepts: (file) => FilterFiles([file], state).length > 0,
        },
    );
    const folders = result.rows.filter((row) => row.type === 'folder').map((row) => row.key);
    assert.deepEqual(folders, ['cards', 'decks', 'equipment', 'loadouts']);
    assert.equal(result.count, 5);
});

test('the filter state round-trips and bad text gives the defaults', () =>
{
    const state = {
        ...DefaultFilters(),
        query: 'search text',
        changed: true,
        sync: true,
    };
    assert.deepEqual(ReadFilters(WriteFilters(state)), state);
    assert.deepEqual(ReadFilters('not json'), DefaultFilters());
    assert.deepEqual(ReadFilters(null), DefaultFilters());
    const wrongType = ReadFilters('{"active":"yes","query":3,"sync":true}');
    assert.equal(wrongType.active, false);
    assert.equal(wrongType.query, '');
    assert.equal(wrongType.sync, true);
});

test('IsFiltering is true only when a narrowing filter is on', () =>
{
    assert.equal(IsFiltering(DefaultFilters()), false);
    assert.equal(IsFiltering({ ...DefaultFilters(), sync: true }), false);
    assert.equal(IsFiltering({ ...DefaultFilters(), query: '  ' }), false);
    assert.equal(IsFiltering({ ...DefaultFilters(), contentOnly: true }), true);
});

test('a card drops on a deck and equipment on a loadout, and nothing else is added', () =>
{
    assert.equal(CanAddTo(strike, deck), true);
    assert.equal(CanAddTo(sword, loadout), true);
    assert.equal(CanAddTo(strike, loadout), false);
    assert.equal(CanAddTo(sword, deck), false);
    assert.equal(CanAddTo(strike, guard), false);
    assert.equal(CanAddTo(deck, deck), false);
    assert.equal(CanAddTo(strike, strike), false);
});

test('a Save file cannot be dragged or dropped on, and a missing target is refused', () =>
{
    assert.equal(IsDraggable(cardsSave), false);
    assert.equal(IsDraggable(strike), true);
    assert.equal(CanAddTo(cardsSave, deck), false);
    assert.equal(CanAddTo(strike, cardsSave), false);
    assert.equal(CanAddTo(strike, undefined), false);
    assert.equal(AddPayload(strike, loadout), null);
});

test('the add payload names the kind, the ids and the target the tile handler takes', () =>
{
    assert.deepEqual(AddPayload(strike, deck), {
        kind: 'card',
        ids: ['fixture.cardA'],
        targetKind: 'deck',
        targetId: 'starter',
    });
});

const keyEvent = (key) => ({
    key,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
});
const actionAt = (key, isTyping, inExplorer) => FindBinding(
    KeyBindings(),
    keyEvent(key),
    isTyping,
    false,
    inExplorer,
)?.binding.action;

test('Delete, F2 and Enter act on an explorer row, and Delete keeps its other meaning', () =>
{
    assert.equal(actionAt('Delete', false, true), 'explorerDelete');
    assert.equal(actionAt('F2', false, true), 'explorerRename');
    assert.equal(actionAt('Enter', false, true), 'explorerOpen');
    assert.equal(actionAt('Delete', false, false), 'deleteInspected');
    assert.equal(actionAt('F2', false, false), undefined);
});

// The same loop keysInstall.js runs: each matching binding in turn until one is not NOT_DONE.
function pressDelete(inExplorer, hasRunner)
{
    const reached = [];
    const table = {
        explorerDelete: () =>
        {
            reached.push('explorerDelete');
            return IsKeyTaken('delete', hasRunner, inExplorer);
        },
        deleteInspected: () =>
        {
            reached.push('deleteInspected');
            return true;
        },
    };
    const matches = FindBindings(
        KeyBindings(),
        keyEvent('Delete'),
        false,
        false,
        inExplorer,
    );
    matches.find(({ binding }) => table[binding.action]() !== false);
    return reached;
}

test('Delete on a folder, a Save file or the toolbar never reaches the Inspector', () =>
{
    assert.deepEqual(pressDelete(true, false), ['explorerDelete']);
    assert.deepEqual(pressDelete(true, true), ['explorerDelete']);
    assert.deepEqual(pressDelete(false, false), ['deleteInspected']);
});

test('Enter stays free for a toolbar button, and every key action maps to an entry', () =>
{
    assert.equal(IsKeyTaken('openInCode', false, true), false);
    assert.equal(IsKeyTaken('rename', false, true), true);
    const keyTable = textOf('../studio/workspace/config/keys.json');
    const explorerActions = keyTable.entries
        .filter((entry) => entry.scope === 'explorer')
        .map((entry) => entry.action);
    assert.deepEqual(
        explorerActions.sort(),
        Object.keys(actions.keyActions).filter((id) => !id.startsWith('$')).sort(),
    );
});

test('Changed shows decks and loadouts when Studio holds unsaved ones', () =>
{
    const changed = ExplorerFiles({
        ...source,
        decksChanged: true,
        loadoutsChanged: true,
    });
    const kept = FilterFiles(changed, { ...DefaultFilters(), changed: true });
    assert.deepEqual(kept.map((file) => file.path).sort(), [
        deck.path,
        loadout.path,
        strike.path,
    ].sort());
});

test('a gallery selection and a Deploy row change reach the explorer', () =>
{
    const heard = [];
    const stopSelected = OnGallerySelected((kind) => heard.push(`selected:${kind}`));
    const stopDeploy = OnDeployChange(() => heard.push('deploy'));
    NotifyGallerySelected('card');
    ToggleRowOpen('starter');
    ToggleRowOpen('starter');
    assert.deepEqual(heard, ['selected:card', 'deploy', 'deploy']);
    stopSelected();
    stopDeploy();
    NotifyGallerySelected('card');
    assert.equal(heard.length, 3);
});

test('Follow the selection follows the kind selected last, the card first by default', () =>
{
    const selected = {
        card: 'fixture.cardA',
        item: 'weapon.sword',
    };
    assert.equal(SelectedPath(files, selected), strike.path);
    assert.equal(SelectedPath(files, selected, 'card'), strike.path);
    assert.equal(SelectedPath(files, selected, 'item'), sword.path);
    assert.equal(SelectedPath(files, { card: 'fixture.cardA' }, 'item'), strike.path);
    assert.equal(SelectedPath(files, {}, 'item'), null);
});

test('every gallery kind that selects maps to a record kind', () =>
{
    assert.equal(actions.galleryKinds.cards, 'card');
    assert.equal(actions.galleryKinds.items, 'item');
});

test('the explorer keys stay quiet while typing in the search box', () =>
{
    assert.equal(actionAt('Delete', true, true), undefined);
    assert.equal(actionAt('F2', true, true), undefined);
});
