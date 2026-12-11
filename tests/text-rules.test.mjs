import test from 'node:test';
import assert from 'node:assert/strict';
import { ApplyTextRules, ResolveTextRule } from '../src/ui/components/textRules.js';
import { balance } from '../src/content/balance.js';
import fixture from './fixtures/text-rules.json' with { type: 'json' };

const shipped = balance.illustratedCard.textRules;
const [keywordTitle, sizeTitle, precedenceTitle, untickTitle, legacyTitle, restoreTitle] = fixture.titles;
const NO_WORDING = {};

function rulesWith(rules, global = fixture.global)
{
    return {
        ...shipped,
        global,
        rules,
    };
}

function fieldsOf(rules, section, cardType = '', wording = NO_WORDING)
{
    return ResolveTextRule(section, cardType, rulesWith(rules), wording);
}

// A card face stand-in: each section's selector finds one element with a plain style object.
function fakeFace(textRules, cardType)
{
    const elements = Object.fromEntries(textRules.sections.map((section) =>
    {
        return [section.selector, { style: {} }];
    }));

    return {
        elements,
        dataset: { cardType },
        querySelectorAll: (selector) => [elements[selector]],
    };
}

function stylesOf(rules, sectionId, wording = NO_WORDING)
{
    const textRules = rulesWith(rules);
    const face = fakeFace(textRules, '');
    const section = textRules.sections.find((entry) => entry.id === sectionId);

    ApplyTextRules(face, textRules, wording);

    return face.elements[section.selector].style;
}

test(keywordTitle, () =>
{
    const { rules, section, styles } = fixture.keyword;
    const written = stylesOf(rules, section);

    for (const [name, value] of Object.entries(styles))
    {
        assert.equal(written[name], value, name);
    }
});

test(sizeTitle, () =>
{
    const { rules, ability, reminder, titleUnscaled } = fixture.sizes;

    for (const [section, styles] of [['ability', ability], ['reminder', reminder]])
    {
        const written = stylesOf(rules, section);

        for (const [name, value] of Object.entries(styles))
        {
            assert.equal(written[name], value, `${section} ${name}`);
        }
    }
    const title = stylesOf([titleUnscaled.rule], titleUnscaled.section);

    assert.ok(!title.fontSize);
});

test(precedenceTitle, () =>
{
    const { rules, attack, skill, ability, title } = fixture.precedence;
    const pick = (section, cardType, fields) => Object.fromEntries(
        Object.keys(fields).map((name) => [name, fieldsOf(rules, section, cardType)[name]]),
    );

    assert.deepEqual(pick('keyword', 'attack', attack), attack);
    assert.deepEqual(pick('keyword', 'skill', skill), skill);
    assert.deepEqual(pick('ability', 'attack', ability), ability);
    assert.deepEqual(pick('title', 'attack', title), title);
});

test(untickTitle, () =>
{
    const { ticked, unticked, section, ticked600, fallback } = fixture.unticked;

    assert.equal(fieldsOf(ticked, section).fontWeight, ticked600);
    assert.equal(fieldsOf(unticked, section).fontWeight, fallback);
});

test(legacyTitle, () =>
{
    const { wording, keyword, reminder, rules, reminderOverridden } = fixture.legacy;
    const own = fieldsOf([], 'keyword', '', wording);
    const note = fieldsOf([], 'reminder', '', wording);
    const beaten = fieldsOf(rules, 'reminder', '', wording);

    assert.equal(own.fontWeight, keyword.fontWeight);
    assert.equal(note.italic, reminder.italic);
    assert.equal(note.sizeScale, reminder.sizeScale);
    assert.equal(beaten.italic, reminderOverridden.italic);
    assert.equal(beaten.sizeScale, reminderOverridden.sizeScale);
});

test(restoreTitle, () =>
{
    const { preset, rule, section, ruled } = fixture.restore;
    const withRule = rulesWith([rule]);
    const without = rulesWith([]);
    const face = fakeFace(withRule, '');
    const holder = face.elements[withRule.sections.find((entry) => entry.id === section).selector];

    Object.assign(holder.style, preset);
    ApplyTextRules(face, withRule, NO_WORDING);
    for (const [name, value] of Object.entries(ruled))
    {
        assert.equal(holder.style[name], value, name);
    }
    ApplyTextRules(face, without, NO_WORDING);
    for (const [name, value] of Object.entries(preset))
    {
        assert.equal(holder.style[name], value, name);
    }
});
