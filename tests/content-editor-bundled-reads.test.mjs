// One request fills a folder or a set of files, and an unchanged repeat comes back as a 304.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { CONTENT_API } from '../tools/content-editor-config.mjs';
import { HandleContentRequest } from '../tools/content-editor-save.mjs';
import { FakeRequest } from './helpers/content-editor-requests.mjs';
import { ReadTestFixture } from './helpers/test-fixture.mjs';

const FIXTURE = ReadTestFixture('content-editor-bundled-reads.json');
const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const TEXT_ENCODING = 'utf8';

function RecordingResponse()
{
    return {
        status: 0,
        headers: {},
        text: '',
        writeHead(status, headers)
        {
            this.status = status;
            this.headers = headers;
        },
        end(text)
        {
            this.text = text ?? '';
        },
    };
}

async function Ask(url, headers = {})
{
    const response = RecordingResponse();
    const request = FakeRequest({
        method: 'GET',
        url,
        headers,
    });
    await HandleContentRequest(request, response, {
        root: REPO_ROOT,
        editorWrite: true,
    });
    return response;
}

const folderUrl = `${CONTENT_API.routes.folder}?folder=${encodeURIComponent(FIXTURE.folder)}`;

test('a folder comes back as every file text in one answer', async () =>
{
    const response = await Ask(folderUrl);
    const { texts } = JSON.parse(response.text);
    const onDisk = readFileSync(`${REPO_ROOT}${FIXTURE.folder}/${FIXTURE.sampleName}`, TEXT_ENCODING);
    assert.equal(response.status, FIXTURE.okStatus);
    assert.equal(texts[FIXTURE.sampleName].replace(/\r\n/g, '\n'), onDisk.replace(/\r\n/g, '\n'));
});

test('named files come back together and an unreadable one is null', async () =>
{
    const query = FIXTURE.files
        .map((path) => `${CONTENT_API.pathParameter}=${encodeURIComponent(path)}`)
        .join('&');
    const { texts } = JSON.parse((await Ask(`${CONTENT_API.routes.files}?${query}`)).text);
    assert.equal(typeof texts[FIXTURE.files[0]], 'string');
    assert.equal(texts[FIXTURE.missingFile], null);
});

test('a repeat of the same folder with its validator is a 304 with no body', async () =>
{
    const first = await Ask(folderUrl);
    const tag = first.headers[FIXTURE.etagHeader];
    assert.ok(tag);
    const second = await Ask(folderUrl, { [FIXTURE.matchHeader]: tag });
    assert.equal(second.status, FIXTURE.notModifiedStatus);
    assert.equal(second.text, '');
});
