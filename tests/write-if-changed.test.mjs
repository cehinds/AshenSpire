// A build that changes nothing writes nothing, so serve's watcher never loops on its own output.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WriteIfChanged } from '../tools/lib/writeIfChanged.mjs';

const FIRST_TEXT = '{ "a": 1 }\n';
const SECOND_TEXT = '{ "a": 2 }\n';

test('the writer writes new text and skips the same text, leaving the mtime alone', (context) =>
{
    const folder = mkdtempSync(join(tmpdir(), 'ashen-write-if-changed-'));
    context.after(() =>
    {
        rmSync(folder, {
            recursive: true,
            force: true,
        });
    });
    const target = join(folder, 'nested', 'out.json');
    assert.equal(WriteIfChanged(target, FIRST_TEXT), true);
    const writtenAt = statSync(target).mtimeMs;
    assert.equal(WriteIfChanged(target, FIRST_TEXT), false);
    assert.equal(statSync(target).mtimeMs, writtenAt);
    assert.equal(WriteIfChanged(target, SECOND_TEXT), true);
    assert.equal(readFileSync(target, 'utf8'), SECOND_TEXT);
});
