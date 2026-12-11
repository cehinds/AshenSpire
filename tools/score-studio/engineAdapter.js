// The one place Score Studio calls the engine. Each call goes to the engine its switch routes to
// (engineAdapter.json); every route reaches the legacy engine in src/engine for now.
import config from './engineAdapter.json' with { type: 'json' };
import { createRng } from '../../src/engine/rng.js';
import { createRunCombat } from '../../src/engine/runCombat.js';
import {
    cardPlayCosts,
    dispatch,
    previewCard,
} from '../../src/engine/combat.js';
import { ActionAmount as actionAmount } from '../../src/engine/attributeTriggers.js';
import { RollDynamicCombatRewards as rollDynamicCombatRewards } from '../../src/engine/encounters.js';
import {
    CalibrateDifficultyCurveWithCombat as calibrateDifficultyCurveWithCombat,
    ResolveCalibrationConfig as resolveCalibrationConfig,
} from '../../src/engine/crCalibration.js';
import { SwitchValue } from './studio/workspace/settings/studioSwitches.js';

export {
    uiIconGlyph,
    uiIconText,
} from '../../src/content/uiIcons.js';

export { fitIllustratedCards as FitIllustratedCards } from '../../src/ui/components/illustratedCardFitter.js';
export { PassiveModifiersOf } from '../../src/model/passiveTriggers.js';

export { TextTokenEntry } from '../../src/model/cardTextTokens.js';
export { CardTextWords } from '../../src/ui/components/cardTextChips.js';
export { CurrentTextBox, RulesTextBoxSignature, SetRulesTextBoxPreview } from '../../src/ui/components/rulesTextBox.js';
export {
    ResolveTextRule,
    RulesInForce,
    SetTextRulesPreview,
    TextRulesSignature,
} from '../../src/ui/components/textRules.js';
export {
    FlowAttach,
    FlowDetach,
    FlowOrdered,
    FlowReorder,
    IsDetached,
} from '../../src/model/partFlow.js';
export {
    EdgePinned,
    FrameSet,
    MigrateFrames,
    MoveEdge,
    MovePart,
    PinnedEdges,
    ResolveFrameRect,
} from '../../src/model/partFrame.js';
export { AutoScaleFor } from '../../src/ui/components/fitRules.js';
export {
    AutoScaleOf,
    HoldsSizeMultiple,
    MigrateTextRules,
    ScaledSize,
} from '../../src/model/textSize.js';
export {
    GoverningRuleIndex,
    RuleForSections,
    TextPartsOf,
} from '../../src/ui/components/textParts.js';
export { FillTemplate } from '../../src/model/textTemplate.js';
export {
    EffectiveSides,
    HasOverrides,
    HeaderOf,
    NormalizeGrouped,
    SetAllSides,
    SetOneSide,
} from '../../src/model/groupedSides.js';
export {
    BoxFields,
    GoverningRules,
    PanelFields,
    SetVisibility,
    VisibilityRows,
} from '../../src/model/partPanel.js';
export { StyleFromPart, StyleName, StyleSummary } from '../../src/model/textStyles.js';
export {
    CommitAll,
    CommitSide,
    ParseSide,
    SideShown,
} from '../../src/model/boxModel.js';
export {
    FooterMarkSignature,
    SetFooterMarkPreview,
} from '../../src/model/footerMarks.js';
export { ACTION_SIGILS, SetActionSigilPreview } from '../../src/content/combatSigils.js';
export {
    ApplyCardViews,
    CardMounts,
    SetCardViewsPreview,
    TagCardView,
} from '../../src/ui/components/cardViews.js';
export { SetRailMarkBoxPreview } from '../../src/model/cardIconRailConfig.js';
export {
    SetCardTypesPreview,
    ShippedCardTypes,
} from '../../src/model/playingCard.js';
export {
    ApplyDrag,
    ApplyResize,
    IsInherited,
    MarkBoxKeys,
    ResolveMarkBox,
} from '../../src/model/markBoxEdit.js';
export {
    FitWrites,
    InsetStart,
    RectAfterMove,
    RectAfterResize,
    RectAfterScale,
    RectAfterShift,
} from '../../src/model/boxHandleEdit.js';
export {
    NumberOr,
    OffsetAfter,
    ScaleAfter,
    UnscaledSize,
} from '../../src/model/textHandleEdit.js';
export {
    NarrowRuleIndex,
    RuleSectionLabels,
    SharedRuleInfo,
} from '../../src/model/sharedRule.js';
export { MarqueePicks } from '../../src/model/marqueeSelect.js';
export { MoveSessions, ScaleShift, ScaleSessions } from '../../src/model/groupGesture.js';
export {
    OnSnapChange,
    SetSnapSettings,
    SnapSettings,
    SnapToGrid,
} from '../../src/model/snapGrid.js';

export {
    DurationPhrase,
    JoinClauses,
    OnceSentence,
    PrefixText,
    FoldKeywordParts,
    QualifierPhrase,
    ReminderText,
    RecurringSentence,
    SetCardTextWording,
    TagFold,
} from '../../src/model/cardTextGrammar.js';

export {
    AttributeSenseLine,
    RuleGateOpen,
} from '../../src/model/attributeEffectText.js';

export { balance as shippedBalance } from '../../src/content/balance.js';

export { contentBundle } from '../../src/content/index.js';

export { gameFeatures } from '../../src/content/generated/gameFeatures.js';

export { derivedStatCatalog } from '../../src/content/generated/derivedStatCatalog.js';

export {
    COMBINE_LABELS,
    ResolveModifierStack,
} from '../../src/model/modifierStack.js';

export {
    MODIFIER_TARGET,
    StatModifierTarget,
} from '../../src/model/entityModifiers.js';

export {
    ATTRIBUTE_TRIGGER_EVENTS,
    ATTRIBUTE_TRIGGER_OPS,
} from '../../src/engine/attributeTriggers.js';

const ENGINES = {
    legacy: {
        createRng,
        createRunCombat,
        cardPlayCosts,
        dispatch,
        previewCard,
        actionAmount,
        rollDynamicCombatRewards,
        calibrateDifficultyCurveWithCombat,
        resolveCalibrationConfig,
    },
};

function noRoute(value)
{
    return new Error(config.message.noRoute
        .replace(config.tokens.key, config.switch)
        .replace(config.tokens.value, String(value)));
}

function engine()
{
    const value = SwitchValue(config.switch);
    const selected = ENGINES[config.routes[value]];
    if (!selected)
    {
        throw noRoute(value);
    }
    return selected;
}

// One routed call: the engine is picked at call time, so a switch loaded at boot applies.
function routed(pick)
{
    return (...args) => pick(engine())(...args);
}

/** Seeded random streams (src/engine/rng.js createRng). */
export const CreateRng = routed((selected) => selected.createRng);

/** A combat for a run (src/engine/runCombat.js createRunCombat). */
export const CreateRunCombat = routed((selected) => selected.createRunCombat);

/** Plays one intent in a combat (src/engine/combat.js dispatch). */
export const Dispatch = routed((selected) => selected.dispatch);

/** What playing a card costs (src/engine/combat.js cardPlayCosts). */
export const CardPlayCosts = routed((selected) => selected.cardPlayCosts);

/** What a card would do if played now (src/engine/combat.js previewCard). */
export const PreviewCard = routed((selected) => selected.previewCard);

/** A trigger action's amount for an attribute value (src/engine/attributeTriggers.js). */
export const ActionAmount = routed((selected) => selected.actionAmount);

/** Rolls a combat's rewards (src/engine/encounters.js RollDynamicCombatRewards). */
export const RollDynamicCombatRewards = routed((selected) => selected.rollDynamicCombatRewards);

/** Fits the difficulty curve with real fights (src/engine/crCalibration.js). */
export const CalibrateDifficultyCurveWithCombat = routed(
    (selected) => selected.calibrateDifficultyCurveWithCombat,
);

/** The calibration config with overrides laid over it (src/engine/crCalibration.js). */
export const ResolveCalibrationConfig = routed((selected) => selected.resolveCalibrationConfig);

export { balance as gameBalance } from '../../src/content/balance.js';
export { PartSelectors } from '../../src/model/cardViewsCss.js';
export { COMPOSE_SOURCES } from '../../src/model/composeChoices.js';
export { TriggerEffectRows } from '../../src/model/triggerVocabulary.js';
export { VOCAB_KINDS, VocabEntries } from '../../src/model/ruleVocab.js';

export {
    ExpandLoose,
    ExpandLooseEffects,
    RECIPE_FIELDS,
    RECIPE_KINDS,
    RecipeIndex,
} from '../../src/model/recipes.js';
