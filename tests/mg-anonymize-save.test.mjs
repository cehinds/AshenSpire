// tests/mg-anonymize-save.test.mjs - the anonymizer strips personal text; saves still load.
// Every value is data in tools/mg/anonymizeConfig.json and tests/fixtures/saves/anonymize/.

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../tools/mg/anonymizeConfig.json' with { type: 'json' };
import plantedSource from './fixtures/saves/anonymize/planted.json' with { type: 'json' };
import runBase from './fixtures/saves/v28.json' with { type: 'json' };
import expectations from './fixtures/saves/anonymize/expectations.json' with { type: 'json' };
import { FillMessage } from '../tools/mg/mgQueue.js';
import { AnonymizeEnvelope, FindPersonalText } from '../tools/mg/anonymize.js';
import { CreateSaveTransfer } from '../src/engine/saveTransfer.js';
import { createMemoryStorage } from '../src/engine/save.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    ...config.repoRootFromTests,
);
const CORPUS_DIR = join(ROOT, ...config.outputDir);
const registries = createRegistries(contentBundle);

function plantedEnvelope()
{
    const {
        runPlants,
        ...envelope
    } = plantedSource;
    const run = JSON.stringify({ ...runBase, ...runPlants });
    return {
        ...envelope,
        entries: {
            ...envelope.entries,
            [expectations.gameplayEntryKey]: run,
        },
    };
}

const planted = plantedEnvelope();

function inspectEnvelope(envelope)
{
    const transfer = CreateSaveTransfer(createMemoryStorage(), registries);
    return transfer.Inspect(JSON.stringify(envelope));
}

function pathsOf(findings)
{
    return findings.map((finding) =>
    {
        return `${finding.entryKey}${config.pathSeparator}${finding.path}`;
    }).sort();
}

function expectedPaths()
{
    return expectations.plantedPaths.map((planting) =>
    {
        return `${planting.entryKey}${config.pathSeparator}${planting.path}`;
    }).sort();
}

function corpusFiles()
{
    if (!existsSync(CORPUS_DIR))
    {
        return [];
    }
    return readdirSync(CORPUS_DIR).filter((fileName) =>
    {
        return fileName.endsWith(config.fileSuffix);
    });
}

test(config.testName.plantedFound, () =>
{
    assert.deepEqual(pathsOf(FindPersonalText(planted)), expectedPaths());
});

test(config.testName.noPersonalText, () =>
{
    const anonymized = AnonymizeEnvelope(planted);
    assert.deepEqual(FindPersonalText(anonymized), []);
    assert.ok(JSON.stringify(anonymized).includes(config.textPlaceholder));
});

test(config.testName.inputUntouched, () =>
{
    const before = JSON.stringify(planted);
    const anonymized = AnonymizeEnvelope(planted);
    assert.equal(JSON.stringify(planted), before);
    assert.notEqual(anonymized, planted);
    assert.notEqual(anonymized.entries, planted.entries);
});

test(config.testName.gameplayIdentical, () =>
{
    const anonymized = AnonymizeEnvelope(planted);
    const key = expectations.gameplayEntryKey;
    const before = JSON.parse(planted.entries[key]);
    const after = JSON.parse(anonymized.entries[key]);
    expectations.gameplayFields.forEach((field) =>
    {
        assert.ok(Object.hasOwn(before, field), field);
        assert.equal(
            JSON.stringify(after[field]),
            JSON.stringify(before[field]),
            field,
        );
    });
});

test(config.testName.keepsNullAndText, () =>
{
    const envelope = {
        ...planted,
        entries: {
            ...planted.entries,
            [expectations.plainTextEntryKey]: expectations.plainText,
        },
    };
    const anonymized = AnonymizeEnvelope(envelope);
    assert.equal(anonymized.entries[expectations.nullEntryKey], null);
    assert.equal(
        anonymized.entries[expectations.plainTextEntryKey],
        expectations.plainText,
    );
});

test(config.testName.stillImports, () =>
{
    const anonymized = AnonymizeEnvelope(planted);
    const before = inspectEnvelope(planted);
    const after = inspectEnvelope(anonymized);
    assert.equal(after.hasProfile, before.hasProfile);
    assert.equal(after.slots.length, before.slots.length);
});

corpusFiles().forEach((fileName) =>
{
    const testName = FillMessage(config.testName.corpusClean, {
        [config.token.name]: fileName,
    });
    test(testName, () =>
    {
        const text = readFileSync(join(CORPUS_DIR, fileName), config.fileEncoding);
        const envelope = JSON.parse(text);
        assert.deepEqual(FindPersonalText(envelope), []);
        inspectEnvelope(envelope);
    });
});
