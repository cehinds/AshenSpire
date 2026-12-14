import test from 'node:test';
import assert from 'node:assert/strict';
import data from './fixtures/score-studio-desk.json' with { type: 'json' };
import config from '../tools/score-studio/studio/workspace/desk/desk.json' with { type: 'json' };
import systems from '../tools/score-studio/studio/workspace/systems/systems.json' with { type: 'json' };
import {
    DeskSettings, FilterTools, Groups, ObjectTool, Remember, Shortcuts, SourceTool,
} from '../tools/score-studio/studio/workspace/desk/model.js';
import {
    ExtensionCommands, InstallExtension, OnExtensionChange, StudioProviders,
} from '../tools/score-studio/studio/workspace/systems/registry.js';

const source = SourceTool(data.section);
const target = ObjectTool(data.project, data.object);
const index = new Map([source, target].map(row => [row.key, row]));
const settings = DeskSettings({}, []);

test(data.prefs, () =>
{
    const pins = [target.key, null, target.key, source.key];
    const saved = DeskSettings({ mode: config.pinned, recent: pins }, pins);
    assert.deepEqual(Shortcuts(saved), [target.key, source.key]);
    assert.deepEqual(Remember(saved, source.key), [source.key, target.key]);
    assert.deepEqual(FilterTools(index, saved, config.pinned, ''), [target, source]);
    assert.deepEqual(DeskSettings({ mode: data.other }, null), settings);
    assert.equal(new Set(Groups().map(group => group.id)).size, Groups().length);
    assert.ok(Shortcuts(settings).length);
});

test(data.search, () =>
{
    assert.notEqual(ObjectTool(data.other, data.object).key, target.key);
    assert.deepEqual(FilterTools(index, settings, config.all, data.object.name), [target, source]);
    assert.deepEqual(FilterTools(index, settings, config.all, ''), [source]);
    assert.deepEqual(FilterTools(index, settings, config.objects, ''), [target]);
    const query = data.queries;
    const row = ObjectTool(data.project, {
        ...data.object,
        def: { tags: query.tags, staminaCost: 1 },
    });
    const browse = { key: query.prefix, label: query.label };
    const items = new Map([row, browse].map(item => [item.key, item]));
    const find = value => FilterTools(items, settings, config.all, value);
    assert.deepEqual(find(query.tag), [row]);
    assert.deepEqual(find(query.notTag), []);
    assert.deepEqual(find(query.collection), [browse]);
    assert.deepEqual(find(query.command), [browse]);
    assert.deepEqual(find(query.property), [row]);
});

test(data.sections, () =>
{
    const find = category => FilterTools(index, settings, config.sections, data.terms, category);
    assert.deepEqual(find(data.section.group), [source]);
    assert.deepEqual(find(data.other), []);
});

const version = systems.providerVersion;
const service = { slot: systems.slots.validation, id: data.service, label: data.service, version };
const command = {
    slot: systems.commands.slot, id: data.op, label: data.label, version, requires: [service],
};
const manifest = { version, supplier: data.supplier, providers: [service, command] };
const handlers = { [data.service]: () => true, [data.op]: () => data.op };

test(data.commands, () =>
{
    const log = [];
    const stop = OnExtensionChange(() => log.push(ExtensionCommands().length));
    const remove = InstallExtension(manifest, handlers);
    const [item] = ExtensionCommands();
    assert.equal(item.group, data.supplier);
    assert.equal(item.run(), data.op);
    assert.ok(StudioProviders.has(service.slot, service.id));
    remove();
    stop();
    assert.deepEqual(log, [1, 0]);
    assert.throws(item.run);
    assert.equal(StudioProviders.has(service.slot, service.id), false);
});

test(data.duplicate, () =>
{
    const invalid = { ...manifest, providers: [...manifest.providers, command] };
    assert.throws(() => InstallExtension(invalid, handlers));
    assert.deepEqual(ExtensionCommands(), []);
    assert.equal(StudioProviders.has(service.slot, service.id), false);
});
