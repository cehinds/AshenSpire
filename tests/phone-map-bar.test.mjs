import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MAP_CSS_URL = new URL('../styles/map.css', import.meta.url);
const COMMENT_PATTERN = /\/\*[\s\S]*?\*\//g;
const RULE_PATTERN = /([^{}]+)\{([^{}]*)\}/g;
const TRAY_ROW_SELECTOR = /\.map-tray-row\s*$/;
const ENTER_SELECTOR = '.map-tray-pair > .map-enter';
const HIDDEN_DISPLAY = /(^|;)\s*display\s*:\s*none\b/;
const WRAPPING_WHITE_SPACE = /(^|;)\s*white-space\s*:\s*normal\b/;
const GROWING_FLEX = /(^|;)\s*flex\s*:\s*1\s+1\b/;

// Each rule's selector list split per selector, with its declaration block.
function readMapRules()
{
    const source = readFileSync(fileURLToPath(MAP_CSS_URL), 'utf8').replace(COMMENT_PATTERN, '');
    const rules = [];
    for (const match of source.matchAll(RULE_PATTERN))
    {
        const selectors = match[1].split(',').map((selector) =>
        {
            return selector.trim();
        });
        rules.push({
            selectors,
            body: match[2],
        });
    }
    return rules;
}

test('no map.css rule hides the map bottom bar row', () =>
{
    const hiding = readMapRules().filter((rule) =>
    {
        const targetsRow = rule.selectors.some((selector) =>
        {
            return TRAY_ROW_SELECTOR.test(selector);
        });
        return targetsRow && HIDDEN_DISPLAY.test(rule.body);
    });
    assert.deepEqual(
        hiding.map((rule) =>
        {
            return rule.selectors.join(', ');
        }),
        [],
        'a phone must keep Deck, Equipment, Stats and Menu on the map',
    );
});

test('the map Enter button grows and wraps a long node name', () =>
{
    const enterRules = readMapRules().filter((rule) =>
    {
        return rule.selectors.includes(ENTER_SELECTOR);
    });
    assert.ok(enterRules.length > 0, `${ENTER_SELECTOR} has a rule in map.css`);
    const body = enterRules.map((rule) =>
    {
        return rule.body;
    }).join(';');
    assert.match(body, WRAPPING_WHITE_SPACE, 'Enter wraps instead of an ellipsis');
    assert.match(body, GROWING_FLEX, 'Enter takes the width left beside Back');
});
