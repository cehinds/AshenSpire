// Fight setups in Studio: what Play sends the game, importing a file, New as a copy and the wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FightSetupParamName, MergeSetups, SetupsInFile } from '../src/dev/fightSetup.js';
import { EntryTemplates } from '../tools/score-studio/contentEditor/entryTemplates.js';
import { SourceOptions } from '../tools/score-studio/contentEditor/formKit/optionSource.js';
import { RegisterRecordSource } from '../tools/score-studio/contentEditor/formKit/recordSources.js';
import { installDom, rewardDom } from './helpers/dom.mjs';
import {
    RegisterSectionAction,
    SectionActionButtons,
} from '../tools/score-studio/contentEditor/sectionActions.js';
import section from '../tools/score-studio/contentEditor/sections/fightSetups.json' with {
    type: 'json',
};
import studioConfig from '../tools/score-studio/studio/fightSetupStudio.json' with { type: 'json' };
import setupConfig from '../tools/score-studio/studio/playSetup.json' with { type: 'json' };
import words from '../tools/score-studio/studioText/fightSetups.json' with { type: 'json' };

// Studio's environment module reads the page address when it loads.
globalThis.location = { hostname: 'localhost' };
globalThis.localStorage = {
    getItem: () => null,
    setItem: () =>
    {},
};
const { SetupAddress, SetupForGame } = await import(
    '../tools/score-studio/studio/playSetup.js'
);

const fixture = JSON.parse(
    readFileSync(new URL('./fixtures/fight-setup-studio.json', import.meta.url), 'utf8'),
);

function addressSetup(address)
{
    const query = address.slice(address.indexOf('?') + 1);
    return JSON.parse(new URLSearchParams(query).get(FightSetupParamName()));
}

test('Play deals the cards of the chosen Studio deck and drops the save-only parts', () =>
{
    const game = SetupForGame(fixture.setup, fixture.decks);
    assert.deepEqual(game.player.deck, [
        { card: 'cardOne', count: 1 },
        { card: 'cardTwo', count: 1 },
    ]);
    assert.equal(game.player.deckId, undefined);
    assert.equal(game.encounter, undefined);
    assert.equal(fixture.setup.player.deckId, 'deck_a', 'the saved setup is not changed');
});

test('deck lines written in the setup win over the Studio deck', () =>
{
    const game = SetupForGame(fixture.ownDeckSetup, fixture.decks);
    assert.deepEqual(game.player.deck, [{ card: 'cardThree', count: 3 }]);
});

test('the address keeps the page and carries the setup as JSON', () =>
{
    const address = SetupAddress(fixture.baseUrl, fixture.setup, fixture.decks);
    assert.ok(address.startsWith('index.html?'));
    assert.ok(!address.includes('studioReload'));
    assert.deepEqual(addressSetup(address), SetupForGame(fixture.setup, fixture.decks));
});

test('an import adds new setups, replaces ones with the same id and skips broken ones', () =>
{
    const existing = structuredClone(fixture.existing);
    const result = MergeSetups(existing, fixture.incoming);
    assert.equal(result.added, 1);
    assert.equal(result.replaced, 1);
    assert.equal(result.problems.length, 1);
    assert.ok(result.problems[0].startsWith('broken'));
    assert.deepEqual(existing.map((setup) => setup.id), ['keep', 'swap', 'fresh']);
    assert.equal(existing[1].name, 'New');
});

test('a file may hold a document, a list or one setup', () =>
{
    const list = [fixture.setup];
    assert.deepEqual(
        SetupsInFile({ [setupConfig.setupsPath]: list }, setupConfig.setupsPath),
        list,
    );
    assert.deepEqual(SetupsInFile(list, setupConfig.setupsPath), list);
    assert.deepEqual(SetupsInFile(fixture.setup, setupConfig.setupsPath), [fixture.setup]);
    assert.equal(SetupsInFile({ nothing: 1 }, setupConfig.setupsPath), null);
});

test('New starts a copyOnCreate kind as a full copy, and other kinds as an extends', () =>
{
    const copying = new EntryTemplates(fixture.templateKind, {}, '.*');
    assert.deepEqual(copying.NewEntry('made', 'base'), {
        id: 'made',
        name: 'N',
        enemies: [{ enemy: 'e' }],
    });
    const { copyOnCreate: unusedFlag, ...plainKind } = fixture.templateKind;
    const plain = new EntryTemplates(plainKind, {}, '.*');
    assert.deepEqual(plain.NewEntry('made', 'base'), { id: 'made', extends: 'base' });
});

test('a records source lists what the host registered, and none before', () =>
{
    const source = { records: 'fightSetupsTestDecks' };
    assert.deepEqual(SourceOptions(source, { sections: [] }), []);
    RegisterRecordSource('fightSetupsTestDecks', () => fixture.records);
    assert.deepEqual(SourceOptions(source, { sections: [] }), ['deck_a', 'deck_b']);
});

test('a section action button runs the handler the host registered', () =>
{
    const restore = installDom(rewardDom());
    const calls = [];
    RegisterSectionAction('testHandler', (context) => calls.push(context));
    const [button] = SectionActionButtons(
        [{ handler: 'testHandler', label: 'Go', title: 'Run it' }],
        'cls',
        { entry: 'e' },
    );
    assert.equal(button.textContent, 'Go');
    button.dispatchEvent({ type: 'click' });
    restore();
    assert.deepEqual(calls, [{ entry: 'e' }]);
});

test('every action the section lists has a handler name and a studioText word', () =>
{
    const handlerNames = new Set(Object.values(studioConfig.handlers));
    assert.ok(section.actions.length > 0);
    for (const action of section.actions)
    {
        assert.ok(handlerNames.has(action.handler), action.handler);
    }
    for (const key of Object.values(studioConfig.words))
    {
        const value = key.split('.').reduce((node, part) => node?.[part], words);
        assert.equal(typeof value, 'string', key);
    }
});

test('the section reads and writes the saved setups file under the same path', () =>
{
    assert.equal(section.file, setupConfig.setupsFile);
    assert.equal(section.entries[0].each, setupConfig.setupsPath);
    assert.equal(section.keyField, setupConfig.idField);
    const paths = section.fields.map((field) => field.path);
    assert.equal(new Set(paths).size, paths.length, 'no field is listed twice');
    assert.ok(paths.includes('enemies'));
    assert.ok(paths.includes('seed.mode'));
});
