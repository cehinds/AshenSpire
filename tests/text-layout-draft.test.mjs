import test from 'node:test';
import assert from 'node:assert/strict';
import { ApplyCardTextBox } from '../tools/score-studio/studio/cardTextBoxApply.js';
import art from '../games/ashenspire/content/settings/art.json' with { type: 'json' };
import debugConfig from '../src/dev/studioDebugConfig.json' with { type: 'json' };
import fixture from './fixtures/text-layout-draft.json' with { type: 'json' };

const [loadTitle, absentTitle, effectTitle, playtestTitle] = fixture.titles;
const { textRules } = art.balanceIllustratedCard;

function recorder()
{
    const seen = {};

    return {
        seen,
        setTextBox: (value) =>
        {
            seen.textBox = value;
        },
        setTextRules: (value) =>
        {
            seen.textRules = value;
        },
    };
}

test(loadTitle, () =>
{
    const setters = recorder();
    const texts = new Map([[fixture.file, JSON.stringify(fixture.draft)]]);

    assert.equal(ApplyCardTextBox(texts, setters), true);
    assert.deepEqual(setters.seen.textBox, fixture.draft.rules.textBox);
    assert.deepEqual(setters.seen.textRules, fixture.draft.textRules);
});

test(absentTitle, () =>
{
    const setters = recorder();
    const texts = new Map([[fixture.otherFile, fixture.otherText]]);

    assert.equal(ApplyCardTextBox(texts, setters), false);
    assert.deepEqual(setters.seen, {});
});

test(effectTitle, () =>
{
    const section = textRules.sections.find((entry) => entry.id === fixture.abilitySection);

    for (const kind of fixture.faceKinds)
    {
        const excluded = section.selector.includes(
            fixture.notTemplate.replace(fixture.kindToken, kind),
        );
        assert.equal(excluded, fixture.excludedKinds.includes(kind), kind);
    }
});

test(playtestTitle, () =>
{
    const appliers = debugConfig.appliers[fixture.playtestSection];

    assert.ok(appliers.some((entry) => entry.apply === fixture.playtestApply));
});
