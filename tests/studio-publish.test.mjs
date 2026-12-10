// Unit tests for tools/studio-publish.mjs: path filter, refusal on unrelated dirty files,
// spawn-arg command builder (no shell), branch naming, and end-to-end mock publish.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    BuildPublishCommands,
    ClassifyPublishFiles,
    GetPublishPreview,
    ParsePorcelain,
    PublishBranchName,
    RunStudioPublish,
} from '../tools/studio-publish.mjs';

test('ParsePorcelain handles modified, untracked, renamed, and quoted paths', () =>
{
    const raw = [
        ' M games/ashenspire/content/scoring.json',
        '?? games/ashenspire/packs/core/cards.json',
        'R  games/ashenspire/content/old.json -> games/ashenspire/content/new.json',
        ' M "src/content/generated/scoring.js"',
    ].join('\n');
    const parsed = ParsePorcelain(raw);
    assert.deepEqual(parsed.map(entry => entry.path), [
        'games/ashenspire/content/scoring.json',
        'games/ashenspire/packs/core/cards.json',
        'games/ashenspire/content/new.json',
        'src/content/generated/scoring.js',
    ]);
});

test('ClassifyPublishFiles allows only Studio save prefixes and rejects traversal or unrelated paths', () =>
{
    const sample = [
        'games/ashenspire/content/scoring.json',
        'games/ashenspire/packs/core/cards.json',
        'games/ashenspire/bundles/core/bundle.json',
        'games/ashenspire/modules/stances/defaults.json',
        'src/content/generated/scoring.js',
        'src/engine/combat.js',
        'games/ashenspire/content/../../secrets.txt',
        'README.md',
    ];
    const result = ClassifyPublishFiles(sample);
    assert.deepEqual(result.allowed, [
        'games/ashenspire/content/scoring.json',
        'games/ashenspire/packs/core/cards.json',
        'games/ashenspire/bundles/core/bundle.json',
        'games/ashenspire/modules/stances/defaults.json',
        'src/content/generated/scoring.js',
    ]);
    assert.deepEqual(result.unrelated, [
        'src/engine/combat.js',
        'games/ashenspire/content/../../secrets.txt',
        'README.md',
    ]);
    assert.deepEqual(Object.keys(result.grouped).sort(), [
        'bundles',
        'contentSource',
        'engineModules',
        'generated',
        'packs',
    ]);
});

test('BuildPublishCommands uses spawn argument arrays with no shell and targets dev via chore branch', () =>
{
    const branch = PublishBranchName(new Date('2026-12-01T14:05:00Z'));
    assert.equal(branch, 'chore/StudioPublish-20261201-1405');
    const commands = BuildPublishCommands({
        branch,
        files: [
            'games/ashenspire/content/scoring.json',
            'src/content/generated/scoring.js',
        ],
        title: 'Tune damage weight',
        body: 'Published from Score Studio.',
        baseBranch: 'dev',
    });
    assert.equal(commands.length, 5);
    assert.deepEqual(commands[0], {
        command: 'git',
        args: ['switch', '-c', branch],
    });
    assert.deepEqual(commands[1], {
        command: 'git',
        args: ['add', '--', 'games/ashenspire/content/scoring.json', 'src/content/generated/scoring.js'],
    });
    assert.deepEqual(commands[2], {
        command: 'git',
        args: ['commit', '-m', 'Tune damage weight'],
    });
    assert.deepEqual(commands[3], {
        command: 'git',
        args: ['push', '-u', 'origin', branch],
    });
    assert.equal(commands[4].command, 'gh');
    assert.ok(commands[4].args.includes('--base'));
    assert.equal(commands[4].args[commands[4].args.indexOf('--base') + 1], 'dev');
    assert.ok(!commands[3].args.includes('dev'), 'never pushes directly to dev');
});

test('RunStudioPublish refuses unrelated dirty files without running any write commands', () =>
{
    const calls = [];
    const mockRun = (_cwd, cmd, args) =>
    {
        calls.push([cmd, ...args]);
        return ' M games/ashenspire/content/scoring.json\n M src/engine/combat.js\n';
    };
    assert.throws(
        () => RunStudioPublish('/repo', { target: 'dev', title: 'Test publish' }, { run: mockRun }),
        err => err.statusCode === 409 && err.message.includes('src/engine/combat.js'),
    );
    assert.equal(calls.length, 1, 'only git status ran before refusing');
});

test('RunStudioPublish refuses invalid target, empty title, or empty Studio diff', () =>
{
    const cleanRun = () => '';
    assert.throws(
        () => RunStudioPublish('/repo', { target: 'main', title: 'Bad target' }, { run: cleanRun }),
        err => err.statusCode === 400,
    );
    assert.throws(
        () => RunStudioPublish('/repo', { target: 'dev', title: '   ' }, { run: cleanRun }),
        err => err.statusCode === 400,
    );
    assert.throws(
        () => RunStudioPublish('/repo', { target: 'dev', title: 'Nothing changed' }, { run: cleanRun }),
        err => err.statusCode === 400 && /No saved/.test(err.message),
    );
});

test('RunStudioPublish executes branch, add, commit, push, and gh pr create for allowed files', () =>
{
    const calls = [];
    const mockRun = (_cwd, cmd, args) =>
    {
        calls.push([cmd, ...args]);
        if (cmd === 'git' && args[0] === 'status')
        {
            return ' M games/ashenspire/content/scoring.json\n M src/content/generated/scoring.js\n';
        }
        if (cmd === 'gh' && args[0] === 'pr')
        {
            return 'https://github.com/cehinds/AshenSpire/pull/9999\n';
        }
        return '';
    };
    const preview = GetPublishPreview('/repo', { run: mockRun });
    assert.equal(preview.files.length, 2);
    assert.equal(preview.unrelated.length, 0);

    calls.length = 0;
    const outcome = RunStudioPublish(
        '/repo',
        { target: 'dev', title: 'Balance update', studioVersion: '0.7.5.424' },
        { run: mockRun, now: new Date('2026-12-01T15:20:00Z') },
    );
    assert.equal(outcome.pr, 'https://github.com/cehinds/AshenSpire/pull/9999');
    assert.equal(outcome.branch, 'chore/StudioPublish-20261201-1520');
    assert.equal(outcome.files.length, 2);
    assert.equal(calls.length, 6);
    assert.equal(calls[5][0], 'gh');
});
