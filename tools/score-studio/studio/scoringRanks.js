// Card and item ranks against the repo baseline: the rank-shift lists and stale rank pins.
// Accept new ranks clears those pins and writes the applied weights to the game.
import {
    CombatPower,
    RankName,
    RankOf,
    ScoreCard,
} from '../../../src/model/combatPower.js';
import { ValidateScoringConfig } from '../../../src/model/activeScoring.js';
import { HasRankPin, WithoutRankPin } from '../weightsStaging.js';
import { scoreItemEntry } from '../itemStudio.js';
import { state } from './studioState.js';
import { EscapeHtml } from './studioCore.js';
import { Toast } from './toast.js';
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { CardDefToFace, ScoreCardEntry } from './cardModel.js';
import { SyncAllViews } from './views.js';
import { PendingWeightCount } from './weightStaging.js';
import { GAME_SCORING_PATH, WriteScoringToGame } from './scoringPersistence.js';
import { StudioText } from '../studioText.js';

const RANK_SHIFT_LIST_LIMIT = 40;
const PINNED_NAME_LIMIT = 8;
const EXPORT_SHIFT_COUNT_ID = 'export-modal-shift-count';
const EXPORT_SHIFTS_ID = 'export-modal-shifts';
const SHIFT_UP_CLASS = 'shift-up';
const SHIFT_DOWN_CLASS = 'shift-down';
const MUTED_CLASS = 'studio-muted';
const RANKS_MODAL_ID = 'ranks-modal';
const RANKS_PINS_ID = 'ranks-modal-pins';
const RANKS_SHIFT_COUNT_ID = 'ranks-modal-shift-count';
const RANKS_SHIFTS_ID = 'ranks-modal-shifts';
const RanksText = Object.freeze({
    changesOne: 'weightsTab.ranks.changesOne',
    changesMany: 'weightsTab.ranks.changesMany',
    more: 'weightsTab.ranks.more',
    shift: 'weightsTab.ranks.shift',
    itemName: 'weightsTab.ranks.itemName',
    noPins: 'weightsTab.ranks.noPins',
    pins: 'weightsTab.ranks.pins',
    pinsMore: 'weightsTab.ranks.pinsMore',
    nameSeparator: 'weightsTab.ranks.nameSeparator',
    validationFailed: 'weightsTab.ranks.validationFailed',
    accepted: 'weightsTab.ranks.accepted',
    applyFirst: 'weightsTab.staging.applyFirst',
});

function isShift(shift)
{
    return shift.before !== undefined && shift.now !== shift.before;
}

// Cards and items whose rank differs from the repo baseline, for the export dialog.
function rankShifts()
{
    const cardShifts = state.cards
        .map((card) => ({
            card,
            now: ScoreCardEntry(card).rank,
            before: state.baselineRanks[card.id],
        }))
        .filter(isShift);
    const itemShifts = state.items
        .map((item) => ({
            card: {
                name: StudioText(RanksText.itemName, {
                    kind: item.kind,
                    name: item.name,
                }),
            },
            now: scoreItemEntry(
                item,
                state.scoring,
                state.itemRules,
            ).rank,
            before: state.baselineItemRanks[item.key],
        }))
        .filter(isShift);
    return [
        ...cardShifts,
        ...itemShifts,
    ];
}

function rankShiftHtml(shift)
{
    const direction = shift.now > shift.before
        ? SHIFT_UP_CLASS
        : SHIFT_DOWN_CLASS;
    const ranks = EscapeHtml(StudioText(RanksText.shift, {
        before: RankName(shift.before),
        now: RankName(shift.now),
    }));
    return `<li><span>${EscapeHtml(shift.card.name)}</span>`
        + `<span class="${direction}">${ranks}</span></li>`;
}

// The rank a card scores with no override holding it in place.
function unpinnedRank(def)
{
    const face = CardDefToFace(def, state.scoring);
    const raw = ScoreCard(face, state.scoring).raw;
    return RankOf(
        CombatPower(
            raw,
            face.rarity,
            state.scoring,
        ),
        state.scoring,
    );
}

function cardOverride(def)
{
    const fromScoring = state.scoring.overrides?.[def.id];
    if (!fromScoring && !def.scoringOverride)
    {
        return null;
    }
    return {
        ...(fromScoring || {}),
        ...(def.scoringOverride || {}),
    };
}

// Cards whose override pins a rank the applied weights no longer give them.
// Accept new ranks clears these pins.
function stalePinnedCards()
{
    return state.cards.filter((def) =>
        HasRankPin(cardOverride(def)) && unpinnedRank(def) !== ScoreCardEntry(def).rank
    );
}

function pinsText(pinned)
{
    if (!pinned.length)
    {
        return StudioText(RanksText.noPins);
    }
    const names = pinned
        .slice(0, PINNED_NAME_LIMIT)
        .map((def) => def.name)
        .join(StudioText(RanksText.nameSeparator));
    const key = pinned.length > PINNED_NAME_LIMIT
        ? RanksText.pinsMore
        : RanksText.pins;
    return StudioText(key, {
        count: pinned.length,
        names,
    });
}

function clearRankPin(def)
{
    if (state.scoring.overrides?.[def.id])
    {
        const kept = WithoutRankPin(state.scoring.overrides[def.id]);
        if (kept)
        {
            state.scoring.overrides[def.id] = kept;
        }
        else
        {
            delete state.scoring.overrides[def.id];
        }
    }
    if (!def.scoringOverride)
    {
        return;
    }
    const kept = WithoutRankPin(def.scoringOverride);
    if (kept)
    {
        def.scoringOverride = kept;
    }
    else
    {
        delete def.scoringOverride;
    }
    def._edited = true;
}

export function RenderRankShiftList(
    shifts = rankShifts(),
    countId = EXPORT_SHIFT_COUNT_ID,
    listId = EXPORT_SHIFTS_ID,
)
{
    document.getElementById(countId).textContent = shifts.length === 1
        ? StudioText(RanksText.changesOne)
        : StudioText(RanksText.changesMany, { count: shifts.length });
    const list = document.getElementById(listId);
    const shown = shifts.slice(0, RANK_SHIFT_LIST_LIMIT).map(rankShiftHtml);
    const hidden = shifts.length - RANK_SHIFT_LIST_LIMIT;
    if (hidden > 0)
    {
        const more = EscapeHtml(StudioText(RanksText.more, { count: hidden }));
        shown.push(`<li class="${MUTED_CLASS}">${more}</li>`);
    }
    list.innerHTML = shown.join('');
}

// The game derives every card's rank (and so its Act) from scoring.json when its tables rebuild.
// So accepting the new ranks clears stale pins, writes the applied weights and rebuilds.
export function OpenAcceptRanksDialog()
{
    if (PendingWeightCount() > 0)
    {
        Toast(StudioText(RanksText.applyFirst));
        return;
    }
    const errors = ValidateScoringConfig(state.scoring);
    if (errors.length)
    {
        Toast(StudioText(RanksText.validationFailed, { error: errors[0] }));
        return;
    }
    const pinned = stalePinnedCards();
    const pinnedIds = new Set(pinned.map((def) => def.id));
    const shifts = state.cards
        .map((card) => ({
            card,
            now: pinnedIds.has(card.id)
                ? unpinnedRank(card)
                : ScoreCardEntry(card).rank,
            before: state.baselineRanks[card.id],
        }))
        .filter(isShift);
    document.getElementById(RANKS_PINS_ID).textContent = pinsText(pinned);
    RenderRankShiftList(
        shifts,
        RANKS_SHIFT_COUNT_ID,
        RANKS_SHIFTS_ID,
    );
    document.getElementById(RANKS_MODAL_ID).showModal();
}

export async function AcceptNewRanks()
{
    const pinned = stalePinnedCards();
    if (pinned.length)
    {
        PushHistory();
        for (const def of pinned)
        {
            clearRankPin(def);
        }
    }
    const moved = rankShifts().length;
    const note = StudioText(RanksText.accepted, { count: moved });
    const written = await WriteScoringToGame(GAME_SCORING_PATH, note);
    if (!written && pinned.length)
    {
        // The pins are cleared in the studio (Undo restores them), so show that and draft it.
        SyncAllViews();
        SaveDraft();
    }
}

export function RecomputeBaselineRanks()
{
    state.baselineRanks = {};
    for (const card of state.cards)
    {
        state.baselineRanks[card.id] = ScoreCardEntry(card, state.repoScoring).rank;
    }
    state.baselineItemRanks = {};
    for (const item of state.items)
    {
        const score = scoreItemEntry(
            item,
            state.repoScoring,
            state.itemRules,
        );
        state.baselineItemRanks[item.key] = score.rank;
    }
}
