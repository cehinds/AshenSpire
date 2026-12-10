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
import templateConfig from '../tools/score-studio/studio/triggerRuleTemplates.json' with { type: 'json' };
import { SaveAttributeStudioConfig } from '../tools/attribute-migrate.mjs';

function withRoot(run)
{
    const root = mkdtempSync(join(tmpdir(), 'templates-'));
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

test('the list is written to its file and nothing is rebuilt', () =>
{
    withRoot(root =>
    {
        const list = {
            ...templateConfig,
            [templateConfig.listKey]: [
                {
                    id: '1',
                    label: 'One',
                    text: 'x',
                },
            ],
        };
        const result = SaveAttributeStudioConfig(root, { [templateConfig.payloadKey]: list });
        assert.deepEqual(result.written, [templateConfig.file]);
        assert.deepEqual(result.rebuilt, []);
        const saved = JSON.parse(readFileSync(join(root, templateConfig.file), 'utf8'));
        assert.equal(saved[templateConfig.listKey][0].label, 'One');
    });
});

test('a list that is not { id, label, text } entries is refused', () =>
{
    withRoot(root =>
    {
        assert.throws(() => SaveAttributeStudioConfig(root, {
            [templateConfig.payloadKey]: { [templateConfig.listKey]: [{ id: 1 }] },
        }));
    });
});
