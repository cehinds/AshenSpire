// The formKit path field: Browse fills the input from the folder dialog's answer and tells the
// caller. The dialog and fetch are stubs; no route is called and no dialog opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from './fixtures/path-field.json' with { type: 'json' };
import config from '../tools/score-studio/studio/chooseFolder.json' with { type: 'json' };
import words from '../tools/score-studio/studioText/pathField.json' with { type: 'json' };
import { ChooseFolder } from '../tools/score-studio/contentEditor/formKit/folderPicker.js';
import { PathField } from '../tools/score-studio/contentEditor/formKit/pathField.js';
import {
    installDom,
    rewardDom,
} from './helpers/dom.mjs';

function nextTick()
{
    return new Promise((resolveTick) => setImmediate(resolveTick));
}

async function withDom(run)
{
    const restore = installDom(rewardDom());
    try
    {
        await run();
    }
    finally
    {
        restore();
    }
}

function recorder(answer)
{
    const seen = {
        asked: [],
        texts: [],
        commits: [],
        errors: [],
    };
    const options = {
        value: fixture.typed,
        onText: (value) => seen.texts.push(value),
        onCommit: (value) => seen.commits.push(value),
        onError: (value) => seen.errors.push(value),
        choose: async (initial) =>
        {
            seen.asked.push(initial);
            return answer;
        },
    };
    return {
        seen,
        options,
    };
}

async function browse(options)
{
    const { element, input } = PathField(options);
    const [button] = element.querySelectorAll(fixture.selectors.button);
    button.click();
    await nextTick();
    return {
        element,
        input,
        button,
    };
}

test(fixture.names.fills, () => withDom(async () =>
{
    const { seen, options } = recorder({
        ok: true,
        path: fixture.chosen,
    });
    const { input, button } = await browse(options);
    assert.equal(input.value, fixture.chosen);
    assert.deepEqual(seen.texts, [fixture.chosen]);
    assert.deepEqual(seen.commits, [fixture.chosen]);
    assert.equal(button.textContent, words.browse);
    assert.equal(button.title, words.browseHover);
}));

test(fixture.names.startsHere, () => withDom(async () =>
{
    const { seen, options } = recorder({
        ok: true,
        path: fixture.chosen,
    });
    await browse(options);
    assert.deepEqual(seen.asked, [fixture.typed]);
}));

test(fixture.names.cancelled, () => withDom(async () =>
{
    const { seen, options } = recorder(fixture.answers.cancelled);
    const { input } = await browse(options);
    assert.equal(input.value, fixture.typed);
    assert.deepEqual(seen.commits, []);
    assert.deepEqual(seen.errors, [fixture.answers.cancelled]);
}));

test(fixture.names.failed, () => withDom(async () =>
{
    const { seen, options } = recorder(fixture.answers.failed);
    const { input } = await browse(options);
    assert.equal(input.value, fixture.typed);
    assert.deepEqual(seen.texts, []);
    assert.deepEqual(seen.errors, [fixture.answers.failed]);
}));

test(fixture.names.posts, async () =>
{
    const calls = [];
    const stub = async (url, options) =>
    {
        calls.push({
            url,
            options,
        });
        return {
            json: async () => ({
                ok: true,
                path: fixture.chosen,
            }),
        };
    };
    const answer = await ChooseFolder(fixture.start, stub);
    assert.equal(answer.path, fixture.chosen);
    const [call] = calls;
    assert.equal(call.url, config.endpoint);
    assert.equal(call.options.method, config.http.post);
    assert.equal(call.options.headers[config.http.typeHeader], config.http.jsonType);
    assert.equal(JSON.parse(call.options.body)[config.request.initial], fixture.start);
});

test(fixture.names.offline, async () =>
{
    const stub = async () =>
    {
        throw new Error(fixture.networkError);
    };
    const answer = await ChooseFolder(fixture.start, stub);
    assert.equal(answer.ok, false);
    assert.equal(answer.error, fixture.networkError);
});
