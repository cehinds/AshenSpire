// The Features panel's character suggestions come from the project's own player characters.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import fixture from './fixtures/score-studio-features-characters.json' with { type: 'json' };
import { MemoryStorage } from './helpers/studioStorage.mjs';

globalThis.localStorage ??= MemoryStorage();
globalThis.location ??= fixture.location;
const { state } = await import('../tools/score-studio/studio/studioState.js');
const { RegisterStudioRecordSources } = await import('../tools/score-studio/studio/studioRecordSources.js');
const { SourceOptions } = await import('../tools/score-studio/contentEditor/formKit/optionSource.js');

const section = JSON.parse(readFileSync(fixture.sectionFile, 'utf8'));
const source = section.fightSources[fixture.sourceKey];
const context = {
    store: { Root: () => fixture.classRows },
    sections: [],
    entryValue: null,
};

test(fixture.names.project, () =>
{
    RegisterStudioRecordSources();
    state.characterOverrides = fixture.records;
    assert.deepEqual(SourceOptions(source, context), fixture.expected.project);
});

test(fixture.names.fallback, () =>
{
    RegisterStudioRecordSources();
    state.characterOverrides = [];
    assert.deepEqual(SourceOptions(source, context), fixture.expected.fallback);
});
