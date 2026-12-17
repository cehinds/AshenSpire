// Every live applier that reads the Game rules drafts, run together: at load and after undo.
import {
    SyncCardTypesFromDraft,
    SyncCustomTagsFromDraft,
    SyncStancesFromDraft,
} from './gameRulesHost.js';
import { SyncFooterMarksFromDraft } from './footerMarksSync.js';
import { SyncCardViewsFromDraft } from './cardViewsSync.js';
import { SyncCardTextBoxFromDraft } from './cardTextBoxSync.js';

/** Applies the saved drafts to the engine's live settings, as the project load does. */
export function ReapplyGameContentDrafts()
{
    SyncCustomTagsFromDraft();
    SyncStancesFromDraft();
    SyncCardTypesFromDraft();
    SyncFooterMarksFromDraft();
    SyncCardViewsFromDraft();
    SyncCardTextBoxFromDraft();
}
