// The rule vocabulary loader and its checks, on fixture vocabularies (no shipped content).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
import { ReadVocabularies, VocabularyModuleText } from '../tools/rule-vocab.mjs';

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
