import { test } from 'node:test';
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { readZip } from '../tools/zip.mjs';
import { DraftDocument } from '../tools/score-studio/studio/workspace/systems/document.js';
import { Play } from '../tools/score-studio/workshop/runtime.js';
import {
    AttachComponent,
    Compile,
    GameTransfer,
    LoadPackages,
    OpenSource,
    ReadGame,
    ReadGameFile,
    SaveGame,
} from '../tools/score-studio/workshop/projects.js';
import { DomEvent, DomTag } from '../tools/score-studio/studio/kit/dom.js';
import {
    CompileComponent,
    NewField,
} from '../tools/score-studio/studio/workspace/extensions/model.js';
import { InsertControls } from '../tools/score-studio/studio/workspace/extensions/library.js';
import { TestComponent } from '../tools/score-studio/studio/workspace/extensions/preview.js';
import { ComponentArchive } from '../tools/score-studio/studio/workspace/extensions/archive.js';
import config from '../tools/score-studio/studio/workspace/extensions/designer.json' with {
    type: 'json',
};
import cases from './fixtures/score-studio-extension-designer.json' with { type: 'json' };

function element(tag)
{
    return {
        tag,
        children: [],
        dataset: {},
        listeners: new Map(),
        style: {
            setProperty()
            {},
        },
        setAttribute()
        {},
        addEventListener(event, run)
        {
            this.listeners.set(event, run);
        },
        append(...children)
        {
            children.forEach(child =>
            {
                child.parent = this;
            });
            this.children.push(...children);
        },
        replaceChildren(...children)
        {
            this.children = [];
            this.append(...children);
        },
        remove()
        {
            this.parent.children = this.parent.children.filter(child => child !== this);
        },
    };
}

function descendants(root)
{
    return [root, ...root.children.flatMap(descendants)];
}

function assertInvalid(data, installed)
{
    const project = installed.registry.create(cases.game, cases.title);
    for (const change of cases.invalid)
    {
        const edited = structuredClone(data);
        const path = change.path;
        const parent = path.slice(0, -1).reduce((obj, key) => obj[key], edited);
        parent[path.at(-1)] = change.value;
        const matches = error => !change.contains || error.message.includes(change.contains);
        project.components = [edited];
        assert.throws(() => ReadGame(installed, JSON.stringify(project)), matches);
        assert.throws(() => CompileComponent(edited, installed), matches);
        assert.throws(() => ComponentArchive(edited, installed), matches);
    }
}

function exercise(ready, data)
{
    const root = element(DomTag.Div);
    const dispose = TestComponent(root, ready);
    const controls = () => descendants(root);
    const contains = value => controls().some(node => node.textContent === String(value));
    const input = controls().find(node => node.dataset.field === cases.light);
    assert.ok(contains(cases.unsafe));
    input.valueAsNumber = cases.override;
    input.oninput();
    assert.ok(contains(cases.override));
    const [action, reset] = controls().filter(node => node.className === cases.action);
    action.listeners.get(DomEvent.Click)();
    assert.ok(contains(cases.updated));
    reset.listeners.get(DomEvent.Click)();
    assert.ok(contains(cases.override));
    assert.equal(ready.draft.modules.at(-1).settings[cases.light], undefined);
    assert.deepEqual(data.manifest.fields[0], config.initial.manifest.fields[0]);
    dispose();
    assert.ok(!controls().includes(action));
}

async function roundTrip(data, installed)
{
    const zip = ComponentArchive(data, installed);
    const files = readZip(Buffer.from(await zip.arrayBuffer()));
    const text = new Map(files.map(row => [row.name, row.data.toString(cases.encoding)]));
    const paths = config.package;
    const registration = JSON.parse(text.get(paths.registration));
    const loader = posix.normalize(registration.source);
    assert.ok(text.get(loader).includes(cases.path));
    assert.ok(!text.get(loader).includes(cases.unsafe));
    const runtime = posix.join(
        cases.pathRoot,
        posix.dirname(loader),
        cases.path,
    );
    assert.equal(runtime, cases.expectedRuntime);
    const document = JSON.parse(text.get(posix.join(posix.dirname(loader), paths.file)));
    assert.deepEqual(document, data);
    const game = ReadGame(installed, text.get(paths.demo));
    assert.deepEqual(game.components, [document]);
    const result = Compile(installed, game);
    assert.ok(result.modules.has(cases.dependency.id));
    assert.deepEqual(
        result.modules.get(data.manifest.id),
        Object.fromEntries(
            data.manifest.fields.map(field => [field.id, field.default]),
        ),
    );
}

function playSnapshot(compiled, id)
{
    const ui = {
        canvas: element(DomTag.Div),
        readout: element(DomTag.Div),
        scenes: element(DomTag.Div),
    };
    const dispose = Play(compiled, ui);
    const controls = () => descendants(ui.canvas);
    const contains = value => controls().some(node => node.textContent === String(value));
    assert.ok(contains(cases.unsafe));
    assert.ok(contains(cases.override));
    const action = controls().find(node => node.className === cases.action);
    action.listeners.get(DomEvent.Click)();
    assert.ok(contains(cases.updated));
    assert.equal(compiled.modules.get(id)[cases.light], cases.override);
    dispose();
    assert.ok(!controls().includes(action));
}

function exerciseProject(installed, data)
{
    const blank = installed.registry.create(cases.game, cases.title);
    const doc = new DraftDocument(blank);
    const { id } = data.manifest;
    doc.replace(AttachComponent(
        installed,
        doc.read(),
        data,
    ));
    const { host } = Compile(installed, doc.read());
    assert.equal(host.groups.get(id), config.package.group);
    assert.ok(!installed.packages.has(id));
    assert.ok(doc.undo());
    assert.deepEqual(doc.read(), blank);
    assert.equal(Compile(host, doc.read()).host, installed);
    assert.ok(doc.redo());
    const project = doc.read();
    assert.throws(() =>
        AttachComponent(
            host,
            project,
            data,
        )
    );
    const combined = AttachComponent(
        host,
        project,
        config.blank,
    );
    assert.deepEqual(Compile(host, combined).scenes.map(row => row.module.manifest.id), [
        id,
        config.blank.manifest.id,
    ]);
    assert.deepEqual(project.components, [data]);
    project.modules.find(row => row.id === id).settings[cases.light] = cases.override;
    return project;
}

async function exerciseSavedGame(installed, data)
{
    const store = new Map();
    const storage = {
        getItem: key => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, value),
    };
    const project = exerciseProject(installed, data);
    SaveGame(
        installed,
        storage,
        project,
        null,
    );
    const fresh = await LoadPackages();
    const restored = ReadGame(fresh, OpenSource(storage, project.id));
    assert.deepEqual(restored, project);
    const transfer = GameTransfer(restored);
    assert.ok(transfer.portable);
    const player = await LoadPackages();
    const imported = await ReadGameFile(player, new Blob([transfer.text]));
    assert.deepEqual(imported, project);
    const compiled = Compile(player, imported);
    assert.ok(compiled.modules.has(cases.dependency.id));
    assert.ok(!player.packages.has(data.manifest.id));
    playSnapshot(compiled, data.manifest.id);
    const native = await LoadPackages(true);
    assert.throws(() =>
        AttachComponent(
            native,
            project,
            data,
        )
    );
}

test(cases.name, async () =>
{
    const installed = await LoadPackages();
    const data = structuredClone(config.initial);
    data.manifest.label = cases.title;
    data.manifest.description = cases.unsafe;
    data.manifest.requires.push(cases.dependency);
    const { fields } = data.manifest;
    for (const type of Object.keys(config.types))
    {
        fields.push(NewField(fields, type));
    }
    fields.push(NewField(
        fields,
        fields[0].type,
        fields[0],
    ));
    const controls = [fields[0]];
    const reused = InsertControls(
        data,
        controls,
        installed,
    );
    const copied = reused.manifest.fields.at(-1);
    assert.notEqual(copied.id, fields[0].id);
    assert.notEqual(copied.label, fields[0].label);
    assert.equal(copied.default, fields[0].default);
    copied.default++;
    assert.notEqual(copied.default, fields[0].default);
    assert.equal(reused.manifest.fields.length, fields.length + 1);
    const ready = CompileComponent(data, installed);
    assertInvalid(data, installed);
    const previous = globalThis.document;
    try
    {
        globalThis.document = { createElement: element };
        exercise(ready, data);
        await exerciseSavedGame(installed, data);
    }
    finally
    {
        globalThis.document = previous;
    }
    await roundTrip(data, installed);
});
