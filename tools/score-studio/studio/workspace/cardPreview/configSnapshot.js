// Runs a render against the game content as last saved to disk instead of the draft. The card
// look appliers read state.gameContent, so it is swapped for the texts while they run.
import config from '../config/cardPreview.json' with { type: 'json' };
import { FitIllustratedCards } from '../../../engineAdapter.js';
import { state } from '../../studioState.js';
import { SyncCardTypesFromDraft } from '../../gameRulesHost.js';
import { SyncFooterMarksFromDraft } from '../../footerMarksSync.js';
import { SyncCardViewsFromDraft } from '../../cardViewsSync.js';
import { SyncCardTextBoxFromDraft } from '../../cardTextBoxSync.js';
import { FollowContentTexts, RunUnderTexts, SavedTexts } from './configSnapshotTexts.js';

const appliers = [
    SyncCardTypesFromDraft,
    SyncFooterMarksFromDraft,
    SyncCardViewsFromDraft,
    SyncCardTextBoxFromDraft,
];

function applyTexts(texts)
{
    const live = state.gameContent;
    state.gameContent = texts;
    try
    {
        appliers.forEach((apply) => apply());
    }
    finally
    {
        state.gameContent = live;
    }
}

FollowContentTexts(globalThis.window);

/** The open game files' texts as last saved, by path. */
export const SavedGameContent = SavedTexts;

/** Renders with the saved content applied to the card look, then puts the draft look back. */
export function WithConfigSnapshot(snapshot, renderFn)
{
    return RunUnderTexts(snapshot, renderFn, applyTexts);
}

/**
 * Fits the slot's face under the saved content and freezes it: the fitter refits a face from the
 * live rules whenever it is resized, so the fitted face is replaced by a copy it does not know.
 */
export function FreezeFaceUnderSnapshot(slot, snapshot)
{
    const card = slot.querySelector(config.selectors.card);
    const stage = slot.querySelector(config.selectors.stage);
    if (!card || !stage)
    {
        return;
    }
    WithConfigSnapshot(snapshot, () =>
    {
        FitIllustratedCards([card]);
        stage.replaceWith(stage.cloneNode(true));
    });
}
