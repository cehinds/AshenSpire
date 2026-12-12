import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { loadBundleCompiler } from './helpers/production-bundle.mjs';

// tools/bundle.mjs bundles `import x from './y.json' with { type: 'json' }` as a module
// whose default export is the parsed JSON, and refuses a JSON file that does not parse.

const INDEX = '<script type="module" src="src/main.js"></script>';
const JSON_FILE = 'data.json';
const PAYLOAD = { answer: 42, list: ['a', 'b'] };

function fixture(files)
{
  const root = mkdtempSync(join(tmpdir(), 'ashen-jsonimport-'));
  mkdirSync(join(root, 'src'));
  for (const [name, text] of Object.entries(files))
  {
    writeFileSync(join(root, 'src', name), text);
  }
  return root;
}

function bundleAndRun(root)
{
  const compiler = loadBundleCompiler({ root, indexHtml: INDEX });
  const entries = compiler.order.map((id) =>
  {
    const { body } = compiler.transformModule(id, compiler.sources.get(id), join(root, id));
    return `${JSON.stringify(id)}: ${compiler.MODULE_FN}\n${compiler.guardScript(body)}\n}`;
  }).join(',\n');
  const context = { seen: null };
  vm.runInNewContext(compiler.assembleRuntime(entries, compiler.idOf(compiler.entryAbs)), context);
  return { context, order: compiler.order };
}

for (const keyword of ['with', 'assert'])
{
  test(`a JSON import using ${keyword} binds the parsed data as default`, () =>
  {
    const root = fixture({
      'main.js': `import data from './${JSON_FILE}' ${keyword} { type: 'json' };\n`
        + 'globalThis.seen = data;\n',
      [JSON_FILE]: JSON.stringify(PAYLOAD, null, 2),
    });
    try
    {
      const { context, order } = bundleAndRun(root);
      assert.ok(order.includes(`src/${JSON_FILE}`), 'the JSON file joins the module graph');
      assert.deepEqual(JSON.parse(JSON.stringify(context.seen)), PAYLOAD);
    }
    finally
    {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test('a JSON file that does not parse fails the build, naming the file', () =>
{
  const root = fixture({
    'main.js': `import data from './${JSON_FILE}' with { type: 'json' };\n`,
    [JSON_FILE]: '{ "broken": ',
  });
  try
  {
    assert.throws(() => bundleAndRun(root), new RegExp(`invalid JSON in src/${JSON_FILE}`));
  }
  finally
  {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a one-line re-export binds and exports each name, renamed or not', () =>
{
  const root = fixture({
    'main.js': "import { plain, renamed } from './barrel.js';\n"
      + 'globalThis.seen = [plain, renamed];\n',
    'barrel.js': "export { first as renamed, plain } from './source.js';\n",
    'source.js': "export const first = 1;\nexport const plain = 2;\n",
  });
  try
  {
    const { context } = bundleAndRun(root);
    assert.deepEqual([...context.seen], [2, 1]);
  }
  finally
  {
    rmSync(root, { recursive: true, force: true });
  }
});
