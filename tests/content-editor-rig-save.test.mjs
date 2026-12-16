import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { cpSync, lstatSync, mkdtempSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fixture from './fixtures/content-editor-rig-save.json' with { type: 'json' };
import { HandleContentRequest } from '../tools/content-editor-save.mjs';
import { TextHash } from '../tools/content-editor-hash.mjs';
import { CONTENT_STATUS } from '../tools/content-editor-error.mjs';
import { FakeResponse, StudioPut } from './helpers/content-editor-requests.mjs';

const repository = fileURLToPath(new URL(fixture.repository, import.meta.url));

function hash(file)
{
    return createHash(fixture.hash).update(readFileSync(file)).digest(fixture.hashEncoding);
}

function scratchCopy()
{
    const root = mkdtempSync(join(tmpdir(), fixture.temporaryPrefix));
    const filter = file =>
        !fixture.excludedNames.includes(basename(file))
        && !lstatSync(file).isSymbolicLink();
    for (const folder of fixture.copyFolders)
    {
        cpSync(join(repository, folder), join(root, folder), {
            recursive: true,
            force: false,
            errorOnExist: true,
            filter,
        });
    }
    for (const file of fixture.copyFiles)
    {
        cpSync(join(repository, file), join(root, file), { force: false, errorOnExist: true });
    }
    return root;
}

async function save(root, table, revision)
{
    const target = join(root, fixture.source);
    const text = JSON.stringify(table, null, fixture.indent) + fixture.newline;
    const response = FakeResponse();
    // This is the production PUT handler and its default RunSteps. It starts the unchanged
    // copied content-build.mjs, without a serve/watch process or a fake compiler adapter.
    await HandleContentRequest(
        StudioPut({
            path: fixture.source,
            text,
            baseHash: TextHash(readFileSync(target, fixture.encoding)),
        }),
        response,
        { root, editorWrite: true },
    );
    assert.equal(response.status, CONTENT_STATUS.ok, response.body?.error);
    assert.equal(response.body.rebuildError, null, response.body.rebuildError);
    assert.ok(response.body.rebuilt.includes(fixture.generated), fixture.missingGeneratedMessage);
    const url = pathToFileURL(join(root, fixture.generated));
    url.searchParams.set(fixture.cacheKey, String(revision));
    const compiled = (await import(url.href))[fixture.exportName];
    assert.deepEqual(compiled.actors, table.actors);
    assert.deepEqual(compiled.classes, table.classes);
    assert.deepEqual(JSON.parse(readFileSync(target, fixture.encoding)), table);
    return response.body;
}

test(fixture.title, async context =>
{
    const original = {
        source: hash(join(repository, fixture.source)),
        generated: hash(join(repository, fixture.generated)),
        compiler: hash(join(repository, fixture.compiler)),
    };
    const root = scratchCopy();
    context.diagnostic(
        JSON.stringify({ preservedScratchRoot: root, compilerSha256: original.compiler }),
    );
    assert.equal(hash(join(root, fixture.compiler)), original.compiler);
    const baseline = JSON.parse(readFileSync(join(root, fixture.source), fixture.encoding));
    const first = structuredClone(baseline);
    first.actors[fixture.actor] = structuredClone(fixture.rig);
    const second = structuredClone(first);
    second.actors[fixture.actor].anchorX = fixture.secondAnchor;
    const receipts = [];
    try
    {
        for (const [index, table] of [first, second, baseline].entries())
        {
            receipts.push(await save(root, table, index + fixture.one));
        }
        context.diagnostic(JSON.stringify({ receipts }));
    }
    finally
    {
        assert.equal(hash(join(repository, fixture.source)), original.source);
        assert.equal(hash(join(repository, fixture.generated)), original.generated);
        assert.equal(hash(join(repository, fixture.compiler)), original.compiler);
        // Preserve this test-owned scratch tree and compiler results for diagnosis.
    }
});
