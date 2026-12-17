// Every footer and rail mark takes its shape from the Sigils list, drafts applied.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    ACTION_SIGILS,
    SetActionSigilPreview,
} from '../src/content/combatSigils.js';
import { balanceCardSigils } from '../src/model/effectConfig.js';
import {
    CardTypeLook,
    WithoutHiddenCategoryMark,
} from '../src/model/cardTypeLook.js';
import { SigilDrawn } from '../src/ui/components/footerMarkBox.js';
import { cardSigilsHtml } from '../src/ui/components/combatSigilView.js';
import { CardTagRailHtml } from '../src/ui/components/cardIconRail.js';
import FIXTURE from './fixtures/footer-marks-shapes.json' with { type: 'json' };

function draftedMarks()
{
    return structuredClone(balanceCardSigils.marks).map((mark) => (
        FIXTURE.sigils[mark.id]
            ? {
                ...mark,
                shape: FIXTURE.sigils[mark.id],
            }
            : mark
    ));
}

function withDraft(run)
{
    const shipped = structuredClone(balanceCardSigils.marks);
    SetActionSigilPreview(draftedMarks());
    try
    {
        run();
    }
    finally
    {
        SetActionSigilPreview(shipped);
    }
}

test(FIXTURE.footerTitle, () =>
{
    withDraft(() =>
    {
        const html = cardSigilsHtml({
            action: FIXTURE.action,
            tagSigils: FIXTURE.tagSigils,
        });
        assert.ok(html.includes(ACTION_SIGILS.power.shape));
        assert.ok(html.includes(FIXTURE.sigils.power));
        assert.ok(html.includes(FIXTURE.sigils.skill));
    });
    assert.ok(SigilDrawn(FIXTURE.layoutNode.sigil));
    assert.ok(!SigilDrawn(FIXTURE.layoutNode.glyph));
});

test(FIXTURE.railTitle, () =>
{
    withDraft(() =>
    {
        const html = CardTagRailHtml([FIXTURE.categoryTag]);
        assert.ok(html.includes(FIXTURE.sigils.skill));
    });
});

test(FIXTURE.flagTitle, () =>
{
    const tags = [FIXTURE.categoryTag, FIXTURE.otherTag];
    const hidden = CardTypeLook({ flags: FIXTURE.hidingFlags.off }, FIXTURE.defaults);
    const shown = CardTypeLook({ flags: FIXTURE.hidingFlags.on }, FIXTURE.defaults);
    assert.deepEqual(
        WithoutHiddenCategoryMark(tags, hidden).map((tag) => tag.id),
        [FIXTURE.otherTag.id],
    );
    assert.equal(WithoutHiddenCategoryMark(tags, shown).length, tags.length);
});
