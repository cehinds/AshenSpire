// The template list saves through the attributes config save: the list lands in its own file,
// a malformed list is refused, and saving only the list rebuilds nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import {
    dirname,
    join,
} from 'node:path';
import fixture from './fixtures/trigger-studio/templates.json' with { type: 'json' };
import templateConfig from '../tools/score-studio/studio/triggerRuleTemplates.json' with { type: 'json' };
import { SaveAttributeStudioConfig } from '../tools/attribute-migrate.mjs';

function withRoot(run)
{
    const root = mkdtempSync(join(tmpdir(), fixture.written.tempPrefix));
    mkdirSync(dirname(join(root, templateConfig.file)), { recursive: true });
    try
    {
        run(root);
    }
    finally
    {
        rmSync(root, {
            recursive: true,
            force: true,
        });
    }
}

test(fixture.titles.written, () =>
{
    withRoot(root =>
    {
        const list = {
            ...templateConfig,
            [templateConfig.listKey]: fixture.written.list,
        };
        const result = SaveAttributeStudioConfig(root, { [templateConfig.payloadKey]: list });
        assert.deepEqual(result.written, [templateConfig.file]);
        assert.deepEqual(result.rebuilt, []);
        const saved = JSON.parse(readFileSync(join(root, templateConfig.file), fixture.written.encoding));
        assert.deepEqual(saved[templateConfig.listKey], fixture.written.list);
    });
});

test(fixture.titles.refused, () =>
{
    withRoot(root =>
    {
        assert.throws(() => SaveAttributeStudioConfig(root, {
            [templateConfig.payloadKey]: { [templateConfig.listKey]: fixture.refused.list },
        }));
    });
});
