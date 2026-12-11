import test from 'node:test';
import assert from 'node:assert/strict';
import { ApplyTextRules, ResolveTextRule } from '../src/ui/components/textRules.js';
import { balance } from '../src/content/balance.js';
import fixture from './fixtures/text-rules.json' with { type: 'json' };

const shipped = balance.illustratedCard.textRules;
const [keywordTitle, sizeTitle, precedenceTitle, untickTitle, legacyTitle, restoreTitle] = fixture.titles;
const { names } = fixture;
const NO_WORDING = {};

function rulesWith(rules, global = fixture.global)
{
    return {
        ...shipped,
        global,
        rules,
    };
}

function fieldsOf(rules, section, cardType = names.noType, wording = NO_WORDING)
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

function holderOf(face, textRules, sectionId)
{
    const section = textRules.sections.find((entry) => entry.id === sectionId);

    return face.elements[section.selector];
}

function stylesOf(rules, sectionId, wording = NO_WORDING)
{
    const textRules = rulesWith(rules);
    const face = fakeFace(textRules, names.noType);

    ApplyTextRules(face, textRules, wording);

    return holderOf(face, textRules, sectionId).style;
}

function expectStyles(written, styles, label)
{
    for (const [name, value] of Object.entries(styles))
    {
        assert.equal(written[name], value, [label, name].join(fixture.separator));
    }
}

test(keywordTitle, () =>
{
    const { rules, section, styles } = fixture.keyword;

    expectStyles(stylesOf(rules, section), styles, section);
});

test(sizeTitle, () =>
{
    const { rules, ability, reminder, titleUnscaled } = fixture.sizes;

    expectStyles(stylesOf(rules, names.ability), ability, names.ability);
    expectStyles(stylesOf(rules, names.reminder), reminder, names.reminder);
    assert.ok(!stylesOf([titleUnscaled.rule], titleUnscaled.section).fontSize);
});

test(precedenceTitle, () =>
{
    const { rules, attack, skill, ability, title } = fixture.precedence;
    const pick = (section, cardType, expected) => Object.fromEntries(
        Object.keys(expected).map((name) => [name, fieldsOf(rules, section, cardType)[name]]),
    );

    assert.deepEqual(pick(names.keyword, names.attack, attack), attack);
    assert.deepEqual(pick(names.keyword, names.skill, skill), skill);
    assert.deepEqual(pick(names.ability, names.attack, ability), ability);
    assert.deepEqual(pick(names.title, names.attack, title), title);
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
    const own = fieldsOf([], names.keyword, names.noType, wording);
    const note = fieldsOf([], names.reminder, names.noType, wording);
    const beaten = fieldsOf(rules, names.reminder, names.noType, wording);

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
    const face = fakeFace(withRule, names.noType);
    const holder = holderOf(face, withRule, section);

    Object.assign(holder.style, preset);
    ApplyTextRules(face, withRule, NO_WORDING);
    expectStyles(holder.style, ruled, section);
    ApplyTextRules(face, rulesWith([]), NO_WORDING);
    expectStyles(holder.style, preset, section);
});
