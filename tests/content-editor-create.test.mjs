// Creating a new content file: it must not exist yet, and the same path guard as a save applies.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { ApiMessage, CONTENT_API } from '../tools/content-editor-config.mjs';
import { CONTENT_STATUS } from '../tools/content-editor-error.mjs';
import { CreateContentFile } from '../tools/content-editor-files.mjs';
import { HandleContentRequest } from '../tools/content-editor-save.mjs';
import { FakeResponse, StudioPut } from './helpers/content-editor-requests.mjs';
import joinedCase from './fixtures/content-editor-create-joined.json' with { type: 'json' };
import { ContentStore } from '../tools/score-studio/contentEditor/contentStore.js';
import { EntryTemplates } from '../tools/score-studio/contentEditor/entryTemplates.js';
import { CreateJoined } from '../tools/score-studio/contentEditor/joinedCreate.js';

const JOINED_CASE = joinedCase;
const JOINED_INDENT = joinedCase.indent;
const JOINED_ID_PATTERN = joinedCase.idPattern;

const ENEMY_FOLDER = 'games/ashenspire/packs/core/characters';
const NEW_PATH = `${ENEMY_FOLDER}/qa.newEnemy${CONTENT_API.listExtension}`;
const TAKEN_PATH = `${ENEMY_FOLDER}/huskBrute${CONTENT_API.listExtension}`;
const TAKEN_TEXT = '{\n  "id": "huskBrute"\n}\n';
const NEW_VALUE = {
    id: 'qa.newEnemy',
    extends: 'minion',
};
const NEW_TEXT = `${JSON.stringify(NEW_VALUE, null, 2)}\n`;
const TEXT_ENCODING = 'utf8';

const root = mkdtempSync(join(tmpdir(), 'content-editor-create-'));
mkdirSync(join(root, ENEMY_FOLDER), { recursive: true });
writeFileSync(join(root, TAKEN_PATH), TAKEN_TEXT);
after(() => rmSync(root, { recursive: true, force: true }));

function readRepoFile(path)
{
    return readFileSync(join(root, path), TEXT_ENCODING);
}

test('create writes a file that did not exist', async () =>
{
    await CreateContentFile(root, NEW_PATH, NEW_TEXT);
    assert.deepEqual(JSON.parse(readRepoFile(NEW_PATH)), NEW_VALUE);
    rmSync(join(root, NEW_PATH));
});

test('create refuses a file that already exists and leaves it alone', async () =>
{
    const expected = {
        status: CONTENT_STATUS.conflict,
        stale: true,
        message: ApiMessage('fileExists', { path: TAKEN_PATH }),
    };
    await assert.rejects(CreateContentFile(root, TAKEN_PATH, NEW_TEXT), expected);
    assert.equal(readRepoFile(TAKEN_PATH), TAKEN_TEXT);
});

test('create keeps the editable path checks of a save', async () =>
{
    const refused = [
        '../outside.json',
        'tools/new.mjs',
        `${ENEMY_FOLDER}/_reference.json`,
    ];
    for (const path of refused)
    {
        await assert.rejects(CreateContentFile(root, path, NEW_TEXT), {
            status: CONTENT_STATUS.forbidden,
        }, path);
    }
    assert.equal(existsSync(join(root, ENEMY_FOLDER, '_reference.json')), false);
});

test('the file a joined create makes in a folder is one the server will create', async () =>
{
    const { section, kind, templateId, id, key, expected } = JOINED_CASE;
    const store = new ContentStore({ ListFolder: async () => [] }, JOINED_INDENT, () => {});
    const result = await CreateJoined({
        section,
        store,
        templates: new EntryTemplates(kind, {}, JOINED_ID_PATTERN),
        entries: [],
        templateId,
        id,
    });
    assert.equal(result.key, key);
    const [path] = store.DirtyPaths();
    assert.equal(path, expected.path);
    const text = store.File(path).codec.Format(null, store.Root(path), JOINED_INDENT);
    await CreateContentFile(root, path, text);
    assert.deepEqual(JSON.parse(readRepoFile(path)), expected.value);
    rmSync(join(root, path));
});

test('a PUT with create true goes through the create path', async () =>
{
    const response = FakeResponse();
    const body = {
        path: TAKEN_PATH,
        text: NEW_TEXT,
        create: true,
    };
    await HandleContentRequest(StudioPut(body), response, {
        root,
        editorWrite: true,
    });
    assert.equal(response.status, CONTENT_STATUS.conflict);
    assert.equal(response.body.error, ApiMessage('fileExists', { path: TAKEN_PATH }));
    assert.equal(readRepoFile(TAKEN_PATH), TAKEN_TEXT);
});

test('create refuses folders that are not one-file-per-entry and hidden names', async () =>
{
    const refusedPaths = [
        `games/ashenspire/content/stray${CONTENT_API.listExtension}`,
        `${ENEMY_FOLDER}/_hidden${CONTENT_API.listExtension}`,
    ];
    for (const path of refusedPaths)
    {
        await assert.rejects(CreateContentFile(root, path, NEW_TEXT), {
            status: CONTENT_STATUS.forbidden,
            message: ApiMessage('notCreatable', { path }),
        });
        assert.equal(existsSync(join(root, path)), false);
    }
});
