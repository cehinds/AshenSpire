// tests/tools-readme.test.mjs — tools/README.md names every tracked tool, and only tracked ones.
//
// The index is written by hand (no generator), so it rotted: the 2026-11-06 code review
// found 16 .mjs and 21 of 25 .py tools missing. This gate reads `git ls-files` and checks
// both directions:
//   - every tracked top-level tools/<name>.{mjs,cjs,py,sh,ps1,bat} is a backticked name in
//     the first column of a table row of the main section;
//   - every tracked tools/attic/<name> tool is named in a row of the Attic section;
//   - every tracked top-level tools/<dir>/ has a `<dir>/` row (tools/attic/ has its section);
//   - every backticked name in a first column exists, tracked, where its section says.
// A row may name several tools: "| `a.mjs`, `b.mjs` | ... |".
// The logic lives in tests/checkers/toolsIndexed.mjs; suite toolsIndexed replaces these tests.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    CheckReadme as checkReadme,
    ParseReadme as parseReadme,
} from './checkers/toolsIndexed.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

function trackedFiles()
{
    try
    {
        return execFileSync(
            'git',
            [
                'ls-files',
                '-z',
                '--',
                'tools',
            ],
            {
                cwd: root,
                encoding: 'utf8',
                maxBuffer: 64 * 1024 * 1024,
            },
        )
            .split('\0').filter(Boolean);
    }
    catch
    {
        return null;
    }
}

test('parseReadme: multi-name rows, attic section, first column only', () =>
{
    const md = [
        '# tools/',
        '## Tools',
        '| Tool | What |',
        '| --- | --- |',
        '| `a.mjs`, `b.mjs` | (no header) mentions `c.mjs` |',
        '| `lib/` (7 files) | x |',
        '## Attic (1 file)',
        '| Tool | First |',
        '| `old.mjs` | y |',
    ].join('\n');
    const { main, attic } = parseReadme(md);
    assert.deepEqual([...main].sort(), [
        'a.mjs',
        'b.mjs',
        'lib/',
    ]);
    assert.deepEqual([...attic], ['old.mjs']);
});

test('checkReadme: reports missing, stale and attic entries', () =>
{
    const md =
        '## Tools\n| `a.mjs` | x |\n| `gone.py` | x |\n| `d/` | x |\n## Attic\n| `o.mjs` | x |\n';
    const files = [
        'tools/a.mjs',
        'tools/b.py',
        'tools/README.md',
        'tools/d/x.txt',
        'tools/e/y.txt',
        'tools/attic/o.mjs',
        'tools/attic/p.mjs',
    ];
    assert.deepEqual(checkReadme(md, files), [
        'tools/b.py is tracked but has no row in tools/README.md',
        'tools/e/ is a tracked folder but has no row in tools/README.md',
        'tools/attic/p.mjs is tracked but not in the README Attic section',
        'README row names `gone.py`, which is not tracked under tools/',
    ]);
    const ok = '## T\n| `a.mjs` | x |\n| `d/` | x |\n## Attic\n| `o.mjs` | x |';
    assert.deepEqual(
        checkReadme(ok, [
            'tools/a.mjs',
            'tools/d/q',
            'tools/attic/o.mjs',
        ]),
        [],
    );
});

test('tools/README.md lists every tracked tool and no stale name', (t) =>
{
    const files = trackedFiles();
    if (!files || !files.length)
    {
        return t.skip('git or tracked tools/ not available');
    }
    const problems = checkReadme(
        readFileSync(new URL('../tools/README.md', import.meta.url), 'utf8'),
        files,
    );
    assert.deepEqual(
        problems,
        [],
        `tools/README.md is out of date:\n${problems.join('\n')}`,
    );
});
