// The Solution Explorer (U) and the Code view (K): the file tree from fixture records, and the
// code view's parse, validate and apply path (docs/design/studio-mockup-port.md, sections 2 and 5).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import explorer from '../tools/score-studio/studio/workspace/config/explorerConfig.js';
import {
    BuildTree,
    ExplorerFiles,
    ExplorerRows,
    FileMatches,
    FolderKeys,
    FolderKeysOf,
    RowTypes,
} from '../tools/score-studio/studio/workspace/explorer/explorerModel.js';

import {
    ApplyEdit,
    IsStale,
    RevertEdit,
} from '../tools/score-studio/studio/workspace/code/codeApply.js';
import {
    ApplyText,
    CaretPosition,
    JsonProblem,
    LineNumbers,
} from '../tools/score-studio/studio/workspace/code/codeModel.js';
import {
    ActivePath,
    CloseTab,
    DraftOf,
    IsDirty,
    KeepBase,
    OnCodeChange,
    OpenTab,
    OpenTabs,
    ProblemOf,
    ResetCodeState,
    SetDraft,
} from '../tools/score-studio/studio/workspace/code/codeState.js';
import {
    ProblemText,
    StatusText,
} from '../tools/score-studio/studio/workspace/code/codeStatus.js';

import { GuardUnappliedCode } from '../tools/score-studio/studio/workspace/code/codeUnload.js';

const STUDIO_URL = '../tools/score-studio/';
const readJson = (path) => JSON.parse(readFileSync(
    fileURLToPath(new URL(STUDIO_URL + path, import.meta.url)),
    'utf8',
));
const panes = readJson('studio/workspace/config/panes.json');
const menuMap = readJson('studio/workspace/menus/menuMap.json');
const paneTitles = readJson('studioText/workspacePanels.json').panes;
const { kinds, paths } = explorer;

const SAVE_DECKS_PATH = 'games/ashenspire/content/studio/decks.json';
const SAVE_CARDS_PATH = 'games/ashenspire/packs/core/cards.json';

function fixtureSource()
{
    return {
        saveFiles: [
            { name: 'decks', path: SAVE_DECKS_PATH },
            { name: 'cards', path: SAVE_CARDS_PATH },
        ],
        cards: [
            { id: 'core.fixtureCard', name: 'Strike', changed: false },
            { id: 'custom.slash', name: 'Slash', changed: true },
        ],
        items: [{ key: 'weapon:sword', name: 'Vigil Blade' }],
        decks: [{ id: 'starter', name: 'Starter Deck' }],
        loadouts: [{ id: 'a/b', name: 'Odd Id' }],
    };
}

function view(overrides = {})
{
    return {
        query: '',
        folded: new Set(),
        onlyChanged: false,
        ...overrides,
    };
}

function pathsOf(rows)
{
    return rows
        .filter((row) => row.type === RowTypes.file)
        .map((row) => row.file.path);
}

test('the files are the Save files and one JSON file per record', () =>
{
    const files = ExplorerFiles(fixtureSource());
    assert.equal(files.length, 7);
    const saved = files.filter((file) => file.kind === kinds.save);
    assert.deepEqual(saved.map((file) => file.path), [SAVE_DECKS_PATH, SAVE_CARDS_PATH]);
    assert.deepEqual(saved.map((file) => file.ref), ['decks', 'cards']);
    assert.ok(saved.every((file) => file.generated));
    const card = files.find((file) => file.ref === 'core.fixtureCard');
    assert.equal(card.path, 'cards/core.fixtureCard.json');
    assert.equal(card.kind, kinds.card);
    assert.equal(card.label, 'Strike');
});

test('a slash inside an id stays one file name', () =>
{
    const odd = ExplorerFiles(fixtureSource()).find((file) => file.kind === kinds.loadout);
    assert.equal(odd.path, `loadouts/a${paths.separatorReplacement}b.json`);
    assert.equal(odd.ref, 'a/b');
});

test('the tree nests folders by their path and keeps files in their folder', () =>
{
    const tree = BuildTree(ExplorerFiles(fixtureSource()));
    assert.deepEqual(
        Object.keys(tree.folders).sort(),
        ['cards', 'decks', 'equipment', 'games', 'loadouts'],
    );
    const studio = tree.folders.games.folders.ashenspire.folders.content.folders.studio;
    assert.equal(studio.key, 'games/ashenspire/content/studio');
    assert.deepEqual(studio.files.map((file) => file.name), ['decks.json']);
    assert.deepEqual(FolderKeysOf(SAVE_DECKS_PATH), [
        'games',
        'games/ashenspire',
        'games/ashenspire/content',
        'games/ashenspire/content/studio',
    ]);
    assert.ok(FolderKeys(ExplorerFiles(fixtureSource())).includes('games/ashenspire/packs/core'));
});

test('rows list folders before files, sorted, with their depth', () =>
{
    const { rows, count } = ExplorerRows(ExplorerFiles(fixtureSource()), view());
    assert.equal(count, 7);
    assert.equal(rows[0].type, RowTypes.folder);
    assert.equal(rows[0].name, 'cards');
    assert.equal(rows[0].depth, 0);
    assert.equal(rows[1].type, RowTypes.file);
    assert.equal(rows[1].depth, 1);
    assert.deepEqual(
        pathsOf(rows).filter((path) => path.startsWith('cards/')),
        ['cards/core.fixtureCard.json', 'cards/custom.slash.json'],
    );
});

test('a folded folder hides its files, and a search opens it again', () =>
{
    const files = ExplorerFiles(fixtureSource());
    const folded = new Set(['cards']);
    const closed = ExplorerRows(files, view({ folded })).rows;
    assert.equal(closed.find((row) => row.key === 'cards').folded, true);
    assert.ok(!pathsOf(closed).some((path) => path.startsWith('cards/')));
    const searched = ExplorerRows(files, view({ folded, query: 'slash' })).rows;
    assert.deepEqual(pathsOf(searched), ['cards/custom.slash.json']);
    assert.equal(searched.find((row) => row.key === 'cards').folded, false);
});

test('a search matches the path and the record name, and drops empty folders', () =>
{
    const files = ExplorerFiles(fixtureSource());
    assert.deepEqual(
        pathsOf(ExplorerRows(files, view({ query: 'vigil' })).rows),
        ['equipment/weapon:sword.json'],
    );
    const { rows, count } = ExplorerRows(files, view({ query: 'VIGIL' }));
    assert.equal(count, 1);
    assert.deepEqual(rows.map((row) => row.name ?? row.file.name), ['equipment', 'weapon:sword.json']);
    assert.equal(ExplorerRows(files, view({ query: 'nothing here' })).rows.length, 0);
    assert.ok(FileMatches(files[0], '   '));
});

test('only changed shows the files with pending changes', () =>
{
    const files = ExplorerFiles(fixtureSource());
    const { rows, count } = ExplorerRows(files, view({ onlyChanged: true }));
    assert.equal(count, 1);
    assert.deepEqual(pathsOf(rows), ['cards/custom.slash.json']);
});

test('the View menu offers the explorer and the code view, and both panes are shown', () =>
{
    const windowEntries = menuMap.menus.View;
    const offered = windowEntries
        .filter((entry) => entry.action === 'pane')
        .map((entry) => entry.arg);
    assert.ok(offered.includes(explorer.panes.explorer));
    assert.ok(offered.includes(explorer.panes.code));
    for (const id of [explorer.panes.explorer, explorer.panes.code])
    {
        const pane = panes.panes.find((entry) => entry.id === id);
        assert.ok(pane, id);
        assert.notEqual(pane.hidden, true, `${id} is shown`);
        assert.ok(paneTitles[id], `${id} has a title`);
    }
});

const CARD_FILE = {
    path: 'cards/core.fixtureCard.json',
    name: 'core.fixtureCard.json',
    kind: kinds.card,
    ref: 'core.fixtureCard',
};
const SAVE_FILE = {
    path: SAVE_DECKS_PATH,
    name: 'decks.json',
    kind: kinds.save,
    ref: 'decks',
};

// A fake document: apply records what it was given and answers like the card path does.
function fakeDocument({ writable = true, problem = '' } = {})
{
    const applied = [];
    return {
        applied,
        writable,
        apply: (text) =>
        {
            applied.push(text);
            return {
                problem,
                name: 'Strike',
            };
        },
    };
}

test('a JSON problem names the line it is on', () =>
{
    assert.equal(JsonProblem('{"name": "Strike"}'), null);
    const broken = JsonProblem('{\n  "name": "Strike"\n  "cost": 1\n}');
    assert.equal(broken.line, 3);
    assert.ok(broken.message.length > 0);
    assert.equal(JsonProblem('{ "name": ').line, 1);
    assert.equal(JsonProblem('{\n"a": 1,\n"b": ').line, 3);
});

test('the caret and the line numbers follow the text', () =>
{
    assert.deepEqual(CaretPosition('ab\ncde', 0), { line: 1, column: 1 });
    assert.deepEqual(CaretPosition('ab\ncde', 5), { line: 2, column: 3 });
    assert.deepEqual(LineNumbers('a\nb\nc'), [1, 2, 3]);
});

test('invalid JSON is refused with its line and nothing is applied', () =>
{
    const document = fakeDocument();
    const result = ApplyText(document, '{ "name": ');
    assert.equal(result.ok, false);
    assert.equal(result.line, 1);
    assert.ok(result.problem);
    assert.deepEqual(document.applied, []);
});

test('a read-only document is never applied', () =>
{
    const document = fakeDocument({ writable: false });
    const result = ApplyText(document, '{"name": "Strike"}');
    assert.equal(result.ok, false);
    assert.deepEqual(document.applied, []);
});

test('valid JSON goes to the document, and its refusal comes back as the problem', () =>
{
    const accepting = fakeDocument();
    const text = '{"id": "core.fixtureCard", "name": "Strike II"}';
    const ok = ApplyText(accepting, text);
    assert.equal(ok.ok, true);
    assert.equal(ok.name, 'Strike');
    assert.deepEqual(accepting.applied, [text]);
    const refusing = fakeDocument({ problem: 'The id cannot change.' });
    const refused = ApplyText(refusing, text);
    assert.equal(refused.ok, false);
    assert.equal(refused.problem, 'The id cannot change.');
});

test('tabs open once, the last opened shows, and closing moves to the next', () =>
{
    ResetCodeState();
    let changes = 0;
    const stop = OnCodeChange(() => changes++);
    OpenTab(CARD_FILE);
    OpenTab(SAVE_FILE);
    OpenTab(CARD_FILE);
    assert.deepEqual(OpenTabs().map((tab) => tab.path), [CARD_FILE.path, SAVE_FILE.path]);
    assert.equal(ActivePath(), CARD_FILE.path);
    CloseTab(CARD_FILE.path);
    assert.equal(ActivePath(), SAVE_FILE.path);
    CloseTab(SAVE_FILE.path);
    assert.equal(ActivePath(), null);
    assert.equal(changes, 5);
    stop();
});

test('a failed apply keeps the edits and the problem; an applied one clears both', () =>
{
    ResetCodeState();
    OpenTab(CARD_FILE);
    SetDraft(CARD_FILE.path, '{ "name": ');
    const document = fakeDocument();
    const failed = ApplyEdit(CARD_FILE, document, '{ "name": ');
    assert.equal(failed.ok, false);
    assert.equal(IsDirty(CARD_FILE.path), true);
    assert.equal(ProblemOf(CARD_FILE.path).line, 1);
    assert.deepEqual(document.applied, []);
    const fixed = '{"id": "core.fixtureCard"}';
    SetDraft(CARD_FILE.path, fixed);
    const applied = ApplyEdit(CARD_FILE, document, fixed);
    assert.equal(applied.ok, true);
    assert.equal(IsDirty(CARD_FILE.path), false);
    assert.equal(ProblemOf(CARD_FILE.path), undefined);
    assert.deepEqual(document.applied, [fixed]);
});

test('revert drops the edits and the problem', () =>
{
    ResetCodeState();
    OpenTab(CARD_FILE);
    SetDraft(CARD_FILE.path, 'x');
    ApplyEdit(CARD_FILE, fakeDocument(), 'x');
    RevertEdit(CARD_FILE);
    assert.equal(DraftOf(CARD_FILE.path), undefined);
    assert.equal(ProblemOf(CARD_FILE.path), undefined);
});

test('the status line puts the problem first and says nothing was saved', () =>
{
    const quiet = StatusText({
        text: 'a\nb',
        caret: 2,
        problem: null,
        readOnly: false,
    });
    assert.ok(quiet.startsWith('Ln 2, Col 1'));
    assert.ok(quiet.includes('2 lines'));
    const loud = StatusText({
        text: 'a',
        caret: 0,
        problem: { line: 3, message: 'Unexpected token' },
        readOnly: true,
    });
    assert.ok(loud.startsWith(ProblemText({ line: 3, message: 'Unexpected token' })));
    assert.ok(loud.includes('Line 3: Unexpected token'));
    assert.ok(loud.includes('Nothing was saved'));
    assert.ok(loud.includes('Read-only'));
    assert.ok(ProblemText({ line: null, message: 'x' }).includes('Line ?'));
});

test('leaving the page is blocked only while a Code file has edits not applied', () =>
{
    ResetCodeState();
    const blocked = [];
    const event = {
        preventDefault: () => blocked.push(true),
        returnValue: undefined,
    };
    assert.equal(GuardUnappliedCode(event), false);
    assert.deepEqual(blocked, []);
    SetDraft(CARD_FILE.path, '{}');
    assert.equal(GuardUnappliedCode(event), true);
    assert.deepEqual(blocked, [true]);
    assert.equal(event.returnValue, '');
    ResetCodeState();
});

test('edits know the record text they began from, and a changed record is stale', () =>
{
    ResetCodeState();
    assert.equal(IsStale(CARD_FILE, 'any'), false);
    KeepBase(CARD_FILE.path, 'first');
    KeepBase(CARD_FILE.path, 'second');
    assert.equal(IsStale(CARD_FILE, 'first'), false);
    assert.equal(IsStale(CARD_FILE, 'newer'), true);
    SetDraft(CARD_FILE.path, null);
    assert.equal(IsStale(CARD_FILE, 'newer'), false);
    ResetCodeState();
});

