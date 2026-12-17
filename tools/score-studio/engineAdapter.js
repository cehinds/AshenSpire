// The one place Score Studio calls the engine. Each call goes to the engine its switch routes to
// (engineAdapter.json); every route reaches the legacy engine in src/engine for now.
// With commands.contract v2 each call runs as a command on the bus (engineCommands.json).
import config from './engineAdapter.json' with { type: 'json' };
import engineCommands from './engineCommands.json' with { type: 'json' };
import {
    CreateBus,
    Dispatch as DispatchCommand,
} from '../../engine/commands/bus.mjs';
export {
    evaluate as EvaluateFormula,
    describeFormula as DescribeFormula,
    FORMULA_OPS,
    FORMULA_OF,
} from '../../src/model/formulas.js';
export { formulaCtxFor as RuleFormulaContext } from '../../src/engine/actions.js';
export { default as WorldPresetSchema } from '../../src/config/worldPresets.json' with { type: 'json' };
export { WorldPresetProblems, WorldOverlay } from '../../src/config/worldPresets.js';
export { ValidateScoringConfig } from '../../src/model/activeScoring.js';
export { mulberry32 } from '../../src/model/rng.js';
export { default as StudioActiveGame } from '../../games/active.json' with { type: 'json' };
import { createRng } from '../../src/engine/rng.js';
import { createRunCombat } from '../../src/engine/runCombat.js';
import {
    cardPlayCosts,
    dispatch,
    previewCard,
} from '../../src/engine/combat.js';
import { ActionAmount as actionAmount } from '../../src/engine/attributeTriggers.js';
import {
    RollDynamicCombatRewards as rollDynamicCombatRewards,
} from '../../src/engine/encounters.js';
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
export { ResolveWorld } from '../../src/ui/worldView.js';
export { PassiveModifiersOf } from '../../src/model/passiveTriggers.js';

export { TextTokenEntry } from '../../src/model/cardTextTokens.js';
export { CardTextWords } from '../../src/ui/components/cardTextChips.js';
export { CurrentTextBox, RulesTextBoxSignature, SetRulesTextBoxPreview } from '../../src/ui/components/rulesTextBox.js';
export { setAssetUrlGuard as SetAssetUrlGuard } from '../../src/ui/assetmap.js';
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
export { PlayerSourceFrame } from '../../src/model/PlayerSourceSelection.js';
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

// Studio uses the loaded game’s rule grammar, combat queue and contrast checks.
export { SCHEMAS } from '../../src/model/schemas.js';
export { createCombat } from '../../src/engine/combat.js';
export { createRegistries } from '../../src/model/registries.js';
export { idSetProblems } from '../../src/model/validate/idSets.js';
export { tagContextProblems } from '../../src/model/validate/tagContext.js';
export { validateEffects, ValidateTriggerEffect, validateTriggers } from '../../src/model/validate/effectGrammar.js';
export { emitEvent, triggerOwnerKey } from '../../src/engine/triggers.js';
export { CardTriggerSources } from '../../src/engine/cardTriggers.js';
export { SettleQueue, WaitingOnChoice } from '../../src/engine/combat/combatQueue.js';
export { foundationTransaction } from '../../src/engine/combatRules.js';
export { contrastRatio } from '../../src/framework/validate.js';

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
export { HitReactionIssues } from '../../src/model/hitReaction.js';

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

const HANDLER = Object.fromEntries(Object.keys(ENGINES.legacy).map((name) =>
{
    return [
        name,
        name,
    ];
}));

const COMMAND_BY_HANDLER = Object.fromEntries(
    Object.entries(engineCommands.commands).map(([commandId, entry]) =>
    {
        return [
            entry.handler,
            commandId,
        ];
    }),
);

let commandBus = null;

function callEngine(handlerName, args)
{
    return engine()[handlerName](...args);
}

function busHandlers()
{
    return Object.fromEntries(Object.keys(HANDLER).map((handlerName) =>
    {
        const handler = (params) =>
        {
            return {
                result: callEngine(
                    handlerName,
                    params.args,
                ),
            };
        };

        return [
            handlerName,
            handler,
        ];
    }));
}

// Engine arguments are live objects, so the bus logs calls without hashing their params.
function bus()
{
    commandBus ??= CreateBus({
        registry: engineCommands,
        handlers: busHandlers(),
        mode: config.bus.mode,
        hashParams: config.bus.hashParams,
        logLimit: config.bus.logLimit,
    });

    return commandBus;
}

function callOnBus(handlerName, args)
{
    const outcome = DispatchCommand(
        bus(),
        COMMAND_BY_HANDLER[handlerName],
        { args },
    );

    if (!outcome.ok)
    {
        throw new Error(outcome.error);
    }

    return outcome.result;
}

// One routed call: the engine and the command contract are read at call time, so switches
// loaded at boot apply.
function routed(handlerName)
{
    return (...args) =>
    {
        const onBus = SwitchValue(config.bus.switch) === config.bus.contract;

        return onBus
            ? callOnBus(
                handlerName,
                args,
            )
            : callEngine(
                handlerName,
                args,
            );
    };
}

/**
 * The command bus Studio's engine calls run on with commands.contract v2.
 * @returns {object} The bus (engine/commands/bus.mjs).
 */
export function EngineCommandBus()
{
    return bus();
}

/** Seeded random streams (src/engine/rng.js createRng). */
export const CreateRng = routed(HANDLER.createRng);

/** A combat for a run (src/engine/runCombat.js createRunCombat). */
export const CreateRunCombat = routed(HANDLER.createRunCombat);

/** Plays one intent in a combat (src/engine/combat.js dispatch). */
export const Dispatch = routed(HANDLER.dispatch);

/** What playing a card costs (src/engine/combat.js cardPlayCosts). */
export const CardPlayCosts = routed(HANDLER.cardPlayCosts);

/** What a card would do if played now (src/engine/combat.js previewCard). */
export const PreviewCard = routed(HANDLER.previewCard);

/** A trigger action's amount for an attribute value (src/engine/attributeTriggers.js). */
export const ActionAmount = routed(HANDLER.actionAmount);

/** Rolls a combat's rewards (src/engine/encounters.js RollDynamicCombatRewards). */
export const RollDynamicCombatRewards = routed(HANDLER.rollDynamicCombatRewards);

/** Fits the difficulty curve with real fights (src/engine/crCalibration.js). */
export const CalibrateDifficultyCurveWithCombat = routed(
    HANDLER.calibrateDifficultyCurveWithCombat,
);

/** The calibration config with overrides laid over it (src/engine/crCalibration.js). */
export const ResolveCalibrationConfig = routed(HANDLER.resolveCalibrationConfig);

export { balance as gameBalance } from '../../src/content/balance.js';
export { PartSelectors } from '../../src/model/cardViewsCss.js';
export { COMPOSE_SOURCES } from '../../src/model/composeChoices.js';
export { TriggerEffectRows, TriggerOptionSources, TriggerPredicateRows } from '../../src/model/triggerVocabulary.js';
export { VOCAB_KINDS, VocabEntries } from '../../src/model/ruleVocab.js';

export {
    ExpandLoose,
    ExpandLooseEffects,
    RECIPE_FIELDS,
    RECIPE_KINDS,
    RecipeIndex,
} from '../../src/model/recipes.js';
