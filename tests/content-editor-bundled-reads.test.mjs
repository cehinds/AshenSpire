// One request fills a folder or a set of files, and an unchanged repeat comes back as a 304.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CONTENT_API } from '../tools/content-editor-config.mjs';
import { HandleContentRequest } from '../tools/content-editor-save.mjs';
import { FakeRequest } from './helpers/content-editor-requests.mjs';
import { RepoRoot } from './helpers/checker-cases.mjs';
import { ReadOwnTestFixture } from './helpers/test-fixture.mjs';

const FIXTURE = ReadOwnTestFixture(import.meta.url);
const REPO_ROOT = RepoRoot;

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
        method: FIXTURE.getMethod,
        url,
        headers,
    });
    await HandleContentRequest(request, response, {
        root: REPO_ROOT,
        editorWrite: true,
    });
    return response;
}

const folderQuery = new URLSearchParams({ [FIXTURE.folderParameter]: FIXTURE.folder });
const folderUrl = CONTENT_API.routes.folder + FIXTURE.queryMark + folderQuery;

function Lf(text)
{
    return text.replaceAll(FIXTURE.crlf, FIXTURE.lf);
}

test(FIXTURE.names.folder, async () =>
{
    const response = await Ask(folderUrl);
    const { texts } = JSON.parse(response.text);
    const onDisk = readFileSync(join(REPO_ROOT, FIXTURE.folder, FIXTURE.sampleName), FIXTURE.encoding);
    assert.equal(response.status, FIXTURE.okStatus);
    assert.equal(Lf(texts[FIXTURE.sampleName]), Lf(onDisk));
});

test(FIXTURE.names.files, async () =>
{
    const query = new URLSearchParams();
    FIXTURE.files.forEach((path) => query.append(CONTENT_API.pathParameter, path));
    const answer = await Ask(CONTENT_API.routes.files + FIXTURE.queryMark + query);
    const { texts } = JSON.parse(answer.text);
    assert.equal(typeof texts[FIXTURE.files[0]], FIXTURE.textType);
    assert.equal(texts[FIXTURE.missingFile], null);
});

test(FIXTURE.names.repeat, async () =>
{
    const first = await Ask(folderUrl);
    const tag = first.headers[FIXTURE.etagHeader];
    assert.ok(tag);
    const second = await Ask(folderUrl, { [FIXTURE.matchHeader]: tag });
    assert.equal(second.status, FIXTURE.notModifiedStatus);
    assert.equal(second.text, '');
});
