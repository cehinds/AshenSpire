import test from 'node:test';
import assert from 'node:assert/strict';
import { BoundsAtTextBox, RulesBoundHeight, RulesFontBounds, RulesFontScale, RulesLineHeight, RulesTextAlign, RulesTextBoxStyle } from '../src/ui/components/rulesTextBox.js';
import { CanJoin, JoinFlag, JoinsAlways, JoinsWhenTight, MarkJoined } from '../src/ui/components/abilityJoin.js';
import { SetCardTextWording } from '../src/model/cardTextGrammar.js';
import { balanceCardText } from '../src/model/effectConfig.js';
import { balance } from '../src/content/balance.js';
import fixture from './fixtures/rules-text-box.json' with { type: 'json' };

const [shippedTitle, centeredTitle, unreadableTitle, ruleTitle, boundsTitle, ratioTitle, boundedTitle, layoutTitle, joinTitle] = fixture.titles;

function withAlignments(settings)
{
    return {
        alignments: fixture.alignments,
        css: balance.illustratedCard.rules.textBox.css,
        spacing: balance.illustratedCard.rules.textBox.spacing,
        anchoring: balance.illustratedCard.rules.textBox.anchoring,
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

test(boundsTitle, () =>
{
    for (const entry of fixture.bounds)
    {
        const settings = { modes: fixture.modes, ...entry.settings };
        const { low, high } = RulesFontBounds(entry.card, settings);

        assert.deepEqual({ low, high }, entry.expected, entry.label);
    }
});

test(ratioTitle, () =>
{
    const settings = { modes: fixture.modes, ...fixture.ratio.settings };
    const ratios = fixture.ratio.widths.map((width) =>
    {
        const size = width * fixture.ratio.perWidth;

        return RulesFontBounds({ base: size, top: size, width }, settings).high / width;
    });

    assert.equal(ratios[0], ratios[1]);
});

test(boundedTitle, () =>
{
    const shipped = balance.illustratedCard.rules.textBox;
    const { heights, cases, atTextBox } = fixture.boundedBy;
    const panel = { clientHeight: heights.panel };
    const row = {
        face: {
            clientHeight: heights.face,
            querySelector: () => panel,
        },
    };

    for (const { by, expected } of cases)
    {
        const settings = { ...shipped, boundedBy: by };

        assert.equal(String(RulesBoundHeight(row, heights.layer, settings)), String(expected), by);
        assert.equal(BoundsAtTextBox(settings), atTextBox[by], by);
    }
});

test(layoutTitle, () =>
{
    const shipped = balance.illustratedCard.rules.textBox;
    const { lineHeight, align } = fixture.layout;

    assert.equal(RulesLineHeight(lineHeight.fallback, shipped), lineHeight.fallback);
    assert.equal(RulesLineHeight(lineHeight.fallback, { lineHeight: lineHeight.set }), lineHeight.set);
    assert.equal(RulesLineHeight(lineHeight.fallback, { lineHeight: lineHeight.blank }), lineHeight.fallback);
    assert.equal(RulesLineHeight(lineHeight.fallback, { lineHeight: lineHeight.zero }), lineHeight.fallback);
    for (const [by, expected] of Object.entries(align.cases))
    {
        const settings = { ...shipped, horizontalAlign: by };

        assert.equal(RulesTextAlign(align.fallback, settings), expected, by);
    }
});

function fakeFace(kinds)
{
    const dataset = {};

    return {
        dataset,
        querySelector: (selector) => kinds.find((kind) => selector.includes(kind)) ?? null,
    };
}

test(joinTitle, () =>
{
    const { modes, joiner, reminderScale, faces } = fixture.join;
    const wordingFor = (mode) => ({
        ...balanceCardText,
        abilityJoin: { ...balanceCardText.abilityJoin, mode, joiner },
        reminder: { ...balanceCardText.reminder, sizeScale: reminderScale },
    });

    try
    {
        for (const [mode, expected] of Object.entries(modes))
        {
            SetCardTextWording({ settings: wordingFor(mode) });

            assert.equal(JoinsWhenTight(), expected.whenTight, mode);
            assert.equal(JoinsAlways(), expected.always, mode);
        }
        SetCardTextWording({ settings: wordingFor(balanceCardText.abilityJoin.mode) });
        for (const [name, face] of Object.entries(faces))
        {
            assert.equal(CanJoin(fakeFace(face.kinds)), face.canJoin, name);
        }
        const face = fakeFace(faces.both.kinds);

        assert.equal(JoinFlag(face), undefined);
        MarkJoined(face);
        assert.equal(JoinFlag(face), balanceCardText.abilityJoin.dom.flagValue);
        const shipped = balance.illustratedCard.rules.textBox;
        const { quote } = shipped.css;
        const style = RulesTextBoxStyle(shipped);

        assert.ok(style.includes(`${quote}${joiner}${quote}`));
        assert.ok(style.includes(String(reminderScale)));
    }
    finally
    {
        SetCardTextWording({});
    }
});
