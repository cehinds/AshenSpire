import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sfx, ConnectSfxSink } from '../src/ui/sfx.js';
import cases from './fixtures/sfx-connect-sink.json' with { type: 'json' };

const { titles } = cases;

test(titles.route, () =>
{
    const heard = [];
    const before = sfx.sink;
    ConnectSfxSink({ sfx: (cueId, options) => heard.push({ cueId, options }) });
    sfx.play(cases.cue, cases.options);
    sfx.sink = before;
    assert.deepEqual(heard, [{ cueId: cases.cue, options: cases.options }]);
});

test(titles.users, () =>
{
    for (const file of cases.userFiles)
    {
        const source = readFileSync(resolve(import.meta.dirname, cases.root, file), cases.encoding);
        assert.ok(source.includes(cases.call), file);
    }
});
