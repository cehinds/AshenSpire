// Coverage ratchet: the studio-coverage check must pass and coverage must not sink below its floor.
// Each guard is shown failing on a planted fault in a temp rules file, never on real files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
    resolve,
} from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TOOL = join(ROOT, 'tools', 'studio-coverage.mjs');
const RULES_FILE = join(ROOT, 'docs', 'score-studio', 'coverage-rules.json');
const TEMP_PREFIX = 'studio-coverage-';
const RULES_FLAG = '--rules';
const CHECK_FLAG = '--check';
const FRESH_FLAG = '--check-fresh';
const JSON_INDENT = 2;
const IMPOSSIBLE_PERCENT = 101;
const MISSING_FILE = 'docs/score-studio/does-not-exist.json';

function runCheck(rulesPath, flag = CHECK_FLAG)
{
    const args = [
        TOOL,
        flag,
    ];
    if (rulesPath)
    {
        args.push(RULES_FLAG, rulesPath);
    }
    const result = spawnSync(
        process.execPath,
        args,
        {
            cwd: ROOT,
            encoding: 'utf8',
        },
    );
    return {
        status: result.status,
        output: result.stderr + result.stdout,
    };
}

function withPlantedRules(change, run)
{
    const folder = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
    try
    {
        const rules = JSON.parse(readFileSync(RULES_FILE, 'utf8'));
        change(rules, folder);
        const rulesPath = join(folder, 'rules.json');
        writeFileSync(rulesPath, JSON.stringify(rules, null, JSON_INDENT));
        run(rulesPath, folder);
    }
    finally
    {
        rmSync(folder, {
            recursive: true,
            force: true,
        });
    }
}

test('the real coverage check passes: rules cover every source, above the floor', () =>
{
    const result = runCheck();
    assert.equal(result.status, 0, result.output);
});

test('a config source with no rule fails the check', () =>
{
    withPlantedRules(
        (rules) =>
        {
            rules.rules = [];
        },
        (rulesPath) =>
        {
            const result = runCheck(rulesPath);
            assert.equal(result.status, 1);
            assert.match(result.output, /no rule in/);
        },
    );
});

test('a stale coverage.json fails only the local fresh check', () =>
{
    withPlantedRules(
        (rules) =>
        {
            rules.settings.output = MISSING_FILE;
        },
        (rulesPath) =>
        {
            const fresh = runCheck(rulesPath, FRESH_FLAG);
            assert.equal(fresh.status, 1);
            assert.match(fresh.output, /is stale/);
            assert.equal(runCheck(rulesPath).status, 0);
        },
    );
});

test('coverage below the floor fails the check', () =>
{
    withPlantedRules(
        (rules, folder) =>
        {
            const floorPath = join(folder, 'floor.json');
            writeFileSync(floorPath, JSON.stringify({
                percent: IMPOSSIBLE_PERCENT,
                kindPercent: 0,
            }));
            rules.settings.floor = floorPath;
        },
        (rulesPath) =>
        {
            const result = runCheck(rulesPath);
            assert.equal(result.status, 1);
            assert.match(result.output, /coverage percent fell to/);
        },
    );
});

test('the floor file holds a number for every floor key', () =>
{
    const rules = JSON.parse(readFileSync(RULES_FILE, 'utf8'));
    const floor = JSON.parse(readFileSync(join(ROOT, rules.settings.floor), 'utf8'));
    for (const key of rules.settings.floorKeys)
    {
        assert.equal(typeof floor[key], 'number', `${rules.settings.floor} lacks ${key}`);
    }
});
