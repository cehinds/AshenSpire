import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const KIT_CSS = '../styles/kit.css';
const UI_CSS = '../styles/ui.css';
const RULES = [
    {
        file: UI_CSS,
        label: 'armament row body lays the name and actions out on one wrapping line',
        pattern: /\.armament-compact-body, \.armament-vacant-row\.is-empty\)\s*\{\s*display: flex;\s*flex-wrap: wrap;/,
    },
    {
        file: UI_CSS,
        label: 'Replace and Unequip sit beside the name, not under it',
        pattern: /\.armament-compact-row \.armament-position-actions\s*\{\s*flex: 0 1 auto;[\s\S]{0,80}padding-top: 0;/,
    },
    {
        file: UI_CSS,
        label: 'the action group can shrink, so a long refusal wraps instead of overflowing the row',
        pattern: /\.armament-compact-row \.armament-position-actions\s*\{\s*flex: 0 1 auto;\s*min-width: 0;\s*max-width: 100%;/,
    },
    {
        file: KIT_CSS,
        label: 'a hidden portrait takes its column with it',
        pattern: /\.armoury-character:has\(> \.armoury-sprite-pane\[hidden\]\)\s*\{\s*grid-template-columns: minmax\(0, 1fr\);\s*grid-template-rows: auto;/,
    },
    {
        file: KIT_CSS,
        label: 'Character and Armoury list tabs size to their content',
        pattern: /\.armoury\[data-size='xl'\]:is\(\[data-pane='character'\], \[data-page='rack'\]\)\s*\{\s*height: auto;/,
    },
];

const PANE_CLASS = 'armoury-sprite-pane';
const DISPLAY_NONE = 'none';
const HIDDEN_ATTRIBUTE = '[hidden]';
const BLOCK_PATTERN = /([^{}]+)\{([^{}]*)\}/g;
const DISPLAY_PATTERN = /(?:^|;)\s*display\s*:\s*([\w-]+)/;
const CLASS_LIKE_PATTERN = /\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g;
const ID_PATTERN = /#[\w-]+/g;

function readText(relativePath)
{
    return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

function subjectOf(selector)
{
    const compounds = selector.trim().split(/\s*[\s>+~]\s*/);
    return compounds.at(-1);
}

function specificityOf(selector)
{
    const ids = (selector.match(ID_PATTERN) || []).length;
    const classes = (selector.match(CLASS_LIKE_PATTERN) || []).length;
    return [ids, classes];
}

// Rules whose subject is the portrait pane itself, in source order, with their display value.
function paneDisplayRules(css)
{
    const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [];
    for (const [, selectorList, body] of source.matchAll(BLOCK_PATTERN))
    {
        const display = body.match(DISPLAY_PATTERN)?.[1];
        if (!display)
        {
            continue;
        }
        for (const selector of selectorList.split(','))
        {
            const subject = subjectOf(selector);
            if (!subject.includes(`.${PANE_CLASS}`) || selector.includes(':has('))
            {
                continue;
            }
            rules.push({
                selector: selector.trim(),
                display,
                hidden: subject.includes(HIDDEN_ATTRIBUTE),
                specificity: specificityOf(selector),
                index: rules.length,
            });
        }
    }
    return rules;
}

function compareSpecificity(first, second)
{
    for (let position = 0; position < first.specificity.length; position += 1)
    {
        const difference = first.specificity[position] - second.specificity[position];
        if (difference !== 0)
        {
            return difference;
        }
    }
    return first.index - second.index;
}

for (const rule of RULES)
{
    test(rule.label, () =>
    {
        assert.match(readText(rule.file), rule.pattern);
    });
}

// Every rule that gives the portrait pane a display must be beaten by a [hidden] rule.
test('a hidden portrait pane is never shown by a stronger display rule', () =>
{
    const rules = paneDisplayRules(readText(KIT_CSS));
    const hiders = rules.filter((rule) => rule.hidden && rule.display === DISPLAY_NONE);
    const showers = rules.filter((rule) => !rule.hidden && rule.display !== DISPLAY_NONE);
    assert.ok(showers.length > 0, 'expected the pane to have a display rule');
    for (const shower of showers)
    {
        const beaten = hiders.some((hider) => compareSpecificity(hider, shower) >= 0);
        assert.ok(beaten, `${shower.selector} shows a hidden portrait pane`);
    }
});
