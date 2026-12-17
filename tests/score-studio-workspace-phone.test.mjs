// The workspace phone layout (docs/design/studio-mockup-port.md, task 4.4): its rules are config,
// the old 900px narrow mode is off on the workspace page, and the mockup's media rule matches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import responsive from '../tools/score-studio/studio/workspace/config/responsive.json' with { type: 'json' };
import { PhoneLayoutCss } from '../tools/score-studio/studio/workspace/responsive/phoneLayout.js';

const RESPONSIVE_CSS = fileURLToPath(
    new URL('../tools/score-studio/studio/workspace/css/95-responsive.css', import.meta.url),
);
const ENV_SOURCE = fileURLToPath(
    new URL('../tools/score-studio/studio/studioEnv.js', import.meta.url),
);

test('the phone breakpoint is the mockup media rule', () =>
{
    const css = readFileSync(RESPONSIVE_CSS, 'utf8');
    assert.ok(css.includes(`@media (max-width: ${responsive.phoneMaxWidthPx}px)`));
});

test('the phone css is one media block holding every configured rule', () =>
{
    const css = PhoneLayoutCss();
    assert.ok(css.startsWith(`@media (max-width: ${responsive.phoneMaxWidthPx}px) {`));
    responsive.rules.forEach((rule) =>
    {
        assert.ok(css.includes(rule.selector));
        rule.declarations.forEach((declaration) => assert.ok(css.includes(declaration)));
    });
});

test('the old narrow layout is off while the workspace frame is on the page', () =>
{
    const source = readFileSync(ENV_SOURCE, 'utf8');
    assert.match(source, /if \(IsWorkspaceOn\(\)\)\s*\{\s*return false;/);
});
