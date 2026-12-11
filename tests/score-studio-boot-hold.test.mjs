// The loading hold covers a cold start: nothing of the stock game shows before the project is in.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import fixture from './fixtures/score-studio-boot-hold.json' with { type: 'json' };

test(fixture.title, () =>
{
    const css = readFileSync(new URL(`${fixture.parent}${fixture.css}`, import.meta.url), fixture.encoding);
    const rule = css.slice(css.indexOf(fixture.notReady));
    assert.ok(rule.startsWith(fixture.notReady));
    const block = rule.slice(0, rule.indexOf(fixture.blockEnd));
    fixture.held.forEach((selector) => assert.ok(block.includes(selector), selector));
    assert.ok(block.includes(fixture.hiding));
});
