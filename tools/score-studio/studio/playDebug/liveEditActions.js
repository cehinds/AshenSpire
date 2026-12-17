// What the Playtest bar's buttons do: Keep writes the changes through Studio's own save, Revert
// puts the records and the fight back, Restart plays a new fight that has read what needed it.
// The reload guard asks Keep, Revert or Cancel before the game reloads with changes open.
import { state } from '../studioState.js';
import { StudioText } from '../../studioText.js';
import { SaveDraft } from '../draft.js';
import { ExportGameContentForPlay } from '../gameContentExport.js';
import { SaveStudioFiles } from '../menuBuilder.js';
import { SaveKeptEdits } from '../git/saveKeptEdits.js';
import { StartPlayFight } from '../playView.js';
import { RunDebugAction } from './playActionsFlow.js';
import { KeepBossDefs } from './bossKeep.js';
import { MutateSelectedCard } from '../cardEdit.js';
import { Modal } from '../workspace/kit/modal.js';
import { WorkspaceToast } from '../workspace/kit/toast.js';
import { WithCardSelected } from '../workspace/inspector/cardFieldEdits.js';
import {
    CaptureLiveBaseline,
    ForgetActed,
    KIND_CARD,
    KIND_RULES,
    LiveBaselineOf,
    LiveChanges,
    MarkKeptNow,
    RecomputeLiveChanges,
    SameRecord,
    SetLiveBusy,
    SendUndo,
    TakeUndoHistory,
} from './liveEditState.js';

const TEXT_ROOT = 'workspaceHosted.live.guard';
const KEEP_TEXT_ROOT = 'workspaceHosted.live.keep';
const REVERT_ANSWER = 'revert';
const ONE = 1;
const KEEP_AUTO_NAMES = Object.freeze({
    autoName: false,
    autoText: false,
});
const KEEP_DRAFT = Object.freeze({ autoName: false });

function words(key, tokens)
{
    return StudioText(`${TEXT_ROOT}.${key}`, tokens);
}

function keepWords(key, tokens)
{
    return StudioText(`${KEEP_TEXT_ROOT}.${key}`, tokens);
}

// The card is put back inside Studio's own edit, so one Undo takes the revert back.
function revertCard(change)
{
    const original = LiveBaselineOf(KIND_CARD, change.id);
    if (!original)
    {
        return;
    }
    WithCardSelected(change.id, () =>
        MutateSelectedCard((definition) =>
        {
            Object.keys(definition).forEach((key) =>
            {
                delete definition[key];
            });
            Object.assign(definition, structuredClone(original.record));
        }, KEEP_AUTO_NAMES));
}

function revertRules(change)
{
    const original = LiveBaselineOf(KIND_RULES, change.id);
    const text = original?.record.text ?? change.before.text;
    if (text === null || text === undefined)
    {
        delete state.gameContent[change.id];
        return;
    }
    state.gameContent[change.id] = text;
}

/** Puts a card's record in Studio as it is given, inside Studio's own edit. */
function setCardRecord(cardId, record)
{
    WithCardSelected(cardId, () =>
        MutateSelectedCard((definition) =>
        {
            Object.keys(definition).forEach((key) =>
            {
                delete definition[key];
            });
            Object.assign(definition, structuredClone(record));
        }, KEEP_AUTO_NAMES));
}

/** Puts the cards a replay's journal changed in Studio as the journal leaves them. */
export function ShowAdoptedRecords(wanted)
{
    wanted.forEach((record, key) =>
    {
        const id = key.slice(KIND_CARD.length + ONE);
        const current = state.cards.find((card) => card.id === id);
        if (current && !SameRecord(record, current))
        {
            setCardRecord(id, record);
        }
    });
}

/**
 * Puts the changed cards in Studio as they were at a rewound point: the record the journal gives,
 * else the baseline. Cards already as wanted are left alone.
 */
export function RestoreRecordsAt(wanted)
{
    const cards = new Set([
        ...LiveChanges().records.filter((change) => change.kind === KIND_CARD).map((change) =>
            change.id
        ),
        ...[...wanted.keys()].filter((key) => key.startsWith(`${KIND_CARD}:`))
            .map((key) => key.slice(KIND_CARD.length + 1)),
    ]);
    cards.forEach((id) =>
    {
        const target = wanted.get(`${KIND_CARD}:${id}`) ?? LiveBaselineOf(KIND_CARD, id)?.record;
        const current = state.cards.find((card) => card.id === id);
        if (target && current && !SameRecord(target, current))
        {
            setCardRecord(id, target);
        }
    });
}

/** Puts every changed record and every live value back as the fight began with them. */
export function RevertLiveChanges()
{
    const { records } = LiveChanges();
    // What is still on its way is cancelled first, so the restorations below are not.
    const history = TakeUndoHistory();
    records.filter((change) => change.kind === KIND_CARD).forEach(revertCard);
    const rules = records.filter((change) => change.kind === KIND_RULES);
    rules.forEach(revertRules);
    if (rules.length > 0)
    {
        SaveDraft(KEEP_DRAFT);
    }
    history.forEach((entry) => (
        entry.revert
            ? RunDebugAction(
                entry.revert.action,
                entry.revert.args,
                false,
                entry.at,
            )
            : SendUndo(entry)
    ));
    RecomputeLiveChanges();
}

/**
 * Writes the changes through Studio's normal save, then they are the fight's new starting
 * point.
 */
export async function KeepLiveChanges()
{
    const { records } = LiveChanges();
    SetLiveBusy(true);
    try
    {
        const saved = await SaveStudioFiles();
        if (!SaveKeptEdits(saved?.result))
        {
            reportKeepRefused([keepWords('saveFailed')]);
            return false;
        }
        const bossKeep = await KeepBossDefs();
        if (bossKeep.problems.length > 0)
        {
            reportKeepRefused(bossKeep.problems);
            return false;
        }
        if (records.some((change) => change.kind === KIND_RULES))
        {
            await ExportGameContentForPlay();
        }
        ForgetActed();
        CaptureLiveBaseline({ keepJournal: true });
        MarkKeptNow();
        return true;
    }
    finally
    {
        SetLiveBusy(false);
    }
}

// A refused save leaves every live change in place, so the bar still counts them.
function reportKeepRefused(problems)
{
    const reason = problems.join(keepWords('reasonSeparator'));
    WorkspaceToast(keepWords('refused', { reason }), null);
}

/** Writes the Game rules drafts and plays a new fight; the card changes are sent to it again. */
export async function RestartWithChanges()
{
    await ExportGameContentForPlay();
    RecomputeLiveChanges();
    await StartPlayFight({ skipGuard: true });
}

async function askKeepRevertCancel(counts)
{
    const answer = await Modal({
        title: words('title'),
        text: counts.total === ONE
            ? words('textOne')
            : words('text', { count: counts.total }),
        confirm: words('keep'),
        alternateLabel: words('revert'),
        alternateValue: REVERT_ANSWER,
        cancelLabel: words('cancel'),
        cancelValue: false,
    });
    if (answer === REVERT_ANSWER)
    {
        RevertLiveChanges();
        return true;
    }
    if (!answer)
    {
        return false;
    }
    return KeepLiveChanges();
}

/**
 * The question before a reload: true at once when nothing is open, else a promise of true or
 * false.
 */
export function AskAboutLiveChanges()
{
    const { counts } = LiveChanges();
    return counts.total === 0
        ? true
        : askKeepRevertCancel(counts);
}
