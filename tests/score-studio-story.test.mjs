import test from 'node:test';
import assert from 'node:assert/strict';
import { withKitDom } from './helpers/dom.mjs';
import { CreateProjectRegistry } from '../engine/core/projects/registry.js';
import { DomEvent, DomTag } from '../tools/score-studio/studio/kit/dom.js';
import { packages } from '../tools/score-studio/workshop/packages/story/index.js';
import { BeginStory } from '../tools/score-studio/workshop/packages/story/story.js';
import cases from './fixtures/score-studio-story.json' with { type: 'json' };

const { selectors } = cases;
const [story, journal] = packages;

function setup(enabled = true)
{
    const registry = CreateProjectRegistry(packages);
    const project = registry.create(cases.project, story.manifest.label, [journal.manifest.id]);
    const toggled = registry.toggle(project, journal.manifest.id, enabled);
    const modules = new Map(registry.resolve(toggled).map(({ module, settings }) =>
        [module.manifest.id, settings]));
    const settings = modules.get(story.manifest.id);
    return {
        settings,
        modules,
        journalSettings: modules.get(journal.manifest.id),
    };
}

test(cases.branch, () =>
{
    const { settings, journalSettings } = setup();
    const before = structuredClone(settings);
    const session = BeginStory(settings.scenes, journalSettings);
    assert.deepEqual(story.validate({ settings }), []);
    assert.equal(session.choose(0), true);
    assert.equal(session.choose(0), true);
    assert.equal(session.scene().id, cases.goal);
    assert.equal(session.choose(0), false);
    assert.equal(session.revisit(0), true);
    assert.deepEqual(session.history(), []);
    session.choose(1);
    session.choose(0);
    assert.equal(session.scene().id, cases.direct);
    session.restart();
    assert.equal(session.scene().id, settings.scenes[0].id);
    assert.deepEqual(session.history(), []);
    assert.deepEqual(settings, before);
});

test(cases.disable, () =>
{
    const { settings, modules } = setup(false);
    assert.equal(modules.size, 1);
    const session = BeginStory(settings.scenes);
    assert.ok(session.choose(0));
    assert.equal(session.revisit(0), false);
    assert.deepEqual(session.history(), []);
    withKitDom(() =>
    {
        const root = document.createElement(DomTag.Div);
        story.mount({ root, settings, modules });
        root.querySelector(selectors.option).click();
        assert.equal(root.querySelector(selectors.journal), null);
        assert.equal(root.querySelector(selectors.back), null);
    });
});

test(cases.locked, () =>
{
    const { settings } = setup();
    const session = BeginStory(settings.scenes, { backtrack: false });
    session.choose(1);
    assert.equal(session.history().length, 1);
    assert.equal(session.revisit(0), false);
    assert.equal(session.scene().id, settings.scenes[0].choices[1].to);
});

test(cases.struct, () =>
{
    const { settings } = setup();
    const first = settings.scenes[0];
    const invalid = [
        null,
        [],
        [first, first],
        [{ ...first, choices: [null] }],
        [{ ...first, choices: null }],
        [{ ...first, id: '' }],
    ];
    for (const scenes of invalid)
    {
        assert.ok(story.validate({ settings: { ...settings, scenes } }).length);
    }
});

test(cases.links, () =>
{
    const { settings } = setup();
    const scene = settings.scenes[0];
    scene.choices[0].to = cases.missing;
    scene.choices[1].label = '';
    const issues = story.validate({ settings });
    assert.ok(issues.every(message => message.includes(scene.title)));
    assert.ok(issues[0].includes(cases.missing));
    assert.equal(issues.length, scene.choices.length);
});

test(cases.play, () => withKitDom(() =>
{
    const { settings, modules } = setup();
    settings.title = cases.title;
    const root = document.createElement(DomTag.Div);
    const messages = [];
    const close = story.mount({
        root,
        settings,
        modules,
        report: message => messages.push(message),
    });
    const title = root.querySelector(selectors.heading);
    assert.equal(title.textContent, cases.title);
    assert.equal(title.children.length, 0);
    root.querySelector(selectors.option).click();
    assert.equal(document.activeElement, root.querySelector(selectors.scene));
    assert.ok(messages[0].includes(settings.scenes[0].choices[0].label));
    root.querySelector(selectors.option).click();
    assert.equal(root.querySelector(selectors.option), null);
    root.querySelector(selectors.back).click();
    assert.ok(messages.at(-1).includes(root.querySelector(selectors.scene).textContent));
    assert.ok(root.querySelector(selectors.option));
    root.querySelector(selectors.visit).click();
    assert.equal(root.querySelector(selectors.scene).textContent, settings.scenes[0].title);
    root.querySelector(selectors.option).click();
    root.querySelector(selectors.restart).click();
    assert.ok(messages.at(-1).includes(settings.scenes[0].title));
    assert.equal(root.querySelector(selectors.journal), null);
    close();
    assert.equal(root.children.length, 0);
}));

function edit(settings)
{
    const root = document.createElement(DomTag.Div);
    const changes = [];
    const close = story.editors.scenes({
        root,
        value: settings.scenes,
        change: value => changes.push(value),
    });
    return {
        close,
        changes,
        get: key => root.querySelector(key),
        latest: () => changes.at(-1),
    };
}

function send(control, value, event = DomEvent.Input)
{
    control.value = value;
    control.dispatchEvent(new Event(event));
}

test(cases.editor, () => withKitDom(() =>
{
    const { settings, modules } = setup();
    const { get, latest, changes } = edit(settings);
    get(selectors.addScene).click();
    const newId = latest().at(-1).id;
    assert.equal(latest()[0].choices.at(-1).to, newId);
    send(get(selectors.title), cases.item);
    assert.notEqual(changes[0].at(-1).title, cases.item);
    get(selectors.add).click();
    send(get(selectors.label), cases.link);
    get(selectors.open).click();
    assert.equal(latest()[0].id, newId);
    assert.equal(latest()[0].choices[0].label, cases.link);
    assert.equal(latest().length, settings.scenes.length + 1);
    const restored = JSON.parse(JSON.stringify({ ...settings, scenes: latest() }));
    assert.deepEqual(story.validate({ settings: restored }), []);
    const root = document.createElement(DomTag.Div);
    story.mount({ root, settings: restored, modules });
    assert.equal(root.querySelector(selectors.scene).textContent, cases.item);
    root.querySelector(selectors.option).click();
    assert.equal(root.querySelector(selectors.scene).textContent, settings.scenes[0].title);
}));

test(cases.remove, () => withKitDom(() =>
{
    const { settings } = setup();
    const { get, latest } = edit(settings);
    get(selectors.addScene).click();
    const added = latest().at(-1).id;
    assert.equal(get(selectors.discard).disabled, true);
    send(get(selectors.picker), settings.scenes[0].id, DomEvent.Change);
    while (latest()[0].choices.length > 1)
    {
        get(selectors.remove).click();
    }
    send(get(selectors.target), settings.scenes[1].id, DomEvent.Change);
    send(get(selectors.picker), added, DomEvent.Change);
    assert.equal(get(selectors.discard).disabled, false);
    get(selectors.discard).click();
    assert.ok(latest().every(row => row.id !== added));
    assert.deepEqual(story.validate({ settings: { ...settings, scenes: latest() } }), []);
}));

test(cases.invalid, () => withKitDom(() =>
{
    const { settings, modules } = setup();
    const root = document.createElement(DomTag.Div);
    settings.scenes = [null];
    assert.doesNotThrow(() => story.mount({ root, settings, modules }));
    assert.ok(root.textContent);
    story.editors.scenes({ root, value: settings.scenes });
    assert.ok(root.textContent);
}));
