import cases from './fixtures/score-studio-documents.json' with { type: 'json' };
import { PlanPanelChanges } from '../tools/score-studio/studio/workspace/instances/merge.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    DocumentOrder,
    Preferences,
} from '../tools/score-studio/studio/workspace/documents/model.js';
import config from '../tools/score-studio/studio/workspace/documents/documents.json' with {
    type: 'json',
};

const {
    world,
    library,
    settings,
} = config.ids;

test(cases.history, () =>
{
    const tabs = new DocumentOrder();
    tabs.Select(world);
    tabs.Select(library);
    tabs.Compare(world);
    tabs.Select(world);
    assert.equal(tabs.peer, library);
    assert.equal(tabs.active, world);
    tabs.Step(-1);
    assert.equal(tabs.active, library);
    assert.equal(tabs.peer, world);
    tabs.Select(settings);
    assert.deepEqual(tabs.history, [
        world,
        library,
        settings,
    ]);
    tabs.Close(world);
    assert.equal(tabs.peer, null);
    assert.equal(tabs.active, settings);
    tabs.Step(-1);
    assert.equal(tabs.active, library);
    tabs.Close(library);
    assert.equal(tabs.active, settings);
    tabs.Close(settings);
    assert.equal(tabs.active, null);
    assert.deepEqual(tabs.keys, []);
});

test(cases.comparison, () =>
{
    const tabs = new DocumentOrder();
    tabs.Select(library);
    tabs.Select(library);
    tabs.Compare(library);
    assert.equal(tabs.peer, null);
    tabs.Select(settings);
    tabs.Compare(world);
    assert.equal(tabs.peer, null);
    tabs.Step(-1);
    tabs.Close(settings);
    tabs.Step(1);
    assert.equal(tabs.active, library);
    assert.deepEqual(tabs.keys, [library]);
});

test(cases.preferences, () =>
{
    const { defaults, bounds } = config;
    assert.deepEqual(Preferences(null), defaults);
    assert.deepEqual(
        Preferences({
            theme: world,
            density: library,
            placement: settings,
        }),
        defaults,
    );
    assert.equal(Preferences({ ratio: Infinity }).ratio, defaults.ratio);
    assert.equal(Preferences({ scale: -1 }).scale, bounds.min);
    assert.equal(Preferences({ ratio: bounds.ratioMax + 1 }).ratio, bounds.ratioMax);
    assert.equal(Preferences({ contrast: true }).contrast, true);
});

test(cases.visits, () =>
{
    const tabs = new DocumentOrder();
    const initial = { workspace: true, identity: library };
    const filtered = { ...initial, query: world };
    const after = { ...filtered, identity: settings };
    tabs.Visit(initial);
    tabs.Visit(filtered);
    assert.deepEqual(tabs.history, [filtered]);
    tabs.Select(library);
    tabs.Select(world);
    tabs.Visit(after);
    assert.equal(tabs.Step(-1), true);
    assert.equal(tabs.active, world);
    assert.equal(tabs.workspace, null);
    tabs.Step(-1);
    tabs.Step(-1);
    assert.equal(tabs.workspace, filtered);
    assert.equal(tabs.Step(-1), false);
    tabs.Step(1);
    assert.equal(tabs.active, library);
    tabs.Close(library);
    assert.equal(tabs.workspace, filtered);
    assert.equal(tabs.active, world);
    assert.equal(tabs.Step(1), true);
    assert.equal(tabs.active, world);
    tabs.Step(1);
    assert.equal(tabs.workspace, after);
    tabs.Select(settings);
    tabs.Step(-1);
    tabs.Visit({ ...initial, identity: world });
    assert.equal(tabs.Step(1), false);
    assert.deepEqual(tabs.keys, [world, settings]);
    tabs.ResetVisits();
    assert.equal(tabs.Step(-1), false);
    assert.deepEqual(tabs.keys, [world, settings]);
});

test(cases.sections, () =>
{
    const tabs = new DocumentOrder();
    const loading = { workspace: true, identity: library };
    const loaded = {
        ...loading,
        rules: {
            key: settings,
        },
    };
    const chosen = {
        ...loading,
        rules: {
            key: world,
        },
    };
    tabs.Visit(loading);
    tabs.Visit(loaded);
    tabs.Visit(chosen);
    assert.deepEqual(tabs.history, [loaded, chosen]);
    assert.equal(tabs.Step(-1), true);
    assert.equal(tabs.workspace, loaded);
    tabs.Visit({ ...loaded, query: settings });
    assert.equal(tabs.Step(1), true);
    assert.equal(tabs.workspace, chosen);
});

test(cases.merge.name, () =>
{
    const { first, second, changed, other } = cases.merge;
    const base = { cards: [{ id: first, name: first }, { id: second, name: second }] };
    const draft = structuredClone(base);
    const live = structuredClone(base);
    draft.cards[0].name = changed;
    live.cards[1].name = other;
    const result = PlanPanelChanges(base, draft, live);
    assert.deepEqual(result.proposed.cards.map(row => row.name), [changed, other]);
    assert.equal(live.cards[0].name, first);
    assert.equal(draft.cards[1].name, second);
    live.cards[0].name = other;
    const conflict = PlanPanelChanges(base, draft, live);
    assert.equal(conflict.proposed, null);
    assert.ok(conflict.conflicts[0].includes(first));
    live.cards.shift();
    assert.equal(PlanPanelChanges(base, draft, live).proposed, null);
    live.cards.push({ ...live.cards[0] });
    assert.equal(PlanPanelChanges(base, draft, live).proposed, null);
});
