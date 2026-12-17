import test from 'node:test';
import assert from 'node:assert/strict';
import {
    readFileSync,
    readdirSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    writeFileSync,
    copyFileSync,
    rmSync,
} from 'node:fs';
import { join, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { readSourceTextSync } from './helpers/read-source.mjs';
import { IsTestFile, RunnerSettings, WalksDirectory } from './helpers/test-registry.mjs';
import { JobMatrix, LaneMatrix } from './helpers/test-shards.mjs';
import {
    parseRunNodeOptions,
    discoveryShardFiles,
    discoverySpeedFiles,
    SLOW_DISCOVERED,
    ISOLATED_TIMING_DISCOVERED,
    discoveryExecutionBatches,
    reporterSummaryCounts,
    runDiscoveryBatches,
    selftestInGroup,
    shardSummaryCounts,
} from './run-node-lanes.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RUNNER = readSourceTextSync(join(ROOT, 'tests/run-node.mjs'));
const REGISTRY = JSON.parse(readSourceTextSync(join(ROOT, 'tests/registry.json')));
const RUNNER_SETTINGS = RunnerSettings(REGISTRY);
const ELSEWHERE = RUNNER_SETTINGS.lanes.elsewhere;
const EXPECTED_ELSEWHERE_COUNT = 3;
const SHARD_PLANS = RUNNER_SETTINGS.shards;
const DEV_SHARD_JOB = 'tests-discovered';
const CI_SHARD_JOB = 'ci-test-discovered';
const SLOW_LANE = 'slow';
const SLOW_PLATFORM = 'windows-latest';
const INLINE_TEST_FILE = /'tests\/[^'\n]+\.test\.mjs'/;
const PLAN_JOB = 'plan';
const MATRIX_TOOL = 'tools/test-matrix.mjs';
const INLINE_SHARD = /['"]\d+\/\d+['"]/;

test('default and old lane flags retain their complete original work', () =>
{
    assert.deepEqual(parseRunNodeOptions([]), {
        core: true,
        selftests: true,
        discovered: true,
        shard: null,
        selftestGroup: null,
        slow: 'include',
    });
    assert.deepEqual(parseRunNodeOptions(['--no-selftests']), {
        core: true,
        selftests: false,
        discovered: true,
        shard: null,
        selftestGroup: null,
        slow: 'include',
    });
    assert.deepEqual(parseRunNodeOptions(['--selftests-only']), {
        core: false,
        selftests: true,
        discovered: false,
        shard: null,
        selftestGroup: null,
        slow: 'include',
    });
    assert.deepEqual(parseRunNodeOptions(['--no-selftests', '--no-discovered']), {
        core: true,
        selftests: false,
        discovered: false,
        shard: null,
        selftestGroup: null,
        slow: 'include',
    });
    assert.deepEqual(
        parseRunNodeOptions([
            '--discovered-only',
            '--shard',
            '1/4',
        ]),
        {
            core: false,
            selftests: false,
            discovered: true,
            shard: {
                index: 1,
                count: 4,
            },
            selftestGroup: null,
            slow: 'include',
        },
    );
});

test('malformed, duplicate, unknown and incompatible selections are refused', () =>
{
    const bad = [
        ['--typo'],
        ['--no-selftests', '--no-selftests'],
        ['--shard'],
        ['--shard', '0/2'],
        ['--discovered-only', '--no-discovered'],
        ['--discovered-only', '--no-selftests'],
        ['--selftests-only', '--discovered-only'],
        ['--selftests-only', '--no-discovered'],
        ['--selftests-only', '--no-selftests'],
        ['--selftest-group'],
        ['--selftest-group', 'link'],
        [
            '--selftests-only',
            '--selftest-group',
            'typo',
        ],
        [
            '--selftests-only',
            '--selftest-group',
            'link',
            '--selftest-group',
            'other',
        ],
        ['--no-slow'],
        ['--slow-only'],
        ['--no-selftests', '--no-slow'],
        ['--selftests-only', '--slow-only'],
        [
            '--discovered-only',
            '--no-slow',
            '--slow-only',
        ],
        [
            '--discovered-only',
            '--no-slow',
            '--no-slow',
        ],
    ];
    for (
        const value of [
            '',
            'all',
            '1',
            '4/4',
            '0/0',
            '-1/4',
            '01/4',
            '1/04',
            '1/2/3',
            ' 1/2',
            '0/9007199254740992',
        ]
    )
    {
        bad.push([
            '--discovered-only',
            '--shard',
            value,
        ]);
    }
    for (const args of bad)
    {
        assert.throws(
            () => parseRunNodeOptions(args),
            undefined,
            args.join(' '),
        );
    }
});

test('discovered shards preserve order and cover each original file exactly once', () =>
{
    for (let size = 1; size <= 80; size++)
    {
        const files = Array.from({ length: size }, (_, i) => `tests/${i}.test.mjs`);
        assert.deepEqual(discoveryShardFiles(files, null), files);
        assert.notEqual(discoveryShardFiles(files, null), files);
        for (let count = 1; count <= Math.min(size, 9); count++)
        {
            const picked = Array.from(
                { length: count },
                (_, index) => discoveryShardFiles(files, { index, count }),
            );
            assert.deepEqual(picked.flat().sort(), [...files].sort());
            for (const shard of picked)
            {
                assert.deepEqual(
                    shard.map(file => files.indexOf(file)),
                    shard.map(file => files.indexOf(file)).sort((a, b) => a - b),
                );
                assert.ok(
                    shard.length === Math.floor(size / count)
                        || shard.length === Math.ceil(size / count),
                );
            }
        }
    }
    assert.throws(() => discoveryShardFiles([], null), /zero-work/);
    assert.throws(() => discoveryShardFiles(['one'], { index: 1, count: 2 }), /zero-work/);
});

test('slow selection splits the discovered corpus exactly in two and composes with shards', () =>
{
    assert.deepEqual(
        parseRunNodeOptions([
            '--discovered-only',
            '--no-slow',
            '--shard',
            '0/4',
        ]).slow,
        'exclude',
    );
    assert.deepEqual(parseRunNodeOptions(['--discovered-only', '--slow-only']).slow, 'only');
    const files = [
        'tests/a.test.mjs',
        ...SLOW_DISCOVERED.keys(),
        'tests/z.test.mjs',
    ].sort();
    const fast = discoverySpeedFiles(files, 'exclude');
    const slow = discoverySpeedFiles(files, 'only');
    assert.deepEqual(discoverySpeedFiles(files, 'include'), files);
    assert.deepEqual(slow, [...SLOW_DISCOVERED.keys()].sort());
    assert.deepEqual([...fast, ...slow].sort(), files);
    assert.equal(fast.filter(file => slow.includes(file)).length, 0);
    const sharded = Array.from(
        { length: 2 },
        (_, index) => discoveryShardFiles(fast, { index, count: 2 }),
    );
    assert.deepEqual(sharded.flat().sort(), fast);
    assert.throws(() => discoverySpeedFiles(files, 'typo'), /include, exclude or only/);
});

test('every SLOW_DISCOVERED entry names a discovered test file with a reason', () =>
{
    for (const [file, reason] of SLOW_DISCOVERED)
    {
        assert.match(file, /\.test\.mjs$/);
        assert.ok(
            existsSync(join(ROOT, file)),
            `${file} is gone; remove its SLOW_DISCOVERED entry`,
        );
        assert.ok(reason.length > 10, `${file} needs its reason`);
    }
});

test('timing-sensitive files run alone first while every file stays exactly once in its assigned shard', () =>
{
    const timing = [...ISOLATED_TIMING_DISCOVERED.keys()];
    const files = [
        'tests/a.test.mjs',
        timing[0],
        'tests/b.test.mjs',
        timing[1],
        'tests/z.test.mjs',
    ];
    assert.deepEqual(discoveryExecutionBatches(files), [
        [timing[0]],
        [timing[1]],
        [
            'tests/a.test.mjs',
            'tests/b.test.mjs',
            'tests/z.test.mjs',
        ],
    ]);
    for (let count = 1; count <= files.length; count++)
    {
        const assigned = [];
        for (let index = 0; index < count; index++)
        {
            const shard = discoveryShardFiles(files, { index, count });
            const batches = discoveryExecutionBatches(shard);
            assert.deepEqual(batches.flat().sort(), [...shard].sort());
            for (const file of timing)
            {
                if (shard.includes(file))
                {
                    assert.deepEqual(batches.find(batch => batch.includes(file)), [file]);
                }
            }
            assigned.push(...batches.flat());
        }
        assert.deepEqual(assigned.sort(), [...files].sort());
    }
    assert.deepEqual(discoveryExecutionBatches(timing), timing.map(file => [file]));
    assert.deepEqual(discoveryExecutionBatches(['ordinary']), [['ordinary']]);
    assert.throws(() => discoveryExecutionBatches([]), /nonempty/);
    assert.throws(() => discoveryExecutionBatches(['duplicate', 'duplicate']), /unique/);
});

test('the closed timing-isolation list names real discovered files and gives each its measured reason', () =>
{
    assert.deepEqual(
        [...ISOLATED_TIMING_DISCOVERED.keys()],
        ['tests/seed-driven-schedule-and-perf.test.mjs', 'tests/upgrade-tags-and-perf.test.mjs'],
    );
    const discovered = discoveredCorpus();
    for (const [file, reason] of ISOLATED_TIMING_DISCOVERED)
    {
        assert.ok(
            discovered.includes(file),
            `${file} is gone or excluded; remove its timing-isolation entry`,
        );
        assert.ok(reason.length > 10);
    }
});

test('every existing selftest site participates in the exhaustive link/other partition', () =>
{
    // Selftest sites are table rows (`lane: 'selftest', group: '<tool>'`, run by the
    // one loop that applies selftestInGroup to the row's group) plus the lanes
    // that still guard themselves with an explicit `if (SELFTESTS && ...)`.
    const guarded = [
        ...RUNNER.matchAll(
            /if \(SELFTESTS && selftestInGroup\(options\.selftestGroup, '([^']+)'\)\)/g,
        ),
    ].map(match => match[1]);
    const rows = [...RUNNER.matchAll(/lane: 'selftest', group: '([^']+)'/g)].map(match => match[1]);
    const guards = [...rows, ...guarded];
    assert.equal(
        guards.length,
        18,
        'all original selftest call sites are routed',
    );
    assert.equal(new Set(guards).size, guards.length);
    assert.equal(
        (RUNNER.match(/if \(SELFTESTS\b/g) || []).length,
        guarded.length,
        'no ungrouped call site',
    );
    assert.equal(
        (RUNNER.match(/lane: 'selftest'/g) || []).length,
        rows.length,
        'every selftest row names its group',
    );
    assert.match(
        RUNNER,
        /gate\.lane === 'selftest' \? SELFTESTS && selftestInGroup\(options\.selftestGroup, gate\.group\) : CORE/,
        'the table loop applies the group to every selftest row',
    );
    const link = guards.filter(tool => selftestInGroup('link', tool));
    const other = guards.filter(tool => selftestInGroup('other', tool));
    assert.deepEqual(link, ['linkcheck']);
    assert.equal(other.length, 17);
    assert.deepEqual([...link, ...other].sort(), [...guards].sort());
    for (const tool of guards)
    {
        assert.equal(selftestInGroup(null, tool), true);
    }
    assert.throws(() => selftestInGroup('typo', 'linkcheck'));
});

function fixture(run)
{
    // Temporary probes remain on the owner's D: checkout volume. No real tools,
    // assets or modules are linked in: an accidentally executed lane fails.
    const parent = join(ROOT, 'scratch');
    mkdirSync(parent, { recursive: true });
    const dir = mkdtempSync(join(parent, 'run-node-lanes-'));
    mkdirSync(join(dir, 'tests'));
    mkdirSync(join(dir, 'tools'));
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
    copyFileSync(join(ROOT, 'tests/run-node.mjs'), join(dir, 'tests/run-node.mjs'));
    copyFileSync(join(ROOT, 'tests/run-node-lanes.mjs'), join(dir, 'tests/run-node-lanes.mjs'));
    mkdirSync(join(dir, 'tests/helpers'));
    copyFileSync(
        join(ROOT, 'tests/helpers/run-node-fixtures.mjs'),
        join(dir, 'tests/helpers/run-node-fixtures.mjs'),
    );
    copyFileSync(
        join(ROOT, 'tests/helpers/test-registry.mjs'),
        join(dir, 'tests/helpers/test-registry.mjs'),
    );
    copyFileSync(
        join(ROOT, 'tests/helpers/test-registry-file.mjs'),
        join(dir, 'tests/helpers/test-registry-file.mjs'),
    );
    copyFileSync(
        join(ROOT, 'tests/helpers/test-shards.mjs'),
        join(dir, 'tests/helpers/test-shards.mjs'),
    );
    // The runner reads its lanes and limits from the registry and refuses to run without one.
    // Categories are dropped so a switched-off category cannot skip the fixture's own files.
    const registryCopy = JSON.parse(readFileSync(join(ROOT, 'tests/registry.json'), 'utf8'));
    registryCopy.categories = [];
    writeFileSync(join(dir, 'tests/registry.json'), JSON.stringify(registryCopy));
    writeFileSync(
        join(dir, 'tests/engine.test.js'),
        'export function runTests(){throw new Error("ENGINE_LANE_MUST_NOT_RUN")}',
    );
    for (const file of ELSEWHERE.keys())
    {
        writeFileSync(join(dir, file), 'throw new Error("EXCLUDED_TEST_MUST_NOT_RUN");');
    }
    for (const file of ISOLATED_TIMING_DISCOVERED.keys())
    {
        writeFileSync(
            join(dir, file),
            "import test from 'node:test'; test('isolated timing fixture',()=>{});",
        );
    }
    const tools = new Set(
        [...RUNNER.matchAll(/['"]tools\/([^'"]+\.mjs)['"]/g)].map(match => match[1]),
    );
    for (const name of tools)
    {
        if (!ELSEWHERE.has(`tools/${name}`))
        {
            writeFileSync(
                join(
                    dir,
                    'tools',
                    name,
                ),
                'throw new Error("TOOL_LANE_MUST_NOT_RUN");',
            );
        }
    }
    try
    {
        run(dir);
    }
    finally
    {
        assert.ok(
            resolve(dir).startsWith(
                resolve(parent) + '/'.replace(
                    '/',
                    process.platform === 'win32'
                        ? '\\'
                        : '/',
                ),
            ),
        );
        rmSync(dir, { recursive: true, force: true });
    }
}

function invoke(dir, args)
{
    const env = { ...process.env };
    // This subprocess is an independent CLI invocation, not a nested node:test
    // worker. Node otherwise silently refuses its child --test discovery.
    delete env.NODE_TEST_CONTEXT;
    const result = spawnSync(
        process.execPath,
        ['tests/run-node.mjs', ...args],
        {
            cwd: dir,
            env,
            encoding: 'utf8',
            timeout: 30000,
        },
    );
    assert.equal(
        result.error,
        undefined,
        String(result.error),
    );
    return { status: result.status, output: `${result.stdout || ''}${result.stderr || ''}` };
}

test('actual discovery-only subprocess runs its shard without engine, excluded tests or tools', () =>
    fixture(dir =>
    {
        const receipt = join(dir, 'visited.txt');
        for (let i = 0; i < 4; i++)
        {
            writeFileSync(
                join(dir, `tests/probe-${i}.test.mjs`),
                `import test from 'node:test'; import {appendFileSync} from 'node:fs'; test('FILE_${i}',()=>appendFileSync('visited.txt','${i}\\n'));`,
            );
        }
        for (let index = 0; index < 2; index++)
        {
            writeFileSync(receipt, '');
            const result = invoke(dir, [
                '--discovered-only',
                '--shard',
                `${index}/2`,
            ]);
            assert.equal(
                result.status,
                0,
                result.output,
            );
            assert.match(result.output, /3 files, 3 tests, 0 failed/);
            assert.deepEqual(
                readFileSync(receipt, 'utf8').trim().split('\n').sort(),
                index === 0
                    ? ['0', '2']
                    : ['1', '3'],
            );
            assert.doesNotMatch(result.output, /LANE_MUST_NOT_RUN|EXCLUDED_TEST_MUST_NOT_RUN/);
        }
        const empty = invoke(dir, [
            '--discovered-only',
            '--shard',
            '6/7',
        ]);
        assert.equal(
            empty.status,
            2,
            empty.output,
        );
        assert.match(empty.output, /zero-work/);
        assert.doesNotMatch(empty.output, /PASS/);
    }));

test('the real runner continues after a failed isolated file and truthfully totals every batch', () =>
    fixture(dir =>
    {
        const timing = [...ISOLATED_TIMING_DISCOVERED.keys()];
        writeFileSync(
            join(dir, timing[0]),
            "import test from 'node:test'; import assert from 'node:assert/strict'; import {appendFileSync} from 'node:fs'; test('ISOLATED_FAILURE',()=>{appendFileSync('visited.txt','first\\n');assert.fail('failure stays red');});",
        );
        writeFileSync(
            join(dir, timing[1]),
            "import test from 'node:test'; import {appendFileSync} from 'node:fs'; test('ISOLATED_SECOND',()=>appendFileSync('visited.txt','second\\n'));",
        );
        writeFileSync(
            join(dir, 'tests/a.test.mjs'),
            "import test from 'node:test'; import {appendFileSync} from 'node:fs'; test('ORDINARY_REMAINDER',()=>appendFileSync('visited.txt','ordinary\\n'));",
        );
        const result = invoke(dir, ['--discovered-only']);
        assert.equal(
            result.status,
            1,
            result.output,
        );
        assert.match(result.output, /3 files, 3 tests, 1 failed/);
        assert.match(result.output, /ISOLATED_FAILURE/);
        assert.match(result.output, /ORDINARY_REMAINDER/);
        assert.deepEqual(readFileSync(join(dir, 'visited.txt'), 'utf8').trim().split('\n'), [
            'first',
            'second',
            'ordinary',
        ]);
    }));

test('registry switches skip a whole file and one named test, and say so', () => fixture(dir =>
{
    const write = (file, body) =>
        writeFileSync(
            join(dir, file),
            `import test from 'node:test'; import {appendFileSync} from 'node:fs'; ${body}`,
        );
    write(
        'tests/off-file.test.mjs',
        "test('OFF_FILE',()=>appendFileSync('visited.txt','offfile,'));",
    );
    write(
        'tests/part.test.mjs',
        "test('PART_OFF',()=>appendFileSync('visited.txt','partoff,')); test('PART_ON',()=>appendFileSync('visited.txt','parton,'));",
    );
    write(
        'tests/other.test.mjs',
        "test('PART_OFF',()=>appendFileSync('visited.txt','otherkept,'));",
    );
    const files = {
        'tests/off-file.test.mjs': {
            category: 'general',
            on: false,
            reason: 'FILE_REASON',
            tests: {
                OFF_FILE: true,
            },
        },
        'tests/part.test.mjs': {
            category: 'general',
            on: true,
            tests: {
                PART_OFF: false,
                PART_ON: true,
            },
            reasons: {
                PART_OFF: 'TEST_REASON',
            },
        },
        'tests/other.test.mjs': {
            category: 'general',
            on: true,
            tests: {
                PART_OFF: true,
            },
        },
    };
    writeFileSync(
        join(dir, 'tests/registry.json'),
        JSON.stringify({
            categories: [],
            runner: REGISTRY.runner,
            files,
        }),
    );
    writeFileSync(join(dir, 'visited.txt'), '');
    const result = invoke(dir, ['--discovered-only']);
    assert.equal(
        result.status,
        0,
        result.output,
    );
    assert.match(result.output, /SKIP {2}tests\/off-file\.test\.mjs .*FILE_REASON/);
    assert.match(result.output, /SKIP {2}1 tests in 1 files/);
    assert.match(result.output, /1 files switched off in tests\/registry\.json/);
    const visited = readFileSync(join(dir, 'visited.txt'), 'utf8').split(',');
    assert.ok(!visited.includes('offfile') && !visited.includes('partoff'), visited.join(','));
    assert.ok(visited.includes('parton') && visited.includes('otherkept'), visited.join(','));
}));

test('a stale timing-isolation entry fails discovery rather than silently changing scheduling', () =>
    fixture(dir =>
    {
        rmSync(join(dir, [...ISOLATED_TIMING_DISCOVERED.keys()][0]));
        const result = invoke(dir, ['--discovered-only']);
        assert.equal(
            result.status,
            1,
            result.output,
        );
        assert.match(
            result.output,
            new RegExp(
                'runner\\.lanes\\.isolatedTiming in tests/registry\\.json names '
                    + 'tests/seed-driven-schedule-and-perf\\.test\\.mjs',
            ),
        );
    }));

test('discovery-only keeps failed assertions, syntax errors and stale exclusions red', () =>
    fixture(dir =>
    {
        const probe = join(dir, 'tests/probe.test.mjs');
        writeFileSync(
            probe,
            "import test from 'node:test'; import assert from 'node:assert/strict'; test('ASSERTION_SENTINEL',()=>assert.equal(1,2));",
        );
        let result = invoke(dir, ['--discovered-only']);
        assert.equal(
            result.status,
            1,
            result.output,
        );
        assert.match(result.output, /ASSERTION_SENTINEL/);
        writeFileSync(probe, 'export const SYNTAX_SENTINEL = ;');
        result = invoke(dir, ['--discovered-only']);
        assert.equal(
            result.status,
            1,
            result.output,
        );
        assert.match(result.output, /SyntaxError/);
        writeFileSync(probe, "import test from 'node:test'; test('clean',()=>{});");
        rmSync(join(dir, 'tests/card-removal-flick.test.mjs'));
        result = invoke(dir, ['--discovered-only']);
        assert.equal(
            result.status,
            1,
            result.output,
        );
        assert.match(
            result.output,
            /runner\.lanes\.elsewhere in tests\/registry\.json names tests\/card-removal-flick\.test\.mjs/,
        );
    }));

test('actual link group runs only the original link verdict, and unknown remains red', () =>
    fixture(dir =>
    {
        const link = join(dir, 'tools/linkcheck.mjs');
        writeFileSync(
            link,
            "if(process.argv.slice(2).join(' ')!=='--selftest') throw Error('BAD_ARGS'); console.log('RESULT: LINK_ONLY_SENTINEL.');",
        );
        let result = invoke(dir, [
            '--selftests-only',
            '--selftest-group',
            'link',
        ]);
        assert.equal(
            result.status,
            0,
            result.output,
        );
        assert.match(result.output, /LINK_ONLY_SENTINEL/);
        assert.doesNotMatch(result.output, /LANE_MUST_NOT_RUN|every discovered test file/);
        writeFileSync(link, "console.log('UNKNOWN: cannot test'); process.exit(2);");
        result = invoke(dir, [
            '--selftests-only',
            '--selftest-group',
            'link',
        ]);
        assert.equal(
            result.status,
            1,
            result.output,
        );
        assert.match(result.output, /FAIL.*45\./);
        writeFileSync(link, "console.log('RESULT: LOOKS_GREEN_BUT_FAILED.'); process.exit(1);");
        result = invoke(dir, [
            '--selftests-only',
            '--selftest-group',
            'link',
        ]);
        assert.equal(
            result.status,
            1,
            result.output,
        );
        result = invoke(dir, ['--discovered-only', '--shard']);
        assert.equal(
            result.status,
            2,
            result.output,
        );
    }));

function job(text, name)
{
    const match = new RegExp(`^  ${name}:\\r?$`, 'm').exec(text);
    assert.ok(match, `missing job ${name}`);
    const tail = text.slice(match.index + match[0].length);
    return tail.split(/\n  [a-zA-Z0-9_-]+:\r?\n/)[0];
}

function escapeRegExp(text)
{
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function runMatrixTool(args)
{
    const result = spawnSync(
        process.execPath,
        [
            MATRIX_TOOL,
            ...args,
        ],
        {
            cwd: ROOT,
            encoding: 'utf8',
        },
    );
    assert.equal(
        result.status,
        0,
        `${MATRIX_TOOL} ${args.join(' ')}: ${result.stderr}`,
    );
    return JSON.parse(result.stdout);
}

// The shard job reads its matrix from the plan job, which reads it from the registry.
function assertPlannedMatrix(
    workflow,
    body,
    output,
    toolArgs,
    expected,
)
{
    const needsPlan = new RegExp(
        `needs: (?:${PLAN_JOB}|\\[[^\\]]*\\b${PLAN_JOB}\\b[^\\]]*\\])\\n`,
    );
    assert.match(body, needsPlan);
    const fromPlan = `matrix: \${{ fromJSON(needs.${PLAN_JOB}.outputs.${output}) }}`;
    assert.ok(body.includes(fromPlan), `the job reads its matrix with ${fromPlan}`);
    assert.doesNotMatch(
        body,
        INLINE_SHARD,
        'no shard is typed into the workflow',
    );
    const plan = job(workflow, PLAN_JOB);
    const command = `node ${MATRIX_TOOL} ${toolArgs.join(' ')} --github-output ${output}`;
    const step = `        id: ${output}\n        run: ${command}\n`;
    assert.ok(plan.includes(step), `the plan job's ${output} step runs ${command}`);
    const exported = `${output}: \${{ steps.${output}.outputs.${output} }}`;
    assert.ok(plan.includes(exported), `the plan job exports ${exported}`);
    const checksOutTool = new RegExp(`/${escapeRegExp(MATRIX_TOOL)}\\n`);
    assert.match(
        plan,
        checksOutTool,
        'the plan checks out the tool',
    );
    const printed = runMatrixTool(toolArgs);
    assert.deepEqual(
        printed,
        expected,
        `${MATRIX_TOOL} prints the registry's matrix`,
    );
}

// Throws unless the shards, plus any files run in their own jobs, run the corpus exactly once.
function assertShardsCover(
    shards,
    files,
    label,
    isolated = [],
    corpus = files,
)
{
    const assigned = shards.flatMap(shard =>
    {
        const options = parseRunNodeOptions([
            '--discovered-only',
            '--shard',
            shard,
        ]);
        const original = discoveryShardFiles(files, options.shard);
        const batches = discoveryExecutionBatches(original);
        const kept = batches.flat();
        assert.deepEqual(
            [...kept].sort(),
            [...original].sort(),
            `${label} ${shard} keeps its corpus`,
        );
        return kept;
    });
    assigned.push(...isolated);
    const expected = [...corpus].sort();
    assert.deepEqual(
        assigned.sort(),
        expected,
        `${label} runs every file exactly once`,
    );
}

function assertDevShardsCover(shards)
{
    const fast = discoverySpeedFiles(discoveredCorpus(), 'exclude');
    assertShardsCover(
        shards,
        fast,
        'Dev',
    );
}

// The ci.yml selftest matrix names the supported platforms, so a dropped one cannot stay green.
function selftestPlatforms()
{
    const workflow = readSourceTextSync(join(ROOT, '.github/workflows/ci.yml'));
    const osList = /^\s+os: \[([^\]]+)\]/m.exec(job(workflow, 'test-selftests'));
    assert.ok(osList, 'ci.yml test-selftests names its platforms');
    return osList[1].split(',').map(name => name.trim()).sort();
}

// Linux and macOS shard the whole corpus; Windows shards the fast files, each slow one alone.
function assertPlatformsCover(platforms, slowFiles)
{
    assert.ok(platforms.has(SLOW_PLATFORM), `runner.shards.${CI_SHARD_JOB} names ${SLOW_PLATFORM}`);
    assert.deepEqual(
        [...platforms.keys()].sort(),
        selftestPlatforms(),
        `runner.shards.${CI_SHARD_JOB} shards every platform the selftests run on`,
    );
    const eligible = discoveredCorpus();
    const fast = discoverySpeedFiles(eligible, 'exclude');
    for (const [platform, shards] of platforms)
    {
        if (platform === SLOW_PLATFORM)
        {
            assertShardsCover(
                shards,
                fast,
                platform,
                slowFiles,
                eligible,
            );
            continue;
        }
        assertShardsCover(
            shards,
            eligible,
            platform,
        );
    }
}

test('both workflow matrices execute all discovery shards and both selftest groups under unchanged bounds', () =>
{
    for (
        const [
            file,
            discovered,
            selftests,
            core,
        ] of [
            [
                'ci.yml',
                'test-discovered',
                'test-selftests',
                'test',
            ],
            [
                'tests.yml',
                'discovered',
                'selftests',
                'core',
            ],
        ]
    )
    {
        const workflow = readSourceTextSync(join(
            ROOT,
            '.github/workflows',
            file,
        ));
        const discovery = job(workflow, discovered);
        assert.match(discovery, /timeout-minutes: 20/);
        assert.match(discovery, /fail-fast: false/);
        // CI keeps the whole corpus: Windows runs slow files alone, Linux and macOS keep full shards.
        // Dev excludes slow files; its slow, selftest and parse-gate jobs live in ci.yml's test stage.
        if (file === 'ci.yml')
        {
            assert.match(discovery, /--discovered-only --shard \$\{\{ matrix\.shard \}\}/);
            assert.match(
                discovery,
                /if: runner\.os != 'Windows'\n        run: node tools\/verdict\.mjs -- node tests\/run-node\.mjs --discovered-only --shard/,
            );
            assert.match(
                discovery,
                /if: runner\.os == 'Windows'\n        run: node tools\/verdict\.mjs -- node tests\/run-node\.mjs --discovered-only --no-slow --shard \$\{\{ matrix\.shard \}\}/,
            );
            assert.doesNotMatch(discovery, /--slow-only/);
        }
        else
        {
            assert.match(
                discovery,
                /--discovered-only --no-slow --shard \$\{\{ matrix\.shard \}\}/,
            );
            for (
                const gone of [
                    'discovered-slow',
                    'selftests',
                    'parse-gate',
                ]
            )
            {
                assert.doesNotMatch(
                    workflow,
                    new RegExp(`^  ${gone}:\\r?$`, 'm'),
                    `${gone} is in ci.yml's test stage, not tests.yml`,
                );
            }
        }
        if (file === 'tests.yml')
        {
            const plan = SHARD_PLANS.get(DEV_SHARD_JOB);
            assert.ok(plan?.shards, `runner.shards.${DEV_SHARD_JOB} is one shard list`);
            assert.match(discovery, /runs-on: ubuntu-latest/);
            assertPlannedMatrix(
                workflow,
                discovery,
                'discovered',
                [DEV_SHARD_JOB],
                JobMatrix(plan),
            );
            assertDevShardsCover(plan.shards);
        }
        assert.match(discovery, /fetch-art/);
        assert.match(discovery, /Pillow==11\.1\.0/);
        if (file === 'ci.yml')
        {
            const corpus = job(workflow, selftests);
            assert.match(corpus, /timeout-minutes: 20/);
            assert.match(corpus, /fail-fast: false/);
            assert.match(corpus, /group: \['?link'?, '?other'?\]/);
            assert.match(corpus, /--selftests-only --selftest-group \$\{\{ matrix\.group \}\}/);
        }
        assert.match(job(workflow, core), /--no-selftests --no-discovered/);
        if (file === 'ci.yml')
        {
            assert.match(
                job(workflow, 'boundary'),
                /needs: \[[^\]]*test-discovered[^\]]*test-selftests/,
            );
        }
    }
});

// The census reads the registry lane the runner excludes, and pins that the runner reads it.
function discoveredCorpus()
{
    const { discovery } = RUNNER_SETTINGS;
    assert.match(RUNNER, /const NOT_SPAWNED = runnerSettings\.lanes\.elsewhere;/);
    assert.equal(
        ELSEWHERE.size,
        EXPECTED_ELSEWHERE_COUNT,
        'the census retains every runner exclusion',
    );
    for (const file of ELSEWHERE.keys())
    {
        assert.ok(IsTestFile(discovery, file), `${file} is a discoverable test file`);
    }
    const files = [];
    const walk = dir =>
    {
        for (const entry of readdirSync(dir, { withFileTypes: true }))
        {
            if (entry.isDirectory() && WalksDirectory(discovery, entry.name))
            {
                walk(join(dir, entry.name));
            }
            else if (entry.isFile() && IsTestFile(discovery, entry.name))
            {
                const file = relative(ROOT, join(dir, entry.name)).split(sep).join('/');
                if (!ELSEWHERE.has(file))
                {
                    files.push(file);
                }
            }
        }
    };
    walk(ROOT);
    files.sort();
    return files;
}

test('the configured discovery shards and isolated jobs cover the real corpus once per platform', () =>
{
    const workflow = readSourceTextSync(join(ROOT, '.github/workflows/ci.yml'));
    const discovery = job(workflow, 'test-discovered');
    const plan = SHARD_PLANS.get(CI_SHARD_JOB);
    assert.ok(plan?.platforms, `runner.shards.${CI_SHARD_JOB} maps each platform to its shards`);
    assert.match(discovery, /runs-on: \$\{\{ matrix\.os \}\}/);
    assertPlannedMatrix(
        workflow,
        discovery,
        'discovered',
        [CI_SHARD_JOB],
        JobMatrix(plan),
    );
    const isolated = job(workflow, 'test-discovered-slow-windows');
    assert.match(isolated, /runs-on: windows-latest/);
    assert.match(isolated, /timeout-minutes: 20/);
    assert.match(isolated, /fail-fast: false/);
    assert.match(isolated, /run: node --test --test-reporter=spec "\$\{\{ matrix\.file \}\}"/);
    assert.doesNotMatch(isolated, /run-node\.mjs|--test-(?:skip|name)-pattern|continue-on-error/);
    assert.match(isolated, /actions\/checkout@/);
    assert.match(isolated, /\.\/\.github\/actions\/setup-node/);
    // These headless simulations read only repository source/data and Markdown.
    assert.doesNotMatch(isolated, /fetch-art|Pillow/);
    assert.match(isolated, new RegExp(`runs-on: ${SLOW_PLATFORM}\\n`));
    const slowMatrix = LaneMatrix(SLOW_DISCOVERED);
    assertPlannedMatrix(
        workflow,
        isolated,
        'slow',
        ['--lane', SLOW_LANE],
        slowMatrix,
    );
    assert.doesNotMatch(
        isolated,
        INLINE_TEST_FILE,
        'no slow file is typed into the workflow',
    );
    const slow = slowMatrix.file;
    assert.equal(
        new Set(slow).size,
        slow.length,
        'the slow matrix has no duplicates',
    );
    assertPlatformsCover(plan.platforms, slow);
});

test('a registry shard list that drops a CI shard, or a slow file, fails the coverage check', () =>
{
    const { platforms } = SHARD_PLANS.get(CI_SHARD_JOB);
    const slow = [...SLOW_DISCOVERED.keys()];
    for (const [platform, shards] of platforms)
    {
        const missing = new Map(platforms);
        missing.set(platform, shards.slice(1));
        assert.throws(
            () => assertPlatformsCover(missing, slow),
            /exactly once/,
            platform,
        );
    }
    const withoutSlowPlatform = new Map(platforms);
    withoutSlowPlatform.delete(SLOW_PLATFORM);
    assert.throws(() => assertPlatformsCover(withoutSlowPlatform, slow), new RegExp(SLOW_PLATFORM));
    assert.throws(() => assertPlatformsCover(platforms, slow.slice(1)), /exactly once/);
});

test('a registry shard list that drops or repeats a Dev shard fails the coverage check', () =>
{
    const { shards } = SHARD_PLANS.get(DEV_SHARD_JOB);
    for (const dropped of shards)
    {
        const missing = shards.filter(shard => shard !== dropped);
        assert.throws(
            () => assertDevShardsCover(missing),
            /exactly once/,
            `without ${dropped}`,
        );
    }
    assert.throws(() => assertDevShardsCover([...shards, shards[0]]), /exactly once/);
});

test('the split Dev shard covers every index of its parent exactly once', () =>
{
    // All membership patterns repeat every 24 indices for any corpus size.
    const period = Array.from({ length: 24 }, (_, index) => index);
    const parent = discoveryShardFiles(period, { index: 4, count: 6 });
    const children = [
        ...discoveryShardFiles(period, { index: 4, count: 12 }),
        ...[10, 22].flatMap(index => discoveryShardFiles(period, { index, count: 24 })),
    ];
    assert.deepEqual(children.sort((a, b) => a - b), parent);
});

test('the split Windows shard covers every index of its parent exactly once', () =>
{
    // Both membership patterns repeat every 16 indices, regardless of the discovered corpus size.
    const period = Array.from({ length: 16 }, (_, index) => index);
    const parent = discoveryShardFiles(period, { index: 6, count: 8 });
    const children = [6, 14].flatMap(index => discoveryShardFiles(period, { index, count: 16 }));
    assert.deepEqual(children, parent);
});

test('browser layout and startup matrices retain every shard with an independent twenty-minute bound', () =>
{
    const workflow = readSourceTextSync(join(ROOT, '.github/workflows/ci.yml'));
    for (
        const [
            name,
            tool,
            count,
        ] of [
            [
                'browser-layout-plants',
                'screenreach',
                4,
            ],
            [
                'browser-startup-plants',
                'startup-gate',
                8,
            ],
        ]
    )
    {
        const body = job(workflow, name);
        assert.match(body, /timeout-minutes: 20/);
        assert.match(body, /fail-fast: false/);
        assert.match(
            body,
            new RegExp(`${tool}\\.mjs --selftest --shard \\$\\{\\{ matrix\\.shard \\}\\}`),
        );
        assert.deepEqual(
            [...body.matchAll(/['"](\d+\/\d+)['"]/g)].map(match => match[1]),
            Array.from({ length: count }, (_, i) => `${i}/${count}`),
        );
        assert.match(job(workflow, 'boundary'), new RegExp(`needs: \\[[^\\]]*${name}`));
    }
});

test('shard summary counts name a time stop, a missing count, or print the normal counts', () =>
{
    const normal = 'ℹ tests 812\nℹ suites 40\nℹ pass 811\nℹ fail 1\nℹ duration_ms 1200\n';
    assert.equal(
        shardSummaryCounts({
            out: normal,
            timedOut: false,
            limitMinutes: 15,
            files: 149,
        }),
        '149 files, 812 tests, 1 failed',
    );
    // A stopped shard prints no summary, so the counts are unknown even if partial output is present.
    assert.equal(
        shardSummaryCounts({
            out: '',
            timedOut: true,
            limitMinutes: 15,
            files: 149,
        }),
        '149 files, stopped after 15 minutes (timed out; no test summary)',
    );
    assert.equal(
        shardSummaryCounts({
            out: normal,
            timedOut: true,
            limitMinutes: 15,
            files: 149,
        }),
        '149 files, stopped after 15 minutes (timed out; no test summary)',
    );
    // Not timed out, but the summary is missing a count: never print NaN.
    assert.equal(
        shardSummaryCounts({
            out: 'ℹ tests 5\n',
            timedOut: false,
            limitMinutes: 15,
            files: 3,
        }),
        '3 files, counts unavailable',
    );
    assert.equal(
        shardSummaryCounts({
            out: '',
            timedOut: false,
            limitMinutes: 15,
            files: 3,
        }),
        '3 files, counts unavailable',
    );
    assert.doesNotMatch(
        shardSummaryCounts({
            out: '',
            timedOut: false,
            limitMinutes: 15,
            files: 3,
        }),
        /NaN/,
    );
});

const footer = (tests, failed = 0) =>
    `ℹ tests ${tests}\nℹ suites 0\nℹ pass ${tests - failed}\nℹ fail ${failed}\nℹ duration_ms 1\n`;
test('multiple reporter summaries aggregate every batch and incomplete summaries stay unknown', () =>
{
    const output = footer(3, 1) + footer(5) + footer(7, 2);
    assert.deepEqual(reporterSummaryCounts(output), {
        tests: 15,
        failed: 3,
        summaries: 3,
    });
    assert.equal(
        shardSummaryCounts({
            out: output,
            timedOut: false,
            files: 9,
            expectedSummaries: 3,
        }),
        '9 files, 15 tests, 3 failed',
    );
    assert.equal(
        shardSummaryCounts({
            out: output,
            timedOut: false,
            files: 9,
        }),
        '9 files, 15 tests, 3 failed',
    );
    for (
        const out of [
            footer(3) + 'ℹ tests 5\n',
            'ℹ tests 3\n' + footer(5),
            'ℹ tests invalid\n5\nℹ fail 0\n',
            footer(2, 3),
        ]
    )
    {
        assert.equal(reporterSummaryCounts(out), null);
    }
    assert.equal(
        shardSummaryCounts({
            out: footer(3),
            timedOut: false,
            files: 9,
            expectedSummaries: 3,
        }),
        '9 files, counts unavailable',
    );
});

test('batch failures and missing ordinary footers remain red without hiding the remaining corpus', () =>
{
    let elapsed = 0;
    const timeouts = [], visited = [];
    const results = [
        {
            status: 1,
            stdout: footer(2, 1),
        },
        {
            status: 0,
            stdout: 'ordinary child printed no footer',
        },
        {
            status: 0,
            stdout: footer(4),
        },
    ];
    const result = runDiscoveryBatches(
        [
            ['isolated-first'],
            ['ordinary-no-footer'],
            ['remaining'],
        ],
        {
            timeoutMs: 900000,
            now: () => elapsed,
            runBatch: (files, timeout) =>
            {
                visited.push(...files);
                timeouts.push(timeout);
                elapsed += 12;
                return results.shift();
            },
        },
    );
    assert.deepEqual(visited, [
        'isolated-first',
        'ordinary-no-footer',
        'remaining',
    ]);
    assert.deepEqual(timeouts, [
        900000,
        899988,
        899976,
    ]);
    assert.equal(result.ok, false);
    assert.equal(result.timedOut, false);
    assert.deepEqual(result.results.map(batch => batch.ok), [
        false,
        false,
        true,
    ]);
    assert.equal(
        shardSummaryCounts({
            out: result.out,
            files: 3,
            expectedSummaries: 3,
        }),
        '3 files, counts unavailable',
    );
    for (
        const child of [
            {
                status: 1,
                stdout: footer(1),
            },
            {
                status: 0,
                stdout: footer(1),
                error: {
                    code: 'EIO',
                },
            },
            {
                status: 0,
                stdout: footer(0),
            },
            {
                status: 0,
                stdout: footer(1) + footer(1),
            },
        ]
    )
    {
        assert.equal(
            runDiscoveryBatches([['file']], {
                timeoutMs: 1,
                now: () => 0,
                runBatch: () => child,
            })
                .ok,
            false,
        );
    }
});

test('one fifteen-minute deadline bounds all batches and timeout prevents further launches', () =>
{
    let elapsed = 0;
    const timeouts = [];
    const result = runDiscoveryBatches([
        ['first'],
        ['timeout'],
        ['must-not-run'],
    ], {
        timeoutMs: 900000,
        now: () => elapsed,
        runBatch: (files, timeout) =>
        {
            timeouts.push(timeout);
            if (files[0] === 'first')
            {
                elapsed += 35;
                return { status: 0, stdout: footer(1) };
            }
            elapsed += timeout;
            return {
                status: null,
                error: {
                    code: 'ETIMEDOUT',
                },
                stdout: 'partial',
            };
        },
    });
    assert.deepEqual(timeouts, [900000, 899965]);
    assert.equal(result.ok, false);
    assert.equal(result.timedOut, true);
    assert.equal(result.results.length, 2);
    assert.match(
        shardSummaryCounts({
            out: result.out,
            timedOut: true,
            limitMinutes: 15,
            files: 3,
        }),
        /stopped after 15 minutes/,
    );
    let launches = 0;
    elapsed = 0;
    const exhausted = runDiscoveryBatches([['first'], ['never']], {
        timeoutMs: 10,
        now: () => elapsed,
        runBatch: () =>
        {
            launches++;
            elapsed = 10;
            return { status: 0, stdout: footer(1) };
        },
    });
    assert.equal(launches, 1);
    assert.equal(exhausted.timedOut, true);
    assert.equal(exhausted.ok, false);
    assert.throws(() => runDiscoveryBatches([], { timeoutMs: 1 }), /nonempty/);
    assert.throws(() => runDiscoveryBatches([['one'], ['one']], { timeoutMs: 1 }), /unique/);
});

test('the discovered summary line uses the shard counts helper, so a time stop never prints NaN', () =>
{
    assert.match(RUNNER, /shardSummaryCounts\(\{\s*out,\s*timedOut: result\.timedOut,/);
    assert.match(RUNNER, /expectedSummaries: batches\.length/);
    assert.match(RUNNER, /timeout: remaining/);
    assert.match(RUNNER, /\$\{counts\}/);
    assert.doesNotMatch(RUNNER, /\$\{count\('tests'\)\} tests/);
});
