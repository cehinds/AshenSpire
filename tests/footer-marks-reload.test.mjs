// After a Studio reload the gallery faces draw the project's saved Sigils, Tags and wording drafts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import './helpers/studioStorageGlobal.mjs';
import './helpers/locationGlobal.mjs';
import FIXTURE from './fixtures/footer-marks-reload.json' with { type: 'json' };

const {
    ACTION_SIGILS,
    SetActionSigilPreview,
} = await import('../src/content/combatSigils.js');
const {
    balanceCardSigils,
    balanceCardText,
    nodes,
} = await import('../src/model/effectConfig.js');
const { state } = await import('../tools/score-studio/studio/studioState.js');
const { SyncFooterMarksFromDraft } = await import(
    '../tools/score-studio/studio/footerMarksSync.js'
);

function draftedMarks()
{
    const marks = structuredClone(balanceCardSigils.marks).map((mark) => (
        mark.id === FIXTURE.markId
            ? {
                ...mark,
                shape: FIXTURE.gearShape,
            }
            : mark
    ));
    return JSON.stringify({
        marks,
        footer: {
            ...balanceCardSigils.footer,
            ...FIXTURE.footerSettings,
        },
    });
}

test(FIXTURE.title, () =>
{
    const shipped = structuredClone({
        marks: balanceCardSigils.marks,
        footer: balanceCardSigils.footer,
    });
    const savedRow = { ...nodes.find((node) => node.id === FIXTURE.tagId) };
    const savedFold = balanceCardText.foldTags[FIXTURE.foldTagId].railSigils;
    state.gameContent = {
        [FIXTURE.files.sigils]: draftedMarks(),
        [FIXTURE.files.nodes]: FIXTURE.nodesText,
        [FIXTURE.files.text]: JSON.stringify({
            foldTags: {
                [FIXTURE.foldTagId]: { railSigils: FIXTURE.foldRailSigils },
            },
        }),
    };
    try
    {
        SyncFooterMarksFromDraft();
        const row = nodes.find((node) => node.id === FIXTURE.tagId);
        assert.equal(ACTION_SIGILS[FIXTURE.markId].shape, FIXTURE.gearShape);
        assert.equal(row.footerSigil, FIXTURE.expectedFooterSigil);
        assert.equal(row.railSigil, FIXTURE.expectedRailSigil);
        assert.deepEqual(
            balanceCardText.foldTags[FIXTURE.foldTagId].railSigils,
            FIXTURE.foldRailSigils,
        );
        assert.equal(
            balanceCardSigils.footer.tagMarkPlacement,
            FIXTURE.footerSettings.tagMarkPlacement,
        );
    }
    finally
    {
        state.gameContent = {};
        Object.assign(nodes.find((node) => node.id === FIXTURE.tagId), savedRow);
        SetActionSigilPreview(shipped.marks);
        balanceCardText.foldTags[FIXTURE.foldTagId].railSigils = savedFold;
        Object.assign(balanceCardSigils.footer, shipped.footer);
    }
});
