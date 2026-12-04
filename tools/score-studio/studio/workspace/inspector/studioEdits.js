// The edits of the Studio-only sections, as one table of action ids. A row names its action and
// its own arguments; the picked value comes last. Each edit runs on the named card through
// Studio's own functions, so history, the draft, the tile and the score stay in step.
import { state } from '../../studioState.js';
import { MutateSelectedCard } from '../../cardEdit.js';
import { SetStarterCopies } from '../../cardAppearances.js';
import {
    ResetArtLayers,
    SetArtLayerAsset,
    SetArtLayerOrder,
    SetArtLayerShown,
    StepArtLayer,
} from '../../cardArtRows.js';
import {
    PruneEmptyUpgrade,
    SetUpgradeCost,
    SetUpgradeEffectTarget,
} from '../../upgradeEdit.js';
import {
    IsUpgradeAutoText,
    SetUpgradeNumber,
    SyncUpgradeText,
} from '../../upgradeAutoText.js';
import { WithCardSelected } from './cardFieldEdits.js';
import { RedrawInspector } from './inspectorRedraw.js';

const KEPT_AS_TYPED = { autoName: false, autoText: false };
const RANK_KEY = 'rank';
const ENABLED_KEY = 'enabled';

// Auto keeps the upgraded text written from the upgraded effects, in the same step as the edit.
function mutateUpgrade(cardId, change)
{
    WithCardSelected(cardId, () => MutateSelectedCard((def) =>
    {
        const autoBefore = IsUpgradeAutoText(def);
        change(def);
        SyncUpgradeText(def, autoBefore);
        PruneEmptyUpgrade(def);
    }, KEPT_AS_TYPED));
}

function overrideAfter(def, key, value)
{
    const current = def.scoringOverride || state.scoring.overrides?.[def.id] || {};
    if (key === ENABLED_KEY)
    {
        return value
            ? current
            : null;
    }
    const next = { ...current };
    if (value === null)
    {
        delete next[key];
        return next;
    }
    next[key] = key === RANK_KEY
        ? Math.round(Number(value))
        : Number(value);
    return next;
}

function setOverride(cardId, key, value)
{
    WithCardSelected(cardId, () => MutateSelectedCard((def) =>
    {
        const next = overrideAfter(def, key, value);
        state.scoring.overrides ||= {};
        if (!next)
        {
            delete def.scoringOverride;
            delete state.scoring.overrides[def.id];
            return;
        }
        def.scoringOverride = next;
        state.scoring.overrides[def.id] = next;
    }));
}

/** Every edit the Studio-only sections make, by action id; each names its card. */
export const StudioEdits = Object.freeze({
    upgradeValue: (cardId, index, field, value) => mutateUpgrade(
        cardId,
        (def) => SetUpgradeNumber(def, index, field, Number(value)),
    ),
    upgradeTarget: (cardId, index, value) => mutateUpgrade(
        cardId,
        (def) => SetUpgradeEffectTarget(def, index, value),
    ),
    upgradeCost: (cardId, pool, value) => mutateUpgrade(
        cardId,
        (def) => SetUpgradeCost(def, pool, value),
    ),
    // Writes a repo file, so it resolves false when the save failed and the row went back.
    starterCopies: async (cardId, deckKey, value) =>
    {
        const saved = await SetStarterCopies({ id: cardId }, deckKey, Number(value));
        RedrawInspector();
        return saved;
    },
    artShown: (cardId, layerId, shown) => WithCardSelected(
        cardId,
        () => SetArtLayerShown(layerId, shown),
    ),
    artAsset: (cardId, layerId, assetId) => WithCardSelected(
        cardId,
        () => SetArtLayerAsset(layerId, assetId),
    ),
    artOrder: (cardId, topFirstIds) => WithCardSelected(
        cardId,
        () => SetArtLayerOrder(topFirstIds),
    ),
    // Resolves true when the layer moved, false at the top or bottom of the stack.
    artStep: (cardId, layerId, step) =>
    {
        let moved = false;
        WithCardSelected(cardId, () =>
        {
            moved = StepArtLayer(layerId, step);
        });
        return moved;
    },
    artReset: (cardId) => WithCardSelected(cardId, ResetArtLayers),
    override: setOverride,
});
