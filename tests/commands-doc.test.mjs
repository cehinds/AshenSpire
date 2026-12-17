// tests/commands-doc.test.mjs - the generated command reference (tools/commands-doc.mjs).
// The schemas and expected cells are data in tests/fixtures/commands-doc.json.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fixture from './fixtures/commands-doc.json' with { type: 'json' };
import docConfig from '../tools/commands-doc/commandsDocConfig.json' with { type: 'json' };
import { ParamsSummary, RenderCommandsDoc } from '../tools/commands-doc/renderCommandsDoc.js';

const NAME = fixture.testName;
const ROOT = join(
    dirname(fileURLToPath(import.meta.url)),
    fixture.repoRootFromTests,
);

function readText(path)
{
    return readFileSync(join(ROOT, path), docConfig.encoding);
}

test(NAME.summaries, () =>
{
    for (const example of fixture.summaries)
    {
        assert.equal(ParamsSummary(example.schema), example.summary);
    }
});

test(NAME.pipes, () =>
{
    const rendered = RenderCommandsDoc([fixture.pipeRegistry]);

    assert.ok(rendered.includes(fixture.escapedDescription));
});

test(NAME.current, () =>
{
    const sources = docConfig.registries.map((path) =>
    {
        return {
            path,
            registry: JSON.parse(readText(path)),
        };
    });

    assert.equal(
        readText(docConfig.output).replaceAll(docConfig.carriageReturn, ''),
        RenderCommandsDoc(sources),
    );
});
