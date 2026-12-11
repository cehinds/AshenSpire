import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import vm from 'node:vm';
import fixture from './fixtures/bundle-json-import.json' with { type: 'json' };
import { loadBundleCompiler } from './helpers/production-bundle.mjs';

function checkout()
{
    const root = mkdtempSync(join(tmpdir(), fixture.prefix));
    const source = join(root, fixture.sourceDirectory);
    mkdirSync(source);
    writeFileSync(join(source, fixture.entry), fixture.main);
    writeFileSync(join(source, fixture.firstPath), fixture.firstRaw);
    writeFileSync(join(source, fixture.secondPath), JSON.stringify(fixture.second));
    writeFileSync(join(source, fixture.nextPath), fixture.next);
    return { root, source };
}

function runBundle(root)
{
    const compiler = loadBundleCompiler({ root, indexHtml: fixture.index });
    const entries = compiler.order.map(id =>
    {
        const { body } = compiler.transformModule(id, compiler.sources.get(id), join(root, id));
        return JSON.stringify(id) + fixture.moduleIdSeparator + compiler.MODULE_FN
            + fixture.moduleBodySeparator + compiler.guardScript(body) + fixture.moduleEnd;
    }).join();
    const runtime = compiler.assembleRuntime(entries, compiler.idOf(compiler.entryAbs));
    const context = {};
    vm.runInNewContext(runtime, context);
    return context.result;
}

test(fixture.title, () =>
{
    const { root } = checkout();
    const context = { result: runBundle(root) };
    assert.equal(context.result.answer, fixture.answer);
    assert.equal(context.result.first.note, fixture.first.note);
    assert.equal(Object.is(context.result.first[fixture.negativeZeroKey], -fixture.zero), true);
    assert.equal(context.result.first[fixture.hugeKey], Number.POSITIVE_INFINITY);
    assert.deepEqual([...context.result.second.values], fixture.second.values);
    assert.equal(Object.hasOwn(context.result.first, fixture.protoKey), true);
    assert.equal(Object.getPrototypeOf(context.result.first)[fixture.pollutionKey], undefined);
});

test(fixture.namedTitle, () =>
{
    const { root, source } = checkout();
    writeFileSync(join(source, fixture.entry), fixture.namedMain);
    assert.equal(runBundle(root).answer, fixture.answer);
});

test(fixture.invalidTitle, () =>
{
    const { root, source } = checkout();
    writeFileSync(join(source, fixture.firstPath), fixture.invalidJson);
    const compiler = loadBundleCompiler({ root, indexHtml: fixture.index });
    const id = compiler.order.find(path => path.endsWith(fixture.firstPath));
    assert.throws(() => compiler.transformModule(id, compiler.sources.get(id), join(root, id)),
        error => error.message.includes(fixture.invalidMessage));
});


test(fixture.negativeTitle, () =>
{
    for (const unsupported of fixture.unsupported)
    {
        const { root, source } = checkout();
        writeFileSync(join(source, fixture.entry), unsupported + fixture.following);
        const compiler = loadBundleCompiler({ root, indexHtml: fixture.index });
        const src = compiler.sources.get(fixture.moduleIdentity);
        assert.throws(() => compiler.transformModule(fixture.moduleIdentity, src,
            join(source, fixture.entry)), error =>
            error.message.includes(fixture.moduleIdentity)
                && error.message.includes(unsupported.trim())
                && !error.message.includes(fixture.following.trim()));
    }
});
