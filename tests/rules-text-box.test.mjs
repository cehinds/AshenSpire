import test from 'node:test';
import assert from 'node:assert/strict';
import { RulesFontScale, RulesTextBoxStyle } from '../src/ui/components/rulesTextBox.js';
import { balanceCardText } from '../src/model/effectConfig.js';
import { balance } from '../src/content/balance.js';
import fixture from './fixtures/rules-text-box.json' with { type: 'json' };

const [shippedTitle, centeredTitle, unreadableTitle, ruleTitle] = fixture.titles;

function withAlignments(settings)
{
    return {
        alignments: fixture.alignments,
        css: balance.illustratedCard.rules.textBox.css,
        ...settings,
    };
}

test(shippedTitle, () =>
{
    const shipped = balance.illustratedCard.rules.textBox;

    assert.equal(RulesTextBoxStyle(shipped), fixture.shipped.style);
    assert.equal(RulesFontScale(shipped), fixture.shipped.scale);
});

test(centeredTitle, () =>
{
    const settings = withAlignments(fixture.centered.settings);

    assert.equal(RulesTextBoxStyle(settings), fixture.centered.style);
    assert.equal(RulesFontScale(settings), fixture.centered.scale);
});

test(unreadableTitle, () =>
{
    const settings = withAlignments(fixture.unreadable.settings);

    assert.equal(RulesTextBoxStyle(settings), fixture.unreadable.style);
    assert.equal(RulesFontScale(settings), fixture.unreadable.scale);
});

test(ruleTitle, () =>
{
    const shipped = balance.illustratedCard.rules.textBox;
    const { faceStyle } = balanceCardText;

    for (const entry of Object.values(fixture.rule))
    {
        assert.equal(RulesTextBoxStyle(shipped, faceStyle, entry.settings), entry.style);
    }
});
