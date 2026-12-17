// The rule vocabulary loader and its checks, on fixture vocabularies (no shipped content).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { ValidateVocabulary } from '../src/model/ruleVocabCheck.js';
import {
    AssertVocabHandlers,
    AssertVocabulary,
    VocabEntry,
    VocabIds,
    VocabIdsWhere,
    VocabWords,
} from '../src/model/ruleVocab.js';
import { CompileRuleVocab, ReadVocabularies, VocabularyModuleText } from '../tools/rule-vocab.mjs';

const FIXTURE = {
    conditions: [
        { id: 'fixtureHas', words: 'it has a thing', handler: 'hasThing' },
        { id: 'fixtureAll', words: 'all of these', handler: 'allOf', flags: { combinator: true } },
    ],
    events: [
        { id: 'fixtureStart', words: 'the fixture starts' },
        { id: 'fixtureHidden', words: 'the fixture hides', flags: { cardTrigger: false } },
    ],
};

test('ids, words, flags and entries read from the registry they are given', () =>
{
    assert.deepEqual(VocabIds('conditions', FIXTURE), ['fixtureHas', 'fixtureAll']);
    assert.deepEqual(VocabIds('conditions', FIXTURE, 'combinator'), ['fixtureAll']);
    assert.deepEqual(VocabIdsWhere('events', 'flags.cardTrigger', false, FIXTURE), ['fixtureHidden']);
    assert.equal(VocabWords('events', 'fixtureStart', FIXTURE), 'the fixture starts');
    assert.equal(VocabEntry('conditions', 'missing', FIXTURE), undefined);
});

test('an unknown handler id is a load error that names it', () =>
{
    const table = { hasThing: () => true };
    assert.throws(
        () => AssertVocabHandlers('conditions', table, FIXTURE),
        /fixtureAll -> allOf/,
    );
    assert.doesNotThrow(() => AssertVocabHandlers('conditions', { ...table, allOf: () => true }, FIXTURE));
});

test('structural problems are named: no id, no words, no handler, repeated id', () =>
{
    const problems = ValidateVocabulary('conditions', [
        { words: 'no id', handler: 'a' },
        { id: 'noWords', handler: 'a' },
        { id: 'noHandler', words: 'x' },
        { id: 'noHandler', words: 'x', handler: 'a' },
    ]);
    assert.equal(problems.length, 4);
    assert.match(problems.join('|'), /no id/);
    assert.match(problems.join('|'), /no words/);
    assert.match(problems.join('|'), /no handler id/);
    assert.match(problems.join('|'), /appears twice/);
    assert.throws(() => AssertVocabulary('conditions', { conditions: [{ id: 'x' }] }), /no words/);
});

test('the generator reads the config path and emits one module', () =>
{
    const root = mkdtempSync(join(tmpdir(), 'rule-vocab-'));
    mkdirSync(join(root, 'game'), { recursive: true });
    writeFileSync(join(root, 'game', 'events.json'), JSON.stringify({ entries: FIXTURE.events }));
    const config = {
        gameDirectory: 'game',
        vocabularies: { events: 'events.json' },
        export: 'fixtureVocab',
        header: '// header\n',
    };
    const vocabularies = ReadVocabularies(config, root);
    assert.deepEqual(vocabularies.events, FIXTURE.events);
    assert.match(VocabularyModuleText(vocabularies, config), /^\/\/ header\nexport const fixtureVocab = /);
    writeFileSync(join(root, 'game', 'events.json'), JSON.stringify({ entries: [{ id: 'bad' }] }));
    assert.throws(() => ReadVocabularies(config, root), /no words/);
});

test('the generated module is current with the game package vocabularies', () =>
{
    const result = spawnSync(process.execPath, ['tools/rule-vocab.mjs', '--check'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
});

const REAL_ROOT = fileURLToPath(new URL('..', import.meta.url));
const VOCAB_CONFIG_RELATIVE = 'tools/rule-vocab.config.json';
const VOCAB_ROOT_ENV = 'ASHEN_RULE_VOCAB_ROOT';
const TEMP_WORD = 'a word the temp copy changed';

function copyVocabTree()
{
    const root = mkdtempSync(join(tmpdir(), 'rule-vocab-build-'));
    const config = JSON.parse(readFileSync(join(REAL_ROOT, VOCAB_CONFIG_RELATIVE), 'utf8'));
    mkdirSync(join(root, 'tools'), { recursive: true });
    cpSync(join(REAL_ROOT, VOCAB_CONFIG_RELATIVE), join(root, VOCAB_CONFIG_RELATIVE));
    cpSync(join(REAL_ROOT, config.gameDirectory), join(root, config.gameDirectory), { recursive: true });
    mkdirSync(dirname(join(root, config.generatedModule)), { recursive: true });
    cpSync(join(REAL_ROOT, config.generatedModule), join(root, config.generatedModule));
    return { root, config };
}

function editFirstWord(root, config)
{
    const eventsPath = join(root, config.gameDirectory, config.vocabularies.events);
    const events = JSON.parse(readFileSync(eventsPath, 'utf8'));
    events.entries[0].words = TEMP_WORD;
    writeFileSync(eventsPath, JSON.stringify(events));
}

test('a vocabulary edit regenerates the module through the build step, and --check goes stale', () =>
{
    const { root, config } = copyVocabTree();
    const generated = join(root, config.generatedModule);
    const before = readFileSync(generated, 'utf8');
    editFirstWord(root, config);
    assert.throws(() => CompileRuleVocab({ check: true, root }), /Stale/);
    CompileRuleVocab({ root });
    const after = readFileSync(generated, 'utf8');
    assert.notEqual(after, before);
    assert.ok(after.includes(TEMP_WORD));
    assert.doesNotThrow(() => CompileRuleVocab({ check: true, root }));
});

test('content-build --check fails on a stale vocabulary module', () =>
{
    const { root, config } = copyVocabTree();
    editFirstWord(root, config);
    const result = spawnSync(
        process.execPath,
        ['tools/content-build.mjs', '--check'],
        { cwd: REAL_ROOT, encoding: 'utf8', env: { ...process.env, [VOCAB_ROOT_ENV]: root } },
    );
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}${result.stderr}`, /Stale src\/content\/generated\/ruleVocab\.js/);
});

test('the runtime compatibility hash covers the handler modules and the vocabulary data', async () =>
{
    const { collectMechanicsRuntimeArtifacts } = await import('../tools/game-config.mjs');
    const config = JSON.parse(readFileSync(join(REAL_ROOT, VOCAB_CONFIG_RELATIVE), 'utf8'));
    const hashed = collectMechanicsRuntimeArtifacts().map((entry) => entry.path);
    const expected = [
        'src/model/formulaHandlers.js',
        'src/engine/conditionHandlers.js',
        config.generatedModule,
        ...Object.values(config.vocabularies).map((name) => `${config.gameDirectory}/${name}`),
    ];
    for (const path of expected)
    {
        assert.ok(hashed.includes(path), `${path} is part of the runtime pin`);
    }
});
