// The right-edge mark of a trait tag: a sigil, the glyph, or one chosen by the chain's stance.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { balanceCardText, nodes } from '../src/model/effectConfig.js';
import { RailMarkFor } from '../src/model/railMarks.js';

const TEXT_ENCODING = 'utf8';
const FIXTURE = JSON.parse(readFileSync(
    new URL('./fixtures/rail-marks-cases.json', import.meta.url),
    TEXT_ENCODING,
));
const STANCE_FIELD = 'value';

function cardFor(testCase)
{
    const trigger = FIXTURE[testCase.trigger];
    const triggers = trigger
        ? [structuredClone(trigger)]
        : [];
    if (trigger && testCase.stanceValue)
    {
        triggers[0].if[STANCE_FIELD] = testCase.stanceValue;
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
