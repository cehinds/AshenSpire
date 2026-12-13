import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/score-studio-workshop.json' with { type: 'json' };
import catalog from '../tools/score-studio/workshop/catalog.json' with { type: 'json' };
import config from '../tools/score-studio/workshop/workshop.json' with { type: 'json' };
import {
    Compile,
    LoadPackages,
    OpenSource,
    ProjectKey,
    ReadGame,
    SaveGame,
    SavedGames,
} from '../tools/score-studio/workshop/projects.js';

const { titles } = fixture;
const sourceUrl = new URL(fixture.hostPath, import.meta.url);
const mixed = catalog.templates.find(template => template.id === fixture.template);
const workshop = await LoadPackages();
const nativeHost = await LoadPackages(true);
const restricted = { message: config.words.restricted };
const stale = { message: config.words.stale };
const ids = entries => entries.map(entry => entry.module.manifest.id);

function storage()
{
    const files = new Map();
    return {
        get length()
        {
            return files.size;
        },
        key: index => [...files.keys()][index] ?? null,
        getItem: key => files.get(key) ?? null,
        setItem: (key, text) => files.set(key, text),
    };
}

function create(host, template)
{
    return host.registry.create(
        template.id,
        template.name,
        template.modules,
    );
}

test(titles.catalog, async () =>
{
    for (const host of [workshop, nativeHost])
    {
        const selected = catalog.packages.filter(entry => Boolean(entry.native) === host.native);
        const expected = new Map();
        const styles = [];
        for (const entry of selected)
        {
            const source = await import(new URL(entry.source, sourceUrl).href);
            for (const provider of source.packages)
            {
                expected.set(provider.manifest.id, entry.group);
                assert.equal(host.packages.get(provider.manifest.id), provider);
            }
            if (entry.style)
            {
                styles.push(new URL(entry.style, sourceUrl).href);
            }
        }
        assert.ok(expected.size);
        assert.deepEqual(host.groups, expected);
        assert.deepEqual(host.catalog.map(manifest => manifest.id), [...expected.keys()]);
        assert.deepEqual(host.styles.map(style => style.href), styles);
    }
});

test(titles.templates, () =>
{
    for (const template of catalog.templates)
    {
        const project = create(workshop, template);
        const compiled = Compile(workshop, project);
        const active = new Set();
        for (const { module, settings } of compiled.entries)
        {
            const { manifest } = module;
            assert.ok(manifest.requires.every(link => active.has(link.id)));
            active.add(manifest.id);
            assert.equal(compiled.modules.get(manifest.id), settings);
        }
        assert.ok(template.modules.every(id => active.has(id)));
        assert.equal(Boolean(compiled.scenes.length), Boolean(template.modules.length));
        assert.deepEqual(ReadGame(workshop, JSON.stringify(project)), project);
    }
    const current = Compile(workshop, create(workshop, mixed));
    assert.ok(current.modules.has(fixture.grid));
    assert.ok(current.modules.has(fixture.activity));
    assert.deepEqual(ids(current.scenes), [fixture.garden, fixture.story]);
});

test(titles.native, () =>
{
    const own = create(nativeHost, catalog.native);
    const other = create(workshop, mixed);
    const compiled = Compile(nativeHost, own);
    assert.deepEqual(ids(compiled.entries), catalog.native.modules);
    assert.deepEqual(compiled.scenes, []);
    assert.deepEqual(ReadGame(nativeHost, JSON.stringify(own)), own);
    assert.throws(() => Compile(workshop, own), restricted);
    assert.throws(() => Compile(nativeHost, other), restricted);
    assert.throws(() => Compile(workshop, { ...other, id: own.id }), restricted);
    assert.throws(() => Compile(nativeHost, { ...own, id: other.id }), restricted);
    assert.throws(() => ReadGame(workshop, JSON.stringify(own)));
    assert.throws(() => ReadGame(nativeHost, JSON.stringify(other)));
});

test(titles.portable, async () =>
{
    const original = create(workshop, mixed);
    const game = workshop.registry.toggle(
        original,
        fixture.diagonals,
        true,
    );
    game.modules.find(row => row.id === fixture.garden).settings.title = fixture.customTitle;
    game.modules.find(row => row.id === fixture.diagonals).settings.includeEdges = true;
    const saved = workshop.registry.toggle(
        game,
        fixture.diagonals,
        false,
    );
    const text = SaveGame(
        workshop,
        storage(),
        saved,
        null,
    );
    const fresh = await LoadPackages();
    const imported = ReadGame(fresh, text);
    assert.deepEqual(imported, saved);
    assert.deepEqual(ids(Compile(fresh, imported).scenes), ids(Compile(workshop, saved).scenes));
    const { modules } = Compile(fresh, imported);
    assert.equal(modules.get(fixture.garden).title, fixture.customTitle);
    assert.ok(!modules.has(fixture.diagonals));
    const enabled = fresh.registry.toggle(
        imported,
        fixture.diagonals,
        true,
    );
    assert.equal(Compile(fresh, enabled).modules.get(fixture.diagonals).includeEdges, true);
    assert.throws(() => ReadGame(fresh, fixture.malformed));
    imported.modules[0].version = fixture.unsupported;
    assert.throws(() => ReadGame(fresh, JSON.stringify(imported)));
});

test(titles.storage, () =>
{
    const store = storage();
    const game = create(workshop, mixed);
    const save = previous => SaveGame(
        workshop,
        store,
        game,
        previous,
    );
    const first = save(null);
    assert.equal(OpenSource(store, game.id), first);
    assert.throws(() => save(null), stale);
    game.name = fixture.customName;
    const second = save(first);
    assert.throws(() => save(first), stale);
    assert.equal(OpenSource(store, game.id), second);
    assert.equal(SavedGames(store)[0].name, fixture.customName);
    store.setItem = () => {};
    game.name = fixture.otherName;
    assert.throws(() => save(second), stale);
    assert.equal(OpenSource(store, game.id), second);
});

test(titles.library, () =>
{
    const store = storage();
    const game = create(workshop, mixed);
    store.setItem(config.active, game.id);
    store.setItem(fixture.unrelated, fixture.malformed);
    store.setItem(ProjectKey(game.id), JSON.stringify(game));
    store.setItem(ProjectKey(catalog.native.id), JSON.stringify(catalog.native));
    store.setItem(ProjectKey(fixture.newId), fixture.malformed);
    const damaged = { name: { toString: fixture.damaged } };
    store.setItem(ProjectKey(fixture.secondId), JSON.stringify(damaged));
    const projects = new Map(SavedGames(store).map(row => [row.id, row.name]));
    assert.deepEqual(projects, new Map([
        [game.id, game.name],
        [fixture.newId, fixture.newId],
        [fixture.secondId, fixture.secondId],
    ]));
});

test(titles.validate, () =>
{
    const store = storage();
    const game = create(workshop, mixed);
    const saved = SaveGame(
        workshop,
        store,
        game,
        null,
    );
    const compiled = Compile(workshop, game);
    const story = compiled.modules.get(fixture.story);
    story.scenes[0].choices[0].to = fixture.badLink;
    game.modules.find(row => row.id === fixture.story).settings = story;
    assert.throws(() => Compile(workshop, game), error => error.message.includes(fixture.badLink));
    assert.throws(() => SaveGame(
        workshop,
        store,
        game,
        saved,
    ));
    assert.equal(OpenSource(store, game.id), saved);
    assert.throws(() => ReadGame(workshop, JSON.stringify(game)));
    assert.deepEqual(ReadGame(workshop, saved), create(workshop, mixed));
});

test(titles.install, async () =>
{
    const group = workshop.groups.get(fixture.story);
    const modules = catalog.packages.filter(entry => entry.group === group);
    const subset = await LoadPackages(false, modules);
    const project = subset.registry.create(
        fixture.newId,
        fixture.customName,
        [fixture.story],
    );
    assert.deepEqual(ids(Compile(subset, project).scenes), [fixture.story]);
    assert.ok(!subset.packages.has(fixture.garden));
    assert.throws(() => Compile(subset, create(workshop, mixed)));
    project.modules[0].id = fixture.unknownModule;
    assert.throws(() => ReadGame(subset, JSON.stringify(project)));
});
