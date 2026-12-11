import test from 'node:test';
import assert from 'node:assert/strict';
import { AnchorPlacement } from '../src/ui/components/rulesAnchor.js';
import {
    RulesFaceAttributes,
    RulesBoundHeight,
    RulesTextBoxStyle,
} from '../src/ui/components/rulesTextBox.js';
import { balance } from '../src/content/balance.js';
import fixture from './fixtures/rules-anchor.json' with { type: 'json' };

const shipped = balance.illustratedCard.rules.textBox;
const whole = balance.illustratedCard.clips.percentScale;
const [centreTitle, percentTitle, unsetTitle, fitTitle] = fixture.titles;
const NOTHING = '';

function anchored(anchor, at, extra = {})
{
    return {
        ...shipped,
        anchor,
        anchorAt: at,
        ...extra,
    };
}

function checkAxes(cases)
{
    for (const entry of cases)
    {
        const placement = AnchorPlacement(anchored(entry.anchor, entry.at), whole);

        for (const axis of shipped.anchoring.axes)
        {
            assert.deepEqual(placement[axis], entry[axis] ?? null, JSON.stringify(entry));
        }
    }
}

test(centreTitle, () => checkAxes(fixture.centre));

test(percentTitle, () => checkAxes(fixture.percent));

test(unsetTitle, () =>
{
    const plain = RulesTextBoxStyle(shipped);

    assert.equal(RulesFaceAttributes(undefined, shipped), NOTHING);
    for (const { anchor, at } of fixture.unset)
    {
        const settings = anchored(anchor, at);

        assert.deepEqual(AnchorPlacement(settings, whole), { x: null, y: null });
        assert.equal(RulesFaceAttributes(undefined, settings), NOTHING);
        assert.equal(RulesTextBoxStyle(settings), plain);
    }
});

test(fitTitle, () =>
{
    const { boxHeight, faceHeight, anchor, at, heights } = fixture.fit;
    const row = {
        face: {
            clientHeight: faceHeight,
            querySelector: () => null,
        },
    };
    const textBox = anchored(anchor, at, { boundedBy: 'textBox' });
    const card = anchored(anchor, at, { boundedBy: 'card' });

    assert.equal(RulesBoundHeight(row, boxHeight, textBox), heights.textBox);
    assert.equal(RulesBoundHeight(row, boxHeight, card), heights.card);
    assert.equal(RulesBoundHeight(row, boxHeight, shipped), boxHeight);
});
