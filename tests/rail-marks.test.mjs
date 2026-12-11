// The right-edge mark of a trait tag: a sigil, the glyph, or one chosen by the chain's stance.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { balanceCardText, nodes } from '../src/model/effectConfig.js';
import { RailMarkFor } from '../src/model/railMarks.js';
import { cardSideTags } from '../src/ui/components/cardTagSymbols.js';
import { CardTagRailHtml } from '../src/ui/components/cardIconRail.js';
import FIXTURE from './fixtures/rail-marks-cases.json' with { type: 'json' };

function cardFor(testCase)
{
    const trigger = FIXTURE[testCase.trigger];
    const triggers = trigger
        ? [structuredClone(trigger)]
        : [];
    if (trigger && testCase.stanceValue)
    {
        triggers[0].if[FIXTURE.stanceField] = testCase.stanceValue;
    }
    return {
        tags: [FIXTURE.tagId],
        triggers,
    };
}

// Runs `run` with the chain tag's mark and stance map set for one case, then restores both.
function withMarks(testCase, run)
{
    const node = nodes.find((candidate) => candidate.id === FIXTURE.tagId);
    const rule = balanceCardText.foldTags[FIXTURE.tagId];
    const savedMark = node.railSigil;
    const savedSigils = rule.railSigils;
    node.railSigil = testCase.tagMark;
    rule.railSigils = testCase.noSigils
        ? undefined
        : structuredClone(FIXTURE.railSigils);
    try
    {
        return run();
    }
    finally
    {
        node.railSigil = savedMark;
        rule.railSigils = savedSigils;
    }
}

for (const testCase of FIXTURE.cases)
{
    test(testCase.title, () =>
    {
        const mark = withMarks(
            testCase,
            () => RailMarkFor(cardFor(testCase), FIXTURE.tagId),
        );
        assert.deepEqual(mark, testCase.expected);
    });
}

test(FIXTURE.railTitle, () =>
{
    const [testCase] = FIXTURE.cases;
    const model = {
        tags: [
            {
                id: FIXTURE.tagId,
                label: FIXTURE.label,
                blurb: FIXTURE.blurb,
            },
        ],
    };
    const html = withMarks(testCase, () =>
    {
        const tags = cardSideTags(model, cardFor(testCase));
        return CardTagRailHtml(tags);
    });
    for (const part of FIXTURE.expectedHtml)
    {
        assert.ok(html.includes(part), part);
    }
});
