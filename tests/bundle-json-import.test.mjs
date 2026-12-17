import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { loadBundleCompiler } from './helpers/production-bundle.mjs';
import cases from './fixtures/bundle-json-import.json' with { type: 'json' };

// tools/bundle.mjs bundles `import x from './y.json' with { type: 'json' }` as a module
// whose default export is the parsed JSON, and refuses a JSON file that does not parse.

const { token, entry } = cases;
const JSON_FILE = cases.jsonFile;

function fill(template, values)
{
  return Object.entries(values).reduce(
    (text, [key, value]) => text.replaceAll(token.open + key + token.close, value),
    template,
  );
}

function fixture(files)
{
  const root = mkdtempSync(join(tmpdir(), cases.tempPrefix));
  mkdirSync(join(root, cases.sourceFolder));
  for (const [name, text] of Object.entries(files))
  {
    writeFileSync(join(root, cases.sourceFolder, name), text);
  }
  return root;
}

function bundleAndRun(root)
{
  const compiler = loadBundleCompiler({ root, indexHtml: cases.indexHtml });
  const entries = compiler.order.map((id) =>
  {
    const { body } = compiler.transformModule(id, compiler.sources.get(id), join(root, id));
    return JSON.stringify(id) + entry.separator + compiler.MODULE_FN + entry.afterId
      + compiler.guardScript(body) + entry.closing;
  }).join(entry.joiner);
  const context = { seen: null };
  vm.runInNewContext(compiler.assembleRuntime(entries, compiler.idOf(compiler.entryAbs)), context);
  return { context, order: compiler.order };
}

function removeFixture(root)
{
  rmSync(root, { recursive: true, force: true });
}

for (const keyword of cases.attributeKeywords)
{
  test(fill(cases.attribute.title, { keyword }), () =>
  {
    const root = fixture({
      [cases.mainFile]: fill(cases.attribute.main, { json: JSON_FILE, keyword }),
      [JSON_FILE]: JSON.stringify(cases.payload, null, cases.jsonIndent),
    });
    try
    {
      const { context, order } = bundleAndRun(root);
      assert.ok(order.includes(cases.attribute.idPrefix + JSON_FILE), cases.attribute.inGraph);
      assert.deepEqual(JSON.parse(JSON.stringify(context.seen)), cases.payload);
    }
    finally
    {
      removeFixture(root);
    }
  });
}

test(cases.broken.title, () =>
{
  const root = fixture({
    [cases.mainFile]: fill(cases.broken.main, { json: JSON_FILE }),
    [JSON_FILE]: cases.broken.json,
  });
  try
  {
    const message = new RegExp(fill(cases.broken.error, { json: JSON_FILE }));
    assert.throws(() => bundleAndRun(root), message);
  }
  finally
  {
    removeFixture(root);
  }
});

test(cases.reExport.title, () =>
{
  const root = fixture(cases.reExport.files);
  try
  {
    const { context } = bundleAndRun(root);
    assert.deepEqual([...context.seen], cases.reExport.expected);
  }
  finally
  {
    removeFixture(root);
  }
});

test(cases.fidelity.title, () =>
{
  const root = fixture(cases.fidelity.files);
  try
  {
    const { context } = bundleAndRun(root);
    assert.equal(context.seen.answer, cases.fidelity.expectedAnswer);
    assert.equal(context.seen.first.note, cases.fidelity.expectedNote);
    assert.equal(
      Object.is(context.seen.first[cases.fidelity.negativeZeroKey], -cases.fidelity.zero),
      true,
    );
    assert.equal(context.seen.first[cases.fidelity.hugeKey], Number.POSITIVE_INFINITY);
    assert.deepEqual([...context.seen.second.values], cases.fidelity.expectedValues);
    assert.equal(Object.hasOwn(context.seen.first, cases.fidelity.protoKey), true);
    assert.equal(
      Object.getPrototypeOf(context.seen.first)[cases.fidelity.pollutionKey],
      undefined,
    );
  }
  finally
  {
    removeFixture(root);
  }
});

test(cases.commentBraces.title, () =>
{
  const root = fixture(cases.commentBraces.files);
  try
  {
    const { context } = bundleAndRun(root);
    assert.equal(context.seen.answer, cases.commentBraces.expectedAnswer);
  }
  finally
  {
    removeFixture(root);
  }
});
