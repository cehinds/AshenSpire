import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
    LoadScenarios,
    SaveScenario,
    ScenarioProblem,
    ScenarioFile,
    ParseScenarioFile,
    UpsertScenario,
} from '../tools/score-studio/studio/playScenarioModel.js';

const fixture = JSON.parse(readFileSync(
    new URL('./fixtures/score-studio-play-scenarios.json', import.meta.url), 'utf8',
));

test('scenarios persist and replace independently without changing input', () =>
{
    let text = null;
    const storage = {
        getItem: () => text,
        setItem: (key, value) => { text = value; },
    };
    const unrelated = { ...fixture.scenario, id: 'another' };
    const original = structuredClone(unrelated);
    let rows = SaveScenario(storage, [unrelated], fixture.scenario);
    rows = SaveScenario(storage, rows, { ...fixture.scenario, seed: 1 });
    assert.equal(rows.length, 2);
    assert.deepEqual(LoadScenarios(storage), rows);
    assert.deepEqual(unrelated, original);
    assert.equal(rows.find(row => row.id === fixture.scenario.id).seed, 1);
});

test('scenarios refuse invalid seeds and unavailable references', () =>
{
    assert.equal(ScenarioProblem(fixture.scenario, fixture.available), null);
    for (const seed of fixture.invalidSeeds)
    {
        assert.equal(ScenarioProblem({ ...fixture.scenario, seed }, fixture.available), 'badSeed');
    }
    for (const key of fixture.unavailableFields)
    {
        const row = { ...fixture.scenario, [key]: 'missing' };
        assert.equal(ScenarioProblem(row, fixture.available), 'unavailable');
    }
});

test('corrupt or blocked storage leaves scenarios empty and reports write failures', () =>
{
    assert.deepEqual(LoadScenarios({ getItem: () => '{' }), []);
    const blocked = {
        getItem: () => { throw new Error('blocked'); },
        setItem: () => { throw new Error('blocked'); },
    };
    assert.deepEqual(LoadScenarios(blocked), []);
    assert.throws(() => SaveScenario(blocked, [], fixture.scenario), /blocked/);
});


test('portable scenarios round trip and merge without replacing another project entry', () =>
{
    const row = structuredClone(fixture.scenario);
    const exported = JSON.stringify(ScenarioFile([row]));
    const imported = ParseScenarioFile(exported);
    const otherProject = { ...row, id: 'other-project-scenario' };
    const merged = UpsertScenario([otherProject], imported[0]);
    assert.equal(merged.length, 2);
    assert.deepEqual(imported, [row]);
    imported[0].name = 'Edited after import';
    assert.equal(row.name, fixture.scenario.name);
    assert.throws(() => ParseScenarioFile('{}'));
    assert.throws(() => ParseScenarioFile(JSON.stringify(ScenarioFile([
        { ...row, seed: -1 },
    ]))));
});
