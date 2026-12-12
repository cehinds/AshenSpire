// A trait tag's Footer mark: the sigil it draws before (or after) the category's own mark.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    FooterBoxFor,
    FooterTagSigilIds,
} from '../src/model/footerMarks.js';
import { balanceCardSigils } from '../src/model/effectConfig.js';
import { cardSigilsHtml } from '../src/ui/components/combatSigilView.js';
import FIXTURE from './fixtures/footer-tag-marks.json' with { type: 'json' };

function footerOf(testCase)
{
    const tagSigils = FooterTagSigilIds(
        { tags: testCase.tags },
        FIXTURE.tagRows,
    );
    const identity = {
        action: testCase.action,
        tagSigils,
    };
    const saved = balanceCardSigils.footer.tagMarkPlacement;
    balanceCardSigils.footer.tagMarkPlacement = testCase.placement ?? saved;
    try
    {
        return cardSigilsHtml(identity);
    }
    finally
    {
        balanceCardSigils.footer.tagMarkPlacement = saved;
    }
}

function textsMatching(html, pattern)
{
    return [...html.matchAll(new RegExp(pattern, FIXTURE.patternFlags))].map((match) => match[FIXTURE.captureGroup]);
}

for (const testCase of FIXTURE.cases)
{
    test(testCase.title, () =>
    {
        const html = footerOf(testCase);
        assert.deepEqual(textsMatching(html, FIXTURE.markPattern), testCase.marks);
        assert.deepEqual(textsMatching(html, FIXTURE.wordPattern), [testCase.word]);
        const bandTag = html.slice(0, html.indexOf(FIXTURE.bandEnd) + FIXTURE.captureGroup);
        const aria = textsMatching(bandTag, FIXTURE.ariaPattern)[0] ?? null;
        assert.equal(aria, testCase.aria);
    });
}

for (const testCase of FIXTURE.boxCases)
{
    test(testCase.title, () =>
    {
        assert.equal(FooterBoxFor(testCase.count).sizeCqw, testCase.sizeCqw);
    });
}
