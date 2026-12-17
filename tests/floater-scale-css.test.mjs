import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import cases from './fixtures/floater-scale-css.json' with { type: 'json' };

const css = readFileSync(resolve(import.meta.dirname, cases.root, cases.stylesheet), cases.encoding);

test(cases.title, () =>
{
    assert.match(css, new RegExp(cases.baseSize), cases.baseMessage);
    const pop = css.match(new RegExp(cases.popKeyframes))?.[0] ?? '';
    assert.ok(pop.length > 0);
    assert.ok(!pop.includes(cases.scaleVar), cases.popMessage);
});
