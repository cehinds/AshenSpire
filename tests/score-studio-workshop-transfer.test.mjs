import assert from 'node:assert/strict';
import test from 'node:test';
import { withKitDom } from './helpers/dom.mjs';
import { Workshop } from '../tools/score-studio/workshop/workspace.js';
import config from '../tools/score-studio/workshop/workshop.json' with { type: 'json' };
import {
    GameTransfer,
    LoadPackages,
    ReadGame,
    ReadGameFile,
    SaveGame,
} from '../tools/score-studio/workshop/projects.js';

import { DomTag } from '../tools/score-studio/studio/kit/dom.js';
import fixture from './fixtures/score-studio-workshop-transfer.json' with { type: 'json' };

const { titles, project: example, size, buffer } = fixture;
const host = await LoadPackages();

function sizedProject(bytes)
{
    const project = host.registry.create(example.id, example.name, [example.module]);
    const { fields } = host.packages.get(example.module).manifest;
    const field = fields.find(item => item.id === example.field);
    const scenes = structuredClone(field.default);
    project.modules[0].settings[example.field] = scenes;
    scenes[0].text = size.multibyte;
    const padding = bytes - new Blob([JSON.stringify(project)]).size;
    scenes[0].text += size.padding.repeat(padding);
    return project;
}

test(titles.pretty, async () =>
{
    const project = host.registry.create(example.id, example.name, [example.module]);
    const output = GameTransfer(project);
    assert.equal(output.text, JSON.stringify(project, null, config.indent));
    assert.equal(output.portable, true);
    assert.deepEqual(await ReadGameFile(host, new Blob([output.text])), project);
});

test(titles.boundary, async () =>
{
    const project = sizedProject(config.limit);
    const output = GameTransfer(project);
    assert.equal(output.portable, true);
    assert.ok(output.text.length < config.limit);
    const file = new Blob([output.text]);
    assert.equal(file.size, config.limit);
    assert.deepEqual(await ReadGameFile(host, file), project);
});

test(titles.backup, async () =>
{
    const project = sizedProject(config.limit + 1);
    const output = GameTransfer(project);
    assert.equal(output.portable, false);
    assert.ok(output.text.length < config.limit);
    const file = new Blob([output.text]);
    assert.equal(file.size, config.limit + 1);
    file.text = () => assert.fail(size.failure);
    await assert.rejects(ReadGameFile(host, file), { message: config.words.fileSize });
    let saved = null;
    const storage = {
        getItem: () => saved,
        setItem(key, text)
        {
            saved = text;
        },
    };
    SaveGame(host, storage, project, null);
    assert.equal(saved, output.text);
    assert.deepEqual(ReadGame(host, saved), project);
});

function editor(run)
{
    withKitDom(({ document }) =>
    {
        const original = globalThis.window;
        const prompts = [];
        globalThis.window = {
            confirm(message)
            {
                prompts.push(message);
                return false;
            },
        };
        try
        {
            const view = new Workshop();
            const code = {
                open: true,
                close()
                {
                    this.open = false;
                },
            };
            const input = document.createElement(DomTag.TextArea);
            input.defaultValue = buffer.original;
            input.value = input.defaultValue;
            view.ui = { editor: input, code, projectName: { value: example.name } };
            view.document = { dirty: false };
            view.draft = { name: example.name };
            view.issue = '';
            run(view, input, prompts);
        }
        finally
        {
            if (original === undefined)
            {
                delete globalThis.window;
            }
            else
            {
                globalThis.window = original;
            }
        }
    });
}

test(titles.dismissal, () =>
{
    editor((view, input, prompts) =>
    {
        assert.equal(Boolean(view.dirty), false);
        input.value = buffer.invalid;
        assert.equal(view.dirty, true);
        assert.equal(view.canLeave(), false);
        view.cancelCode();
        assert.equal(view.ui.code.open, true);
        assert.equal(document.activeElement, input);
        assert.equal(input.value, buffer.invalid);
        assert.deepEqual(prompts, [config.words.confirm, config.words.discardCode]);
        window.confirm = () => true;
        view.cancelCode();
        assert.equal(view.ui.code.open, false);
        assert.equal(Boolean(view.dirty), false);
    });
});

test(titles.apply, () =>
{
    editor((view, input, prompts) =>
    {
        input.value = buffer.reformatted;
        assert.equal(view.pendingCode, true);
        input.value = input.defaultValue;
        view.cancelCode();
        assert.equal(view.ui.code.open, false);
        assert.deepEqual(prompts, []);
        view.ui.code.open = true;
        input.value = buffer.edited;
        view.document.dirty = true;
        view.ui.code.close();
        assert.equal(view.pendingCode, false);
        assert.equal(view.dirty, true);
    });
});
