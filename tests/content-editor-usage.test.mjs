// Where used: which saved entries name an id, the per-file cache, and the /__content/ route.
// The game tree, sources and expected uses come from fixtures/content-editor-usage.json.
import assert from 'node:assert/strict';
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    statSync,
    utimesSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CONTENT_API } from '../tools/content-editor-config.mjs';
import { CONTENT_STATUS } from '../tools/content-editor-error.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';
import { HandleContentRequest } from '../tools/content-editor-save.mjs';
import { UsageIndex, UsageSettings } from '../tools/content-editor-usage.mjs';
import {
    FakeRequest,
    FakeResponse,
    StudioPut,
} from './helpers/content-editor-requests.mjs';

const FIXTURE_PATH = fileURLToPath(
    new URL('./fixtures/content-editor-usage.json', import.meta.url),
);
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
const JSON_INDENT = 2;
const MILLISECONDS_PER_SECOND = 1000;
const METHOD_GET = 'GET';
const WRITE_ON = {
    editorWrite: true,
};
const roots = [];

after(() =>
{
    roots.forEach((root) => rmSync(root, { recursive: true, force: true }));
});

function jsonText(value)
{
    return `${JSON.stringify(value, null, JSON_INDENT)}\n`;
}

function writeTree(files)
{
    const root = mkdtempSync(join(tmpdir(), 'content-usage-'));
    roots.push(root);
    for (const [path, value] of Object.entries(files))
    {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), jsonText(value));
    }
    return root;
}

async function usageRequest(root, id)
{
    const query = id === undefined
        ? ''
        : `?id=${encodeURIComponent(id)}`;
    const request = FakeRequest({ method: METHOD_GET, url: `${CONTENT_API.routes.usage}${query}` });
    const response = FakeResponse();
    await HandleContentRequest(
        request,
        response,
        { root, ...WRITE_ON },
    );
    return response;
}

test('lists every entry that names an id, by value, prefix or key, never itself', async () =>
{
    const index = new UsageIndex(writeTree(FIXTURE.files), FIXTURE.settings);
    for (const fixtureCase of FIXTURE.cases)
    {
        assert.deepEqual(
            await index.Find(fixtureCase.id),
            fixtureCase.uses,
            fixtureCase.$note,
        );
    }
});

test('keeps a file cached until it changes or is forgotten', async () =>
{
    const { edit } = FIXTURE;
    const root = writeTree(FIXTURE.files);
    const path = join(root, edit.file);
    const wholeSeconds = Math.floor(statSync(path).mtimeMs / MILLISECONDS_PER_SECOND);
    const keepTime = () => utimesSync(
        path,
        wholeSeconds,
        wholeSeconds,
    );
    keepTime();
    const index = new UsageIndex(root, FIXTURE.settings);
    assert.equal((await index.Find(edit.id)).length, edit.usesBefore);
    writeFileSync(path, jsonText(edit.value));
    keepTime();
    assert.equal((await index.Find(edit.id)).length, edit.usesBefore);
    index.Forget(edit.file);
    assert.equal((await index.Find(edit.id)).length, edit.usesAfter);
});

test('the usage route answers, refuses a missing id and sees a save at once', async () =>
{
    const { route } = FIXTURE;
    const source = UsageSettings().usageSources.find((row) => row.label === route.sourceLabel);
    const poolOf = (id) =>
    {
        return { [route.pool]: { default: id } };
    };
    const root = writeTree({ [source.file]: poolOf(route.id) });
    const found = await usageRequest(root, route.id);
    assert.equal(found.status, CONTENT_STATUS.ok);
    assert.deepEqual(found.body.uses.map((use) => use.key), [route.pool]);
    assert.equal((await usageRequest(root)).status, CONTENT_STATUS.badRequest);
    const baseText = readFileSync(join(root, source.file), 'utf8');
    const save = {
        path: source.file,
        text: jsonText(poolOf(route.otherId)),
        baseHash: TextHash(baseText),
    };
    const saved = FakeResponse();
    await HandleContentRequest(
        StudioPut(save),
        saved,
        { root, ...WRITE_ON },
    );
    assert.equal(saved.status, CONTENT_STATUS.ok);
    assert.deepEqual((await usageRequest(root, route.id)).body.uses, []);
    assert.equal((await usageRequest(root, route.otherId)).body.uses.length, 1);
});
