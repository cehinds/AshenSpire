// tests/game-settings.test.mjs - the game settings helpers find, read and write one key of a
// module settings file. Every value is data in tests/fixtures/game-settings-cases.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ValueText } from '../tools/score-studio/contentEditor/keyedPath.js';
import cases from './fixtures/game-settings-cases.json' with { type: 'json' };
import {
    KeyedPathFor,
    ParseKeyedPath,
    ReadSettingsValue,
    ResolveBalanceAlias,
    ResolveSettingsTarget,
    SettingsFileFor,
    WriteKeyedFileText,
    WriteSettingsValue,
} from '../tools/lib/gameSettings.mjs';

const { names, testNames } = cases;

function writeJson(
    root,
    path,
    value,
)
{
    const absolute = join(root, path);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(
        absolute,
        ValueText(value),
        cases.encoding,
    );
}

function makeTree()
{
    const root = mkdtempSync(join(tmpdir(), cases.tempPrefix));
    writeJson(
        root,
        cases.mapPath,
        cases.map,
    );
    writeJson(
        root,
        cases.modulePath,
        cases.module,
    );
    return root;
}

function withTree(body)
{
    const root = makeTree();
    try
    {
        body(root);
    }
    finally
    {
        rmSync(root, {
            recursive: true,
            force: true,
        });
    }
}

test(testNames.mapsStems, () =>
{
    withTree((root) =>
    {
        assert.equal(SettingsFileFor(names.stem, root), cases.modulePath);
        assert.equal(SettingsFileFor(names.unknownStem, root), undefined);
        assert.equal(KeyedPathFor(names.otherStem, root), names.keyedPath);
    });
});

test(testNames.keyedPath, () =>
{
    const parsed = ParseKeyedPath(names.keyedPath);
    assert.deepEqual(parsed, {
        file: names.plainPath,
        key: names.otherStem,
    });
    assert.equal(ParseKeyedPath(names.plainPath).key, undefined);
});

test(testNames.aliases, () =>
{
    withTree((root) =>
    {
        for (const alias of cases.aliases)
        {
            assert.deepEqual(ResolveBalanceAlias(alias.old, root), {
                file: alias.file,
                key: alias.key,
            });
        }
    });
});

test(testNames.notAliases, () =>
{
    withTree((root) =>
    {
        for (const path of cases.notAliases)
        {
            assert.equal(ResolveBalanceAlias(path, root), null);
        }
    });
});

test(testNames.targets, () =>
{
    withTree((root) =>
    {
        const keyed = ResolveSettingsTarget(names.keyedPath, root);
        const [first] = cases.aliases;
        const viaAlias = ResolveSettingsTarget(first.old, root);
        assert.equal(keyed.key, names.otherStem);
        assert.equal(viaAlias.key, first.key);
    });
});

test(testNames.roundTrip, () =>
{
    withTree((root) =>
    {
        assert.deepEqual(ReadSettingsValue(root, names.otherStem), cases.module.balanceTwo);
        WriteSettingsValue(
            root,
            names.stem,
            cases.replacement,
        );
        const written = JSON.parse(readFileSync(join(root, cases.modulePath), cases.encoding));
        assert.deepEqual(written.balanceOne, cases.replacement);
        assert.deepEqual(written.balanceTwo, cases.module.balanceTwo);
        assert.deepEqual(Object.keys(written), Object.keys(cases.module));
    });
});

test(testNames.unknown, () =>
{
    withTree((root) =>
    {
        assert.throws(() => ReadSettingsValue(root, names.unknownStem));
        assert.throws(() =>
            WriteSettingsValue(
                root,
                names.unknownStem,
                cases.replacement,
            )
        );
    });
});

test(testNames.oldPathWrite, () =>
{
    withTree((root) =>
    {
        const [alias] = cases.aliases;
        WriteKeyedFileText(
            root,
            alias.old,
            ValueText(cases.replacement),
        );
        const written = JSON.parse(readFileSync(join(root, cases.modulePath), cases.encoding));
        assert.deepEqual(written[alias.key], cases.replacement);
        assert.deepEqual(written.balanceTwo, cases.module.balanceTwo);
        assert.equal(existsSync(join(root, alias.old)), false);
    });
});
