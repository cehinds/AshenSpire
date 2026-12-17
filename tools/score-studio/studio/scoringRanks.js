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
import { PushHistory } from './history.js';
import { SaveDraft } from './draft.js';
import { CardDefToFace, ScoreCardEntry } from './cardModel.js';
import { SyncAllViews } from './views.js';
import { PendingWeightCount } from './weightStaging.js';
import { GAME_SCORING_PATH, WriteScoringToGame } from './scoringPersistence.js';
import {
    CountText,
    Notify,
    TextGroup,
} from './kit/text.js';
import { StudioSettings } from './kit/studioConfig.js';
import ranksConfig from './scoringRanks.json' with { type: 'json' };

const RANK_SHIFT_LIST_LIMIT = StudioSettings.limits.rankShiftRows;
const PINNED_NAME_LIMIT = StudioSettings.limits.pinnedNames;
const EXPORT_SHIFT_COUNT_ID = ranksConfig.ids.exportShiftCount;
const EXPORT_SHIFTS_ID = ranksConfig.ids.exportShifts;
const SHIFT_UP_CLASS = ranksConfig.classes.shiftUp;
const SHIFT_DOWN_CLASS = ranksConfig.classes.shiftDown;
const MUTED_CLASS = ranksConfig.classes.muted;
const RANKS_MODAL_ID = ranksConfig.ids.ranksModal;
const RANKS_PINS_ID = ranksConfig.ids.ranksPins;
const RANKS_SHIFT_COUNT_ID = ranksConfig.ids.ranksShiftCount;
const RANKS_SHIFTS_ID = ranksConfig.ids.ranksShifts;
const ranksText = TextGroup(ranksConfig.textGroups.ranks);
const stagingText = TextGroup(ranksConfig.textGroups.staging);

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
                name: ranksText.itemName({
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
    const ranks = EscapeHtml(ranksText.shift({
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
        return ranksText.noPins();
    }
    const names = pinned
        .slice(0, PINNED_NAME_LIMIT)
        .map((def) => def.name)
        .join(ranksText.nameSeparator());
    const entry = pinned.length > PINNED_NAME_LIMIT
        ? ranksText.pinsMore
        : ranksText.pins;
    return entry({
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
    document.getElementById(countId).textContent = CountText(
        {
            one: ranksText.changesOne,
            many: ranksText.changesMany,
        },
        shifts.length,
    );
    const list = document.getElementById(listId);
    const shown = shifts.slice(0, RANK_SHIFT_LIST_LIMIT).map(rankShiftHtml);
    const hidden = shifts.length - RANK_SHIFT_LIST_LIMIT;
    if (hidden > 0)
    {
        const more = EscapeHtml(ranksText.more({ count: hidden }));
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
        Notify(stagingText.applyFirst);
        return;
    }
    const errors = ValidateScoringConfig(state.scoring);
    if (errors.length)
    {
        Notify(ranksText.validationFailed, { error: errors[0] });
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
    const note = ranksText.accepted({ count: moved });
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
