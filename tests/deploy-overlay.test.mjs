// The local deploy overlay, the deck-items migration and promotion of deployed lists.
// Cases are data in tests/fixtures/deploy-overlay-cases.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    JsonText,
    LoadDeployConfig,
    ReadJsonFile,
    RepositoryRoot,
} from '../tools/deploy-lists-io.mjs';
import { CreateBranch, SwitchBranch } from '../tools/studio-git.mjs';
import { MigrateDeckItemsToLoadouts } from '../tools/deploy-lists-migrate.mjs';
import {
    ApplyLocalDeployOverlay,
    ClearLocalDeploy,
    PromoteDeployLists,
    ReadLocalDeploy,
    WriteLocalDeploy,
} from '../tools/deploy-overlay.mjs';

const cases = JSON.parse(
    readFileSync(new URL('./fixtures/deploy-overlay-cases.json', import.meta.url), 'utf8'),
);
const config = LoadDeployConfig();
const MIGRATION_TIME = '2026-01-01T00:00:00.000Z';

function manifestWith(strategy)
{
    return {
        schema: config.manifestSchema,
        mergeStrategy: strategy,
        lists: cases.lists,
    };
}

function applyStrategy(strategy)
{
    return ApplyLocalDeployOverlay(structuredClone(cases.sources), manifestWith(strategy), config);
}

for (const strategy of config.mergeStrategies)
{
    test(`${strategy} resolves every class, classless and mode target`, () =>
    {
        const expected = cases.strategies[strategy];
        const { deployed } = applyStrategy(strategy);
        assert.equal(deployed.mergeStrategy, strategy);
        assert.deepEqual(deployed.byTarget, expected.byTarget);
        assert.deepEqual(deployed.ignored, expected.ignored);
    });
}

test('every strategy has a case', () =>
{
    assert.deepEqual(Object.keys(cases.strategies).sort(), [...config.mergeStrategies].sort());
});

test('the overlay never changes its inputs', () =>
{
    const sources = structuredClone(cases.sources);
    const manifest = manifestWith(config.defaultMergeStrategy);
    const sourcesBefore = structuredClone(sources);
    const manifestBefore = structuredClone(manifest);
    ApplyLocalDeployOverlay(sources, manifest, config);
    assert.deepEqual(sources, sourcesBefore);
    assert.deepEqual(manifest, manifestBefore);
});

test('a list replaces the deck with its id and is appended otherwise', () =>
{
    const { decks, loadouts } = applyStrategy(config.defaultMergeStrategy);
    const replaced = decks.customDecks.find((deck) => deck.id === 'deck_existing');
    assert.equal(decks.customDecks.filter((deck) => deck.id === 'deck_existing').length, 1);
    assert.equal(replaced.name, 'Existing replaced');
    assert.deepEqual(replaced.cardIds, ['new.one']);
    assert.equal(replaced.isActiveDeckList, true);
    assert.equal(replaced.notes, 'kept note');
    assert.ok(decks.customDecks.some((deck) => deck.id === 'deck_a'));
    assert.deepEqual(loadouts.loadouts.map((loadout) => loadout.id), [
        'loadout_a',
        'loadout_b',
        'loadout_any',
    ]);
    assert.ok(decks.customDecks.every((deck) => !('itemKeys' in deck)));
});

for (const invalid of cases.invalid)
{
    test(`${invalid.label} throws and names the value`, () =>
    {
        assert.throws(
            () => ApplyLocalDeployOverlay(cases.sources, invalid.manifest, config),
            (error) => error.message.includes(invalid.message),
        );
    });
}

test('migration moves item keys into loadouts and leaves decks cards-only', () =>
{
    const empty = structuredClone(cases.sources.loadouts);
    const migrated = MigrateDeckItemsToLoadouts(
        cases.migration.decks,
        empty,
        config,
        MIGRATION_TIME,
    );
    assert.deepEqual(migrated.loadouts.loadouts, cases.migration.expectedLoadouts);
    assert.ok(migrated.decks.customDecks.every((deck) => !('itemKeys' in deck)));
    assert.deepEqual(migrated.decks.customDecks[0].cardIds, ['c.1']);
    assert.ok('itemKeys' in cases.migration.decks.customDecks[0], 'the input is not changed');
});

test('migration run twice gives identical output', () =>
{
    const first = MigrateDeckItemsToLoadouts(
        cases.migration.decks,
        cases.sources.loadouts,
        config,
        MIGRATION_TIME,
    );
    const second = MigrateDeckItemsToLoadouts(
        first.decks,
        first.loadouts,
        config,
        MIGRATION_TIME,
    );
    assert.deepEqual(second, first);
});

test('the committed Studio decks hold cards only and every loadout is well formed', () =>
{
    const decks = ReadJsonFile(join(RepositoryRoot, config.promotedDecksPath));
    const loadouts = ReadJsonFile(join(RepositoryRoot, config.promotedLoadoutsPath));
    assert.ok(decks.customDecks.every((deck) => !('itemKeys' in deck)));
    assert.equal(loadouts.schema, config.loadoutsSchema);
    for (const loadout of loadouts.loadouts)
    {
        assert.equal(loadout.kind, config.loadoutKind);
        assert.ok(config.deployModes.includes(loadout.deployMode));
        assert.ok(Array.isArray(loadout.itemKeys));
    }
});

test('the stock deployment is empty and carries the configured target key', () =>
{
    const stock = ReadJsonFile(join(RepositoryRoot, 'games/ashenspire/content/studioDeploy.json'));
    assert.deepEqual(stock.byTarget, {});
    assert.deepEqual(stock.ignored, []);
    assert.equal(stock.mergeStrategy, config.defaultMergeStrategy);
    assert.equal(config.targetKey, undefined, 'the stock document owns the key format');
    assert.deepEqual(Object.keys(stock.targetKey).sort(), ['classlessToken', 'separator']);
    assert.equal(typeof stock.coreCardPrefix, 'string');
    assert.deepEqual(Object.keys(stock.startingTarget).sort(), ['deployMode', 'kind']);
});

function makePromoteRoot()
{
    const root = mkdtempSync(join(tmpdir(), 'deploy-promote-'));
    const decksPath = join(root, config.promotedDecksPath);
    const loadoutsPath = join(root, config.promotedLoadoutsPath);
    mkdirSync(join(decksPath, '..'), { recursive: true });
    writeFileSync(decksPath, JsonText(cases.promote.decksFile));
    writeFileSync(loadoutsPath, JsonText(cases.promote.loadoutsFile));
    const stockPath = join(root, config.stockDeployPath);
    mkdirSync(join(stockPath, '..'), { recursive: true });
    writeFileSync(stockPath, JsonText(cases.sources.deploy));
    WriteLocalDeploy(root, manifestWith(config.defaultMergeStrategy), config);
    return root;
}

test('promoting lists writes only the two promoted files as 2-space JSON', () =>
{
    const root = makePromoteRoot();
    try
    {
        const result = PromoteDeployLists(
            root,
            [
                'deck_a',
                'loadout_a',
            ],
            config,
            cases.promote.nowIso,
        );
        assert.deepEqual(result.written.sort(), [
            config.promotedDecksPath,
            config.promotedLoadoutsPath,
        ].sort());
        for (const written of result.written)
        {
            const text = readFileSync(join(root, written), 'utf8');
            assert.equal(text, JsonText(JSON.parse(text)));
            assert.ok(text.endsWith('\n'));
        }
        const decks = ReadJsonFile(join(root, config.promotedDecksPath));
        const loadouts = ReadJsonFile(join(root, config.promotedLoadoutsPath));
        assert.ok(decks.customDecks.some((deck) => deck.id === 'deck_a'));
        assert.equal(loadouts.loadouts[0].id, 'loadout_a');
        assert.equal(loadouts.loadouts[0].updatedAt, cases.promote.nowIso);
        assert.ok(decks.customDecks.every((deck) => !('itemKeys' in deck)));
    }
    finally
    {
        rmSync(root, { recursive: true, force: true });
    }
});

test('promoting only a deck leaves the loadouts file alone', () =>
{
    const root = makePromoteRoot();
    try
    {
        const result = PromoteDeployLists(root, ['deck_a'], config, cases.promote.nowIso);
        assert.deepEqual(result.written, [config.promotedDecksPath]);
        const loadouts = ReadJsonFile(join(root, config.promotedLoadoutsPath));
        assert.deepEqual(loadouts, cases.promote.loadoutsFile);
    }
    finally
    {
        rmSync(root, { recursive: true, force: true });
    }
});

test('promoting an unknown list id throws', () =>
{
    const root = makePromoteRoot();
    try
    {
        assert.throws(
            () => PromoteDeployLists(root, ['no_such_list'], config),
            (error) => error.message.includes('no_such_list'),
        );
    }
    finally
    {
        rmSync(root, { recursive: true, force: true });
    }
});

test('the local manifest is written, read and cleared', () =>
{
    const root = makePromoteRoot();
    try
    {
        assert.equal(ReadLocalDeploy(root, config).lists.length, cases.lists.length);
        ClearLocalDeploy(root, config);
        assert.equal(ReadLocalDeploy(root, config), null);
    }
    finally
    {
        rmSync(root, { recursive: true, force: true });
    }
});

test('git helpers refuse branch names outside the configured pattern', async () =>
{
    for (const name of cases.badBranchNames)
    {
        const switched = await SwitchBranch(RepositoryRoot, name, config);
        const created = await CreateBranch(RepositoryRoot, name, config);
        assert.equal(switched.ok, false, name);
        assert.equal(created.ok, false, name);
    }
});

test('a deck with repeated cards stores each id once with its copies', () =>
{
    const deckKind = config.kinds.find((kind) => kind.copiesField);
    const repeated = cases.copies;
    const manifest = {
        schema: config.manifestSchema,
        mergeStrategy: config.defaultMergeStrategy,
        lists: [repeated.list],
    };
    const { decks, deployed } = ApplyLocalDeployOverlay(
        structuredClone(cases.sources),
        manifest,
        config,
    );
    const stored = decks[deckKind.promotedCollection].find((deck) => deck.id === repeated.list.id);
    assert.deepEqual(stored[deckKind.itemField], repeated.storedIds);
    assert.deepEqual(stored[deckKind.copiesField], repeated.storedCopies);
    const entries = Object.values(deployed.byTarget).flatMap((target) => target.entries);
    assert.deepEqual(entries, repeated.list[deckKind.itemField]);
});
