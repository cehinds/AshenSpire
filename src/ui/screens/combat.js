import { SetFaceCostCombat, ReleaseFaceCostCombat } from '../../model/faceCosts.js';
import { engravedIcon } from '../components/engravedIcon.js';
import { enemyIntentRead } from '../models/EnemyIntentReadModel.js';
import { mountCombatRangeAction } from '../components/combatRangeAction.js';
import { rangeHitLabel, canChooseRangeRoute } from '../models/CombatRangeActionModel.js';
import { TargetQuote } from '../models/TargetQuoteModel.js';
import { acFor } from '../models/acBadge.js';
import {
    PoiseBarRemaining,
    PoiseNearBreak,
    PoiseLeft,
    PoiseBonusView,
    HealthWardView,
} from '../models/CombatHealthModel.js';
import {
    fixCoreEnabled,
    fixCoreProtectionDescription,
    FixCoreHitRollOff,
    FixCoreCounterStacks,
    FixCoreStackPoolPoints,
    WARD_STATUS_ID,
} from '../../model/fixCoreMechanics.js';
import { poiseHelpText } from '../poiseHelp.js';
import {
    ApplyCombatBeat,
    CaptureCombatDisplay,
    PlayCostEvents,
    RequoteHeldHand,
} from '../models/CombatPlaybackModel.js';
import { PendingCombatTargetPlan, ResolveTargetHudAction } from '../models/CombatTargetingModel.js';
import { combatActionIdentity } from '../models/CombatActionIdentityModel.js';
import { combatStatusPresentationRegistries } from '../models/CombatStatusPresentationModel.js';
import { combatProfileFor } from '../../model/combatCardProfile.js';
import {
    chooseReaction,
    chooseCardPlay,
    AUTOMATION_DEFAULTS,
    reactionAnswer,
    resolveCombatAutomation,
    recordManualReaction,
    manualReactionPicks,
} from '../../model/autoCombatPolicy.js';
import { targetHudMatchup, TARGET_HUD_AURA } from '../models/TargetHudModel.js';
import { mountCombatTargetHud } from '../components/combatTargetHud.js';
import { IsCurrentCombatMount, ObserveCombatMount } from '../components/combatMount.js';
import { CreateCombatPlayback } from '../components/combatPlayback.js';
import { projectCombatIntent as projectIntentUncached } from '../models/CombatIntentProjectionModel.js';
import { flushDeferredIntentClears } from '../models/CombatIntentProjectionModel.js';
import { ProjectPlannedFollowUpDamage } from '../models/CombatIntentProjectionModel.js';
import { combatIntentPresentation, SameStanceNumbers } from '../models/CombatIntentModel.js';
import {
    createFollowMemo,
    CreateFollowUpReduction,
    PromoteFollowUpRow,
} from '../models/IntentFollowUpModel.js';
import { SnapshotIntentShift, AnimateIntentShift } from '../components/intentShift.js';
import { stackedEnemyReactionIntent } from '../models/ReactionIncomingModel.js';
import { formationOccupancy } from '../../model/formationOccupancy.js';
import {
    FormationGridOptionEnabled,
    ReactionToggleEnabled,
} from '../../model/combatToolOptions.js';
import {
    combatRangeRanks,
    applyRangeRankEvent,
    rangeRanksFromSnapshot,
    rangeRankSnapshot,
    StageRangeRanks,
} from '../models/CombatRangeRankModel.js';
import { projectEnemyBurdenHand } from '../models/EnemyBurdenModel.js';
import { hasCardChoice, zoneCandidates } from '../../engine/cardZones.js';
import { foundationStandin } from '../components/foundationStandin.js';
import { gameModule } from '../../model/gameProfile.js';
import { previewEnemyAction } from '../../engine/enemyActionPreview.js';
import { combatStatRows as statRows } from '../models/CombatantStatRows.js';
import { enemyDeckInspection } from '../models/EnemyDeckInspectionModel.js';
import { editingLocked, markArmourySeen, noncombatEditing } from '../../model/armouryRules.js';
import { syncArmouryNew } from '../components/runHud.js';
import { figureAnimationsEnabled } from '../../model/gameAnimationPolicy.js';
import { combatWeaponProfilesFor } from '../../model/combatWeaponPresentation.js';
import { enemyActionPose } from '../../model/enemyActionPose.js';
import { enemyStanceCategory } from '../../model/enemyStancePose.js';
import { ratingValue } from '../../model/combatRatings.js';
import { openCollectibleInspection } from '../components/collectibleCard.js';
import {
    combatantInfo,
    combatantIntent,
    playerActionIntent,
    setPlayerActionManeuver,
    SetPlayerFlux,
    SetPlayerAdvanced,
    RESTING_PLAYER_ACTION,
    selectCombatantInfo,
} from '../components/combatantOverhead.js';
import { PlayerFluxView } from '../models/StanceBenefitModel.js';
import { ElementFluxRules } from '../../engine/elementFlux.js';
import { inPreparedStance } from '../../model/focusMana.js';
import { combatBackdropHtml, syncBackdropFlag } from '../components/environmentArt.js';
import { markSpriteArt } from '../components/spriteArtFlags.js';
import { alternativeCompanionIcon } from '../alternativeArt.js';
import { targetLayer } from '../models/TargetLayerModel.js';
import { cardAffectsEnemies, hitBadgeTargetIds } from '../../model/hitBadge.js';
import { cardTargetPlan, forbiddenCardDrop, upcastNextStep } from '../../model/cardTargets.js';
import { renderEnemyTargetPicker } from '../components/enemyTargetPicker.js';
import {
    touchPoint,
    recordFlickPoint,
    flickVerdict,
    nearestFlickTarget,
} from '../models/TouchFlickModel.js';
import { combatEffectAngle } from '../combatEffectDirection.js';
import {
    combatEffectPlan,
    combatEffectTags,
    combatEffectTargetIds,
    EnemyCastEffectPlan,
} from '../../model/combatEffects.js';
import { decorateCombatEffects, presentationTargetIds } from '../../model/combatEffectEvents.js';
import { playCombatEffectPlan } from '../combatEffectSprites.js';
import { DecorateRecipientEffects, CreateRecipientEffectState } from '../recipientEffectEvents.js';
import {
    PlayRecipientEffectLayers,
    PrewarmCombatRecipientEffects,
    ClearRecipientEffects,
} from '../recipientEffectSprites.js';
import { playCardEffectLayers } from '../cardEffectLayers.js';
import { createToast } from '../components/toast.js';
// src/ui/screens/combat.js — the combat screen (SPEC §7.2–7.4, mockup:
// docs/mockups/combat-screen.svg)
//
// Renders strictly from combat state; animates from dispatch events. Every
// number displayed comes from previewCard / previewIntent — no math here.

import {
    dispatch as engineDispatch,
    previewCard as enginePreviewCard,
    previewIntent,
    getEntity,
    cardChoicePlan,
    previewCardHit,
} from '../../engine/combat.js';
import { createPreviewMemo, fightPrewarmJobs } from '../models/PreviewMemoModel.js';
import { decorateCombatRoundsScreen } from '../components/combatRoundsScreen.js';
import { enemyPlanActions, multiActionOn } from '../../engine/normalPreview.js';
import { followUpSymbols, perceptionLevel, readStage } from '../models/CombatRoundsScreenModel.js';
import { discardCandidates } from '../../engine/abilityRiders.js';
import { combatLogEntries } from '../../model/combatLog.js';
import { combatToolsModel, COMBAT_LOG_DEFAULT_SIZE } from '../models/CombatToolsModel.js';
import { mountCombatTools, closeCombatFullLog } from '../components/combatTools.js';
import { createReactionNote, latestReactionNote } from '../components/reactionNote.js';
import { projectEnemyKnowledge } from '../../model/enemyKnowledgeView.js';
import { knowledgePredictionModel } from '../../engine/enemyKnowledge.js';
import { openCardChoiceModal } from '../components/cardChoiceModal.js';
import { AutoCardChoice } from '../../model/cardChoices.js';
import { openUpcastChoice, upcastChoicePlan } from '../components/upcastChoice.js';
import { openDiscardChoiceModal } from '../components/discardChoiceModal.js';
import {
    openReactionChoiceModal,
    committedReactionStack,
    reactionStackEntryName,
    stackedCardIds,
} from '../components/reactionChoiceModal.js';
import { combatIntentStance } from '../../model/combatIntentVisibility.js';
import { resolveCard } from '../../model/registries.js';
import { runHandRules } from '../../model/handRules.js';
import { runClassIdentity } from '../../model/classCard.js';
import { CharacterDisplayName } from '../../model/characterName.js';
import { characterLevel } from '../../model/levelup.js';
import { cardKind } from '../../model/tree.js';
import { DRAW_PILE_MODAL_KIND, openPileModal, openSpentPileModal } from '../components/piles.js';
import { resolveActionAnimation } from '../../model/actionAnimation.js';
import { enemyMoveCards } from '../../model/enemyMoveCards.js';
import { EnemyDefinitionOf, EnemyMoveOf, EnemyEventMoveOf } from '../../model/enemyMoveSet.js';
import { enemyMoveDamage } from '../../model/state.js';
import { variableIntentDamage } from '../../model/intentDamage.js';
import { ART_REDRAW_EVENT } from '../highResArt.js';
import { tagService } from '../../model/tagService.js';
import { reducedMotionRequested } from '../motion.js';
import { effectsOff } from '../performance.js';
import { stageFor } from '../services/PoseAnimator.js';
import { attachTooltip, hideTooltip, showTooltipFor, esc } from '../components/tooltip.js';
import { combatantDetailBody, combatantInspectorLayout } from '../components/combatantInspector.js';
import { activeCombatAbilities } from '../components/combatAbilities.js';
import { combatStanceRow, preparedEvadeRow } from '../../model/combatTacticsDisplay.js';
import { tagSymbolSvg } from '../components/cardTagSymbols.js';
import { tooltipHelp } from '../../content/tooltipHelp.js';
import { helpText, resolveTooltipSettings } from '../../model/tooltipSettings.js';
import { configureTooltipGlossary } from '../components/tooltipGlossary.js';
import { relicText, renderCard } from '../components/card.js';
import { DragFaceQuote, DragFaceTargetId } from '../models/DragFaceModel.js';
import { enemySprite, playerSprite, spritesAreEnabled } from '../assets.js';
import {
    CardAsEnteredStance,
    createStanceLedger,
    holdsChosenStance,
    kindForCard,
    stanceForCard,
} from '../../model/alternativeStance.js';
import {
    selectedWeaponCounterOrigins,
    selectedWeaponSequence,
    selectedWeaponSequenceTiming,
} from '../../model/selectedWeaponSequences.js';
import {
    selectedWeaponStanceFor,
    selectedWeaponReactionFor,
    selectedWeaponCounterFor,
} from '../../model/selectedWeaponStances.js';
import {
    animateEvents,
    playEventCues,
    playTimeline,
    anchorLocalBox,
    viewportLocalBox,
    clampBox,
    VIEWPORT_ORIGIN,
} from '../fx.js';
import {
    ANIM_SPEEDS,
    COMBAT_TIMING,
    actionPacing,
    getAnimSpeed,
    reactionPlayMs,
} from '../animationPace.js';
import { figureSpec, equippedPieces, gripOf } from '../../model/loadout.js';
import { resourceAura } from '../combatAura.js';
import { CARD_ACTION_CLASSES } from '../../model/alternativeCardAnimation.js';
import { resolveCombatAnimation, combatRestAfterEvent } from '../../model/combatAnimation.js';
import {
    resolveCombatPose,
    readinessAfterEvent,
    bloodRiteReaction,
} from '../../model/combatPose.js';
import {
    isReaverAttackEligible,
    playReaverAttack,
    preloadReaverAttackFrames,
    reaverAttackTiming,
} from '../reaverAttack.js';
import {
    MENU,
    statusTooltipText,
    statusInstancePresentation,
    statusInstanceSemanticAttrs,
} from '../uiContent.js';
import {
    openQuickNav,
    closeQuickNav,
    quickNavMode,
    saveAction,
    lockEquipmentRows,
} from '../components/quicknav.js';
import { sfx } from '../sfx.js';
import { setData, setAttr as setAttrIfChanged } from '../domWrite.js';
import { haptic } from '../haptics.js';
import { mountTutorial } from '../components/tutorial.js';
import { veilIsOpen, OVERLAY_CLOSED_EVENT, SETTINGS_SETTLED_EVENT } from '../components/veil.js';
import {
    focusElement,
    focusFirst,
    matchAction,
    actionDestinationForEvent,
    isEngaged,
    keyLabel,
    padLabel,
    hasGamepad,
    actionHint,
} from '../input.js';
import { clearTargetSilhouettes, renderTargetSilhouette } from '../components/friendlyTargets.js';
import { friendlyTargetMode, friendlyTargetPlan } from '../../model/friendlyTargets.js';
import { hintBarHtml, setHintMode } from '../components/hints.js';
import { dlog, registerConsoleSnapshot, openConsoleLog } from '../debuglog.js';
import { mountCombatDebugButton } from '../components/combatDebugButton.js';
import { modalOpen } from '../modalState.js';
import { mountEquipment } from './equipment.js';
import { trackGesture } from '../gesture.js';
import { ArmLongPress } from '../pressable.js';
import { KeepIntentRowsInside } from '../components/intentRowFit.js';
import { finishCardDrag } from '../cardDragEnd.js';
import { resourceBars } from '../components/resbars.js';
import { combatHealthRow, ApplyPoiseBonus, ApplyHealthWard } from '../components/combatHealth.js';
import { protectionPresentation } from '../../model/blockPresentation.js';
import { renderArcaneExposure, arcaneExposureReceipt } from '../components/arcaneExposure.js';
import { resourceBarPlan, resourceDomains } from '../../model/resources.js';
import { combatVitals } from '../models/StaminaOrbModel.js';
import { beatArmer } from '../../framework/optionDecision.js';
import { mountRelicRail } from '../components/relicRail.js';
import { t, UiFullText } from '../strings.js';
import { weaknessTraitRows } from '../../model/enemyWeaknessRules.js';
import { StanceWeaknessChip, weaknessChips } from '../components/weaknessChips.js';
import { StanceWeaknessFor } from '../../model/stanceWeakness.js';
import { StanceBenefitRules } from '../../engine/stanceBenefits.js';
import {
    discoveredWeaknesses,
    recordWeaknessDiscoveries,
    PreviewWithUnknownWeaknessesMarked,
} from '../../model/weaknessDiscovery.js';
import { armHold, holdMs } from '../components/holdconfirm.js';
import { mountHand } from '../components/hand.js';
import { hudShellHtml } from '../components/hudmeta.js';
import { RunHudViewModel } from '../viewModels/RunHudViewModel.js';
import { combatantFrame, updateCombatantSlots } from '../components/combatantFrame.js';
import { statureFor } from '../components/stature.js';
import {
    UI_COMPONENTS as UI,
    uiComponentAttrs,
    markUiComponent,
} from '../components/uiComponents.js';
import { wireHudQuickSettings } from '../components/hudQuickSettings.js';
import { battlefieldStageModel } from '../models/BattlefieldStageModel.js';
import { wireBattlefieldStage } from '../components/battlefieldStage.js';
import { wireframeUi } from '../../content/wireframeUi.js';
import { uiConfig } from '../../config/generated/ui.js';
import { iconTray, setIconTrayOverflow, trayIcon } from '../components/iconTray.js';
import { planCombatantStack } from '../models/CombatantStackModel.js';
import { meterRowSelectedOnly } from '../models/CombatantMeterModel.js';
import { wireCombatLayout } from '../components/combatLayout.js';
import {
    actionsTipHtml,
    drawTipHtml,
    SPENT_TIP_HTML,
    POTIONS_TIP_HTML,
    combatActionRowHtml,
    combatPotionRows,
    openCombatPotions,
    paintCombatActionCounts,
    paintEndTurnKey,
    PaintEndTurnWarning,
    renderCombatPotionTray,
    setPotionRevealTiming,
} from '../components/combatActionRow.js';
import { intentVisible } from '../models/CombatOverlayModel.js';
import {
    el,
    meter,
    meters,
    pill,
    labelStack,
    keycap,
    glyph,
    iconButton,
    button,
    html,
    openModal,
} from '../kit/index.js';
import { clearSelection, onSelectionChange } from '../components/cardSelection.js';
import { wireFormationMovement } from '../components/formationMovement.js';
import { formationGridHtml } from '../components/formationGrid.js';
import { formationMovePlan } from '../../model/formationMovement.js';
import { discardChoicePlan } from '../../engine/handRules.js';
import { openHandDiscard } from '../components/handDiscard.js';
import { evalPredicate } from '../../engine/triggers.js';
import { summarizeCardOption } from '../models/CardOptionSummaryModel.js';
import { resolveCombatCard } from '../../engine/combatExpansion.js';
import { PlayConditionReachable, PlayConditionTargetPlan } from '../../engine/cardBehavior.js';
import { resolvePlayedCombatCard } from '../models/PlayedCombatCard.js';
import { UpcastingOffered, UPCASTING_ENABLED } from '../../model/upcasting.js';
import { controlGate, recoveryControls } from '../../engine/combatStatusControl.js';
import { proposalCardPlan } from '../../engine/proposalStatusRuntime.js';
import { ashenBlightBarHtml, openAshenBlightMilestone } from '../components/ashenBlight.js';
import { NonlethalHpRefusal } from '../../model/cardHpCost.js';
import { PoiseEnabled } from '../../model/simpleCombatFlags.js';

// The upcast prompt after choosing a target is off (owner, 2026-11-20: the Ask to upcast setting was
// dropped; Core 2 never offered it). Turning it on is this one edit.
const ASK_TO_UPCAST_AFTER_TARGET = false;
const POISE_RESOURCE = 'poise';
const POISE_LABEL = 'Poise';

// The inspector's Poise row (Poise left); none while stagger.poise is off.
function inspectorPoiseRows(
    combat,
    view,
    entity,
)
{
    if (!PoiseEnabled(combat))
    {
        return [];
    }
    return [
        {
            label: POISE_LABEL,
            ...PoiseLeft(view, entity),
        },
    ];
}
// The event types that move the displayed hand between beats — the same four
// applyBeatToDisp() reads. Kept beside that switch's contract, not typed twice.
const HAND_BEAT_EVENTS = new Set(['cardDrawn', 'cardPlayed', 'cardDiscarded', 'cardExhausted']);
// A beat that can change who stands where or how big a figure is: only these
// ask the battlefield for its expensive geometry refit. A hit, a heal, a
// status or a resource change moves no one.
const GEOMETRY_BEAT_EVENT =
    /Spawn|Summon|Died|Defeated|Moved|Formation|Transform|Phase|Fled|Revive|Resurrect|Swap|combatEnded/i;

// THE POSITIONAL CARD KEYS (SPEC §7.3, §9 M4), as a pure mapping so it can be
// tested without a DOM. `1`–`9` name hand slots 1–9 and `q`/`Q` names slot 10
// (the hand caps at 10). While a card or flask is armed (`targeting`), a DIGIT
// names the Nth LIVING enemy instead; Q never targets, so it falls through to
// slot 10. Returns null for a key that is not a card key (the caller leaves the
// event alone); otherwise one of
//   { kind: 'select', index }  arm/play hand slot `index` (0-based)
//   { kind: 'target', index }  commit the armed card/flask on living enemy `index`
//   { kind: 'none' }           a card key with nothing under it: swallowed, no-op
export function cardHotkeyAction(key, { targeting = false, handSize = 0, livingEnemies = 0 } = {})
{
    const index = /^[1-9]$/.test(key) ? Number(key) - 1 : key === 'q' || key === 'Q' ? 9 : -1;
    if (index < 0)
    {
        return null;
    }
    if (targeting && index < 9)
    {
        return index < livingEnemies ? { kind: 'target', index } : { kind: 'none' };
    }
    return index < handSize ? { kind: 'select', index } : { kind: 'none' };
}

// Last markup written into a render-owned host. Kept per node (not in a `let` inside mountCombat: render()
// runs before that function's later declarations on the first paint).
const expansionControlsHtml = new WeakMap();
const topbarWrites = new WeakMap();

export function mountCombat(app, {
    registries,
    run,
    combat,
    meta,
    onEnd,
    showTutorial,
    onTutorialDone,
    onSettings,
    onSettingsChange,
    onMenu,
    onSave,
    onQuit,
    onLoad,
    onQuitWithoutSave,
    onArmoury,
    onEditDeck = null,
    enemyAppearance = {},
    quickControls = {},
    readSettings = () => meta.settings || {},
    opening = false,
})
{
    // One preview per (card, target, ranks) until the fight next changes: see
    // PreviewMemoModel. The fight changes only through dispatch and the Classic
    // cell normalisation below.
    registries = combatStatusPresentationRegistries(registries, combat);
    const configuredArt = run.gameProfile?.foundation?.mode === 'configured';
    const profileArt = (render, options) =>
    {
        if (configuredArt && !gameModule(run, 'art'))
        {
            return foundationStandin(options);
        }
        const figure = render();
        if (configuredArt)
        {
            figure.addEventListener('error', () =>
            {
                figure.replaceChildren(foundationStandin(options));
                // The stand-in has no painted stage: re-read the host's art flags.
                markSpriteArt(figure.closest?.('.sprite'));
            }, { capture: true, once: true });
        }
        return figure;
    };
    const profilePlayerSprite = (customization, classId, armourId, presentation) =>
        profileArt(
            () =>
                playerSprite(
                    customization,
                    classId,
                    configuredArt ? 'default' : armourId,
                    presentation,
                ),
            { enemy: false },
        );
    const profileEnemySprite = (definition, entity) =>
        profileArt(
            () => enemySprite(definition, entity),
            {
                enemy: true,
                width: registries.balance.ui.spriteTiers[definition.size || 'medium'].w,
                height: registries.balance.ui.spriteTiers[definition.size || 'medium'].h,
            },
        );
    // Weakness discovery (SPEC 5.3): a card preview uses every weakness the play will use, so its number is true, but it never names one the
    // player has not discovered: the preview runs with those rows marked hidden (restored at once) and the breakdown reads "Unknown weakness".
    const knownWeaknesses = enemy =>
        discoveredWeaknesses(enemy.weaknesses, run.weaknessDiscovery, enemy.enemyId);
    const previewWithKnownWeaknesses = (target, ...args) =>
        PreviewWithUnknownWeaknessesMarked(
            enginePreviewCard,
            target,
            run.weaknessDiscovery,
            ...args,
        );
    const previewMemo = createPreviewMemo({
        combat,
        preview: previewWithKnownWeaknesses,
        dispatch: engineDispatch,
    });
    const { dispatch, previewCard: memoPreviewCard } = previewMemo;
    // An enemy's projected intent reads only the fight, so it is kept like a preview until the next change.
    const projectCombatIntent = (target, enemyId) =>
        target === combat
            ? previewMemo.memo(`project:${enemyId}`, () => projectIntentUncached(target, enemyId))
            : projectIntentUncached(target, enemyId);
    function previewCard(target, instanceId, targetId, ranks, options)
    {
        return memoPreviewCard(target, instanceId, targetId, ranks, {
            rangeRoute: rangeRoutesByCard.get(instanceId) ?? 'advance',
            ...options,
        });
    }
    // A SPENT BEAT BELONGS TO THE SCREEN THAT SPENT IT. cardSelection is a
    // page-wide store, and nothing in production ever emptied it — so a card
    // whose `i` had been read kept its first beat for the life of the page, and
    // meeting the same logical id on a later surface handed that surface a card
    // already one beat in: its first touch acted instead of selecting.
    clearSelection();
    // Start decoding impact sprites now; never awaited, so the fight is not delayed.
    void PrewarmCombatRecipientEffects();
    SetFaceCostCombat(combat); // pile faces (no preview) are priced by this fight's stance and loadout, as the hand is
    configureTooltipGlossary(registries);
    // THE ONE DOOR for every action on this screen that the second-beat table has
    // ruled on. This screen names actions; it does not know what a hold is and it
    // does not decide which of its buttons deserve one (model/secondbeat.js).
    const arm = beatArmer(meta, registries);
    // Declared here, assigned where End Turn is wired. `renderControls` re-dresses
    // it every frame and runs before that line on the first paint, so it must be
    // a `let` that reads null rather than a `const` in its temporal dead zone —
    // which throws, and would throw on the FIRST RENDER OF EVERY FIGHT.
    let endTurnBeat = null;
    let autoCombatTimer = null;
    let autoCombatPausedUntil = 0;
    let autoArmedReaction = null;
    let formationMovement = null;
    const previewParams = new URLSearchParams(window.location.search);
    const previewSceneId = previewParams.get('shot') === 'combat'
        ? previewParams.get('shotScene')
        : null;
    app.innerHTML = `
    <div class="combat" data-layout="formation" data-turn="player">
      <!-- ONE HUD SHELL: map and combat supply state to hudShellHtml; neither
           screen owns row order, placement hooks, or a second copy of chrome. -->
      ${
          hudShellHtml(RunHudViewModel({
              place: 'combat',
              cinders: run.cinders,
              act: run.actNumber,
              actTotal: run.actNumber > 3 ? null : 3,
              floor: run.floor,
              floorTotal: run.mapGraph?.floors ?? null,
              seed: run.seedString,
              identity: { className: runClassIdentity(registries, run).name },
              controls: {
                  armouryId: 'combat-armoury',
                  menuId: 'combat-menu',
                  menuHint: actionHint('menu'),
              },
              // The settings bag. `presentation` went with the fullscreen/music pair,
              // and the band's compact/expanded grip went on 2026-09-11; nothing in
              // the bag steers the HUD now, the parameter keeps the callers' shape.
              quickSettings: { settings: meta.settings || {} },
              overlayHtml: '<div class="combat-blight-hud" aria-live="polite"></div>',
          }))
      }
      ${combatBackdropHtml(run, previewSceneId)}
      <div class="field" ${uiComponentAttrs(UI.battlefieldStage)}>
        ${formationGridHtml()}
        <div class="turn-ribbon" role="status" aria-live="polite">Player Turn</div>
        <div class="turn-skip-hint" aria-hidden="true">${t('combat.skipHint')}</div>
        <div class="player-zone"></div>
        <div class="enemy-row"></div>
        <div class="combat-expansion-controls" aria-live="polite"></div>
      </div>
      <div class="hand-area">
        <div class="hand-overlay" ${uiComponentAttrs(UI.playerHandTray)} data-paging="false">
          ${
              html(
                  iconButton({
                      glyph: '‹',
                      label: 'Previous card',
                      className: 'hand-page hand-prev',
                      attrs: { 'data-focusable': '', hidden: '', 'aria-controls': 'combat-hand' },
                  }),
              )
          }
          <!-- The strip itself — cards, fan, key hints, the inspect hold, the
               overlap arm and the Law 5 exemption — is components/hand.js, THE
               one hand renderer (both surfaces; the exemption's home is
               src/ui/handAxis.js). This screen supplies only the viewer half:
               live previewCard entries off the paced snapshot, and the local
               dispatch wiring (wireCardInput). -->
          <div class="hand" id="combat-hand"></div>
          ${
              html(
                  iconButton({
                      glyph: '›',
                      label: 'Next card',
                      className: 'hand-page hand-next',
                      attrs: { 'data-focusable': '', hidden: '', 'aria-controls': 'combat-hand' },
                  }),
              )
          }
        </div>
        <!-- THE ACTION ROW: components/combatActionRow.js, the one footer
             both boards mount. -->
        ${combatActionRowHtml()}
        <!-- Context hints: the strip is mounted for its readers but stays hidden
             on this screen — the action row carries every key it would name. -->
        ${hintBarHtml('combat').replace('<div class="hint-bar', '<div hidden class="hint-bar')}
      </div>
      <div class="fx-layer"></div>
      <svg id="target-arrow" width="100%" height="100%" style="display:none">
        <line x1="0" y1="0" x2="0" y2="0" stroke="var(--gold)" stroke-width="3" stroke-dasharray="8 6"/>
      </svg>
    </div>`;

    wireHudQuickSettings(app, { settings: meta.settings || {}, onSettingsChange });

    const $ = (sel) => app.querySelector(sel);
    const combatEl = $('.combat');
    const isCurrentMount = () => IsCurrentCombatMount(app, combatEl);
    syncBackdropFlag(combatEl);
    const combatToolsState = { open: false, size: COMBAT_LOG_DEFAULT_SIZE, followLatest: true };
    const combatTools = mountCombatTools(combatEl, {
        state: combatToolsState,
        readSettings,
        gridOption: FormationGridOptionEnabled(run),
        reactionToggle: ReactionToggleEnabled(run),
        onGridToggle: enabled =>
            onSettingsChange?.({ 'gameConfig.presentation.showFormationGrid': enabled }),
        readAuto: () => resolveCombatAutomation(readSettings()).enabled,
        onAutoToggle: async enabled =>
        {
            // Same write the Settings row makes. A refused write rolls the setting back, so repaint from readSettings().
            try
            {
                await onSettingsChange?.({ autoCombat: enabled });
            }
            catch (error)
            {
                console.warn('[combat] auto combat preference refused:', error.message);
            }
            finally
            {
                if (combatEl.isConnected)
                {
                    renderCombatTools();
                    scheduleAutoCombat();
                }
            }
        },
        onViewChange: () => renderCombatTools(),
        onToggle: enabled =>
        {
            try
            {
                dispatch(combat, { type: 'setReactions', enabled });
            }
            catch (error)
            {
                console.warn('[combat] reaction preference refused:', error.message);
            }
            render();
        },
    });
    // Debug mode: a Console button that lives outside the combat input pipeline.
    const debugButton = mountCombatDebugButton(combatEl, { readSettings });
    // Menu > Settings can change Auto combat behind this screen; repaint the footer switch when the overlay closes.
    const repaintAutoSwitch = () =>
    {
        if (isCurrentMount())
        {
            renderCombatTools();
            scheduleAutoCombat();
        }
        else
        {
            window.removeEventListener(OVERLAY_CLOSED_EVENT, repaintAutoSwitch);
            window.removeEventListener(SETTINGS_SETTLED_EVENT, repaintAutoSwitch);
        }
    };
    window.addEventListener(OVERLAY_CLOSED_EVENT, repaintAutoSwitch);
    window.addEventListener(SETTINGS_SETTLED_EVENT, repaintAutoSwitch);

    // "No reaction: why", above the Reaction switch, for notes logged from now on.
    const reactionNote = createReactionNote();
    let reactionNoteSeen = combat.eventLog.length - 1;
    const potionReveal = resolveTooltipSettings(meta.settings);
    const actionRow = $('.combat-action-row');
    // User interaction yields the automation seat immediately. A later idle
    // check re-evaluates current settings and all legal-action guards.
    // The reaction modal mounts under document.body, outside combatEl, so the pause
    // listens at document level while this combat is mounted.
    const pauseAutoCombat = () =>
    {
        autoCombatPausedUntil = performance.now() + 1000;
    };
    document.addEventListener('pointerdown', pauseAutoCombat, true);
    document.addEventListener('keydown', pauseAutoCombat, true);
    setPotionRevealTiming(actionRow, potionReveal);
    // The bar ceilings, DERIVED from the content (classes + equipment for the
    // player surface, plus every enemy for the under-model one) rather than typed.
    // Once per mount: it is a fact about the content, not about the frame.
    const resDomains = resourceDomains(registries);
    const targetHud = mountCombatTargetHud(combatEl, {
        onActivate: activateTargetHud,
        canInspect: () =>
            !busy && !enemyPlayback && !combat.result && !combat.pendingReaction && !veilIsOpen(),
    });
    const battlefieldStage = wireBattlefieldStage(
        $('.field'),
        battlefieldStageModel(registries.balance.ui.combatantStage),
    );
    const combatLayout = wireCombatLayout(combatEl);
    let playerRest = 'idle';
    const heldStances = createStanceLedger();
    // The player's last confirmed card kind: the at-rest intent glyph above the head.
    const heldKinds = createStanceLedger(kindForCard);
    const heldCards = createStanceLedger(card => card);
    // A loaded fight starts with empty ledgers: rebuild each seat's last stance from the restored cardPlayed receipts.
    heldKinds.replay(
        combat.eventLog,
        receipt =>
            receipt.cardInstance
                ? CardAsEnteredStance(
                    resolveCombatCard(combat, receipt.cardInstance),
                    combat.eventLog,
                    receipt,
                )
                : undefined,
    );
    // The replay has no turn-start reset: a reload after a Poise break must not bring back the stance the engine already ended.
    if (!holdsChosenStance(combat.player))
    {
        heldKinds.reset('player');
    }
    function smashProfile()
    {
        return combatWeaponProfilesFor({
            classId: run.class,
            armourId: figureSpec(registries, run.loadout, run.class).armourId,
            grip: gripOf(registries, run.loadout, run.class),
        }).smashProfile;
    }
    function selectedProfile()
    {
        return combatWeaponProfilesFor({
            classId: run.class,
            armourId: figureSpec(registries, run.loadout, run.class).armourId,
            grip: gripOf(registries, run.loadout, run.class),
        }).weaponProfile;
    }
    function playerStance(def)
    {
        return selectedWeaponStanceFor({
            profile: selectedProfile(),
            stance: def ? stanceForCard(def) : heldStances.get(),
            card: def || heldCards.get(),
            entity: dv(combat.player),
        });
    }
    let readinessOrder = [];
    let visualPlans = new Map();
    const barrierVisuals = new Map();
    const recipientVisualState = CreateRecipientEffectState();
    let appliedVisualEvents = new Set();
    function applyVisualEvents(events)
    {
        for (const event of events)
        {
            if (appliedVisualEvents.has(event))
            {
                continue;
            }
            appliedVisualEvents.add(event);
            heldStances.accept(event, visualPlans.get(event.cardInstanceId)?.stanceCard);
            heldKinds.accept(event, visualPlans.get(event.cardInstanceId)?.stanceCard);
            heldCards.accept(event, visualPlans.get(event.cardInstanceId)?.stanceCard);
            // The held glyph and pose follow the last card played, but a Poise break ends the real stance at this turn start:
            // with none held by the engine, show the resting mark instead of a Smash the player no longer stands in.
            if (event.type === 'playerTurnStart' && !holdsChosenStance(combat.player))
            {
                heldStances.reset('player');
                heldKinds.reset('player');
                heldCards.reset('player');
            }
            playerRest = combatRestAfterEvent(
                playerRest,
                event,
                'player',
                visualPlans.get(event.cardInstanceId),
            );
            readinessOrder = readinessAfterEvent(readinessOrder, event, 'player');
        }
    }
    if (typeof window !== 'undefined')
    {
        window.__combat = combat; // debug handle
    }
    let playbackEvents = [], playbackCounterOrigins = new Set();
    function selectedCounterOrigins(events)
    {
        if (!selectedProfile())
        {
            return new Set();
        }
        return selectedWeaponCounterOrigins(events, event =>
        {
            if (event.sourceId !== 'player' || !event.cardId)
            {
                return false;
            }
            const card = resolvePlayedCombatCard(
                combat,
                event,
                event.cardInstance || { cardId: event.cardId },
            );
            const kind = selectedWeaponCounterFor(
                card,
                selectedProfile(),
                registries.cards.get(event.cardId),
            );
            return kind && stageFor(fxCtx.anchorFor(event.sourceId))?.poses?.includes(kind);
        });
    }
    const fxCtx = {
        layer: $('.fx-layer'),
        figureAnimations: figureAnimationsEnabled(run),
        reactionForReceipt: event =>
        {
            if (fxCtx.figureAnimations === false)
            {
                return null;
            }
            const kind = selectedWeaponReactionFor(event, selectedProfile());
            if (playbackCounterOrigins.has(event) && ['fully-defended', 'evade'].includes(kind))
            {
                return null;
            }
            const stage = kind && stageFor(fxCtx.anchorFor(event.targetId));
            // dispatch(endTurn) resolves the whole enemy batch before its receipts are
            // played. Final model state therefore cannot suppress an earlier evade or
            // guard break. Only the reaction emitted after the batch's lethal HP loss
            // belongs to the defeated beat. Use the decorated playback batch: defense
            // presentation may clone a receipt without changing its resolved outcome.
            const eventIndex = playbackEvents.indexOf(event);
            const lethalLossIndex = combat.player.alive === false
                ? playbackEvents.findLastIndex(row =>
                    row.type === 'hpLost' && row.targetId === event.targetId
                )
                : -1;
            const defeatedBeat = kind === 'guard-break' && lethalLossIndex >= 0
                && eventIndex > lethalLossIndex;
            if (!kind || defeatedBeat || !stage?.reactionPoses?.includes(kind))
            {
                return null;
            }
            return () =>
            {
                const current = stageFor(fxCtx.anchorFor(event.targetId));
                current?.reactPose?.(
                    kind,
                    reactionPlayMs(current, kind, { reduced: reducedMotionRequested() }),
                );
            };
        },
        reactionTimingForReceipt: (event, speed) =>
        {
            const kind = selectedWeaponReactionFor(event, selectedProfile());
            if (!kind || playbackCounterOrigins.has(event))
            {
                return speed.reactionMs;
            }
            const stage = stageFor(fxCtx.anchorFor(event.targetId));
            return stage?.reactionPoses?.includes(kind)
                ? stage.reactionTiming?.(kind, speed)?.totalMs || speed.reactionMs
                : speed.reactionMs;
        },
        combatEl,
        // True while the enemies' turn is on screen, so the rest of a turn resumed after a reaction keeps the enemy pacing.
        isEnemyPlayback: () => enemyPlayback,
        anchorFor: (id) =>
            combatEl.querySelector(`[data-eid="${id}"] .sprite`)
            || combatEl.querySelector(`[data-eid="${id}"]`),
        // A damage float sizes by the hit's share of this max HP (ui/fx.js dmgClass).
        maxHpFor: (id) => (getEntity(combat, id) || {}).maxHp || 0,
        relicAnchor: (relicId) => combatEl.querySelector(`[data-relic-id="${relicId}"]`),
        orb: () => combatEl.querySelector('.energy-orb'),
        // #61: fx beats read a proc row's display data (name/tint/icon) through
        // this accessor — one home, the status def itself, with the WORDS
        // resolved through the framework term overlay.
        statusInfo: (sid) =>
            registries.frameworkTerms.withStatusWords(registries.statuses.get(sid)),
        // playTimeline reads this before arming its watchdog, so it must not throw.
        maxActorAnimationMs: (speed) =>
        {
            try
            {
                if (selectedProfile())
                {
                    return selectedWeaponSequenceTiming(
                        selectedWeaponSequence('counter-guard'),
                        speed,
                    ).totalMs;
                }
                if (CARD_ACTION_CLASSES.includes(run.class))
                {
                    return speed.lungeMs;
                }
                const animation = combatEquipmentAnimationForLoadout(
                    registries,
                    run.loadout,
                    run.class,
                );
                return Math.max(
                    reaverAttackTiming(speed).totalMs,
                    ...Object.keys(animation?.references || {}).map(role =>
                        animationTiming(animation, role, speed)?.totalMs || 0
                    ),
                );
            }
            catch (e)
            {
                console.warn('[combat] actor animation budget failed:', e && e.message);
                return speed.lungeMs;
            }
        },
        animateActor: (beat, actorEl, speed) =>
        {
            const returned = beat.events.find(event => event.type === 'combatCounterTriggered');
            const played = returned?.sourceKind === 'player'
                ? { ...returned, cardType: 'attack' }
                : beat.events.find(event => event.type === 'cardPlayed');
            const moved = returned?.sourceKind === 'enemy'
                ? { ...returned, kind: 'attack' }
                : beat.events.find(event =>
                    ['enemyMoveStarted', 'combatHitStarted', 'combatContactPrepared'].includes(
                        event.type,
                    )
                );
            if (!played && !moved)
            {
                return null;
            }
            // The actor's motion still owns combat contact. Recipient windup and
            // delivery use its timing estimates, then finish on the visual queue.
            // Skipping or leaving combat clears the entire effect layer.
            const windup = beat.events.map(event => event.recipientWindup).filter(Boolean);
            const withRecipientWindup = animation =>
            {
                const impactMs = animation?.impactMs
                    ?? (animation?.totalMs || 0) * COMBAT_TIMING.windupFraction;
                if (!(impactMs > 0))
                {
                    return animation;
                }
                const circles = windup.map(effect => ({
                    ...effect,
                    durationMs: Math.min(effect.durationMs, impactMs),
                }));
                const contacts = beat.events.flatMap(
                    event => [event.recipientDelivery, ...(event.recipientEffects || [])],
                );
                const deliveries = contacts.filter(effect =>
                    effect?.range === 'reach' && effect.delivery?.durationMs > 0
                ).map(effect =>
                {
                    const durationMs = Math.min(effect.delivery.durationMs, impactMs);
                    return {
                        ...effect,
                        phase: 'delivery',
                        impactShape: effect.impactShape || effect.shape,
                        shape: null,
                        durationMs,
                        delayMs: impactMs - durationMs,
                        delivery: { ...effect.delivery, durationMs },
                    };
                });
                PlayRecipientEffectLayers(fxCtx.layer, [...circles, ...deliveries], {
                    anchorFor: fxCtx.anchorFor,
                    sourceId: beat.actorId,
                });
                return animation;
            };
            // The pre-dispatch hand snapshot retains Powers removed from every pile,
            // and the full instance carries equipment profile tags and upgrades.
            // Resolve it before falling back to a live pile or bare legacy receipt.
            const playedInstance = played
                && (played.cardInstance
                    || disp?.hand.find((card) => card.instanceId === played.cardInstanceId)
                    || findInst(played.cardInstanceId) || { cardId: played.cardId });
            let definition = played
                ? resolvePlayedCombatCard(combat, played, playedInstance)
                : EnemyEventMoveOf(registries, {
                    enemies: combat.enemies,
                    instanceId: moved.sourceId,
                    enemyId: moved.enemyId,
                    moveId: moved.moveId,
                });
            const selectedCounter = returned?.sourceKind === 'player' && definition
                ? selectedWeaponCounterFor(
                    definition,
                    selectedProfile(),
                    registries.cards.get(played.cardId),
                )
                : null;
            if (returned && definition)
            {
                const attackTags = (definition.cardTags || definition.tags || []).filter(tag =>
                    !tag.startsWith('kind:') && !tag.startsWith('maneuver:')
                );
                attackTags.push('maneuver:attack');
                definition = {
                    ...definition,
                    type: 'attack',
                    kindIds: ['classification.attack'],
                    cardTags: attackTags,
                    tags: attackTags,
                };
            }
            const tags = played && definition
                ? (definition.cardTags?.length
                    ? definition.cardTags
                    : tagService(registries).tagsOf('card', definition))
                : definition?.tags || [];
            const stage = stageFor(actorEl);
            let plan = resolveActionAnimation({
                actorId: played ? run.class : moved.enemyId,
                actionId: played ? played.cardId : moved.moveId,
                tags,
                type: played?.cardType,
                intent: moved?.kind,
                availablePoses: stage?.poses || [],
            });
            if (played && definition)
            {
                const grouped = (!returned && visualPlans.get(played.cardInstanceId))
                    || resolveCombatAnimation(
                        {
                            ...definition,
                            cardTags: tags,
                            animationTags: combatEffectTags(registries, definition),
                        },
                        equippedPieces(registries, run.loadout, run.class),
                        {
                            animation: combatEquipmentAnimationForLoadout(
                                registries,
                                run.loadout,
                                run.class,
                            ),
                            classId: run.class,
                            combatExpansionVersion: combat.combatExpansionVersion,
                            counterTriggered: !!returned,
                            action: plan,
                        },
                    );
                const pose = selectedCounter && stage?.poses?.includes(selectedCounter)
                    ? selectedCounter
                    : stage?.setRestPose
                    ? grouped.technique
                    : grouped.group === 'attack'
                    ? 'attack1'
                    : grouped.group === 'defend'
                    ? 'guard'
                    : 'idle';
                plan = {
                    ...plan,
                    ...grouped,
                    pose,
                    spriteEffect: combatEffectPlan({
                        ...definition,
                        cardTags: combatEffectTags(registries, definition),
                    }, played),
                    effectEvents: beat.events,
                    targetId: played.targetId
                        || beat.events.find(e => e.type === 'damageDealt')?.targetId,
                };
                actorEl.dataset.actionGroup = grouped.group;
            }
            if (moved && stage?.enemy)
            {
                const pose = enemyActionPose(moved.kind, plan);
                plan = { ...plan, pose };
            }
            // A spell or a buff glows over the enemy that casts it, as the player's own spell and buff cards do.
            if (moved && !returned)
            {
                const castEffect = EnemyCastEffectPlan({
                    enemyId: moved.enemyId,
                    moveId: moved.moveId,
                    intent: moved.kind,
                    profile: combatProfileFor({
                        ...definition,
                        enemyId: moved.enemyId,
                        moveId: moved.moveId,
                    }),
                });
                if (castEffect)
                {
                    plan = { ...plan, spriteEffect: castEffect, effectEvents: beat.events };
                }
            }
            actorEl.dataset.actionFamily = plan.family;
            actorEl.dataset.actionMotion = plan.motion;
            // The painted Reaver sequence remains the specialized attack renderer.
            // Other actors use existing CSS and only sprite poses they actually ship.
            if (
                beat.actorId !== 'player' || beat.kind !== 'attack' || run.class !== 'reaver'
                || !['slash', 'thrust', 'strike'].includes(plan.family)
            )
            {
                return withRecipientWindup(
                    playFamilyAnimation(
                        actorEl,
                        stage,
                        plan,
                        speed,
                        beat.actorId !== 'player' && beat.kind === 'attack',
                    ),
                );
            }
            const figure = figureSpec(registries, run.loadout, run.class);
            const eligible = isReaverAttackEligible({
                classId: run.class,
                figure,
                customization: run.customization,
                spritesEnabled: spritesAreEnabled(),
            });
            if (eligible && !stage?.animationSetId && !actorEl.querySelector('.painted-outfit'))
            {
                const timing = reaverAttackTiming(speed);
                return withRecipientWindup(
                    fxCtx.figureAnimations === false
                        ? {
                            ...timing,
                            cancel()
                            {},
                        }
                        : playReaverAttack(actorEl, timing),
                );
            }
            return withRecipientWindup(playFamilyAnimation(actorEl, stage, plan, speed));
        },
    };

    function playFamilyAnimation(actorEl, stage, plan, speed, enemyAttack = false)
    {
        const tempo = Number.isFinite(plan.tempo) ? Math.min(2, Math.max(0.25, plan.tempo)) : 1;
        const reach = Number.isFinite(plan.reach) ? Math.min(2, Math.max(0.25, plan.reach)) : 1;
        const direction = actorEl.closest('.enemy') ? -1 : 1;
        // Per-enemy tempo (actionAnimations.json) still scales the swing: the lunge and the frame hold stretch with it,
        // and the hold never drops under the pace floor (COMBAT_TIMING.frameHoldMinMs). Only enemy stages: the player's
        // authored clips ignore the card tempo, and their declared timing must equal the clip that plays.
        const tempoSpeed = tempo === 1 || !stage?.enemy
            ? speed
            : {
                ...speed,
                lungeMs: (Number(speed.lungeMs) || 0) * tempo,
                minFrameMs: Math.max(
                    COMBAT_TIMING.frameHoldMinMs,
                    (Number(speed.minFrameMs) || 0) * tempo,
                ),
            };
        const authoredTiming = stage?.actionTiming?.(plan.pose, tempoSpeed);
        const totalMs = plan.family === 'neutral'
            ? 0
            : authoredTiming?.totalMs ?? Math.round(speed.lungeMs * tempo);
        const target = plan.targetId && fxCtx.anchorFor(plan.targetId);
        const effectTargets = combatEffectTargetIds(
            plan.spriteEffect,
            plan.effectEvents,
            combat.player.id,
        ).map(id => fxCtx.anchorFor(id)).filter(Boolean).map(anchor =>
            anchorLocalBox(fxCtx.layer, anchor)
        );
        const authoredTargets = presentationTargetIds(
            plan.effectEvents,
            combat.player.id,
            plan.spriteEffect?.bindingContext.objectId,
        ).map(id => fxCtx.anchorFor(id)).filter(Boolean).map(anchor =>
            anchorLocalBox(fxCtx.layer, anchor)
        );
        const cancelEffect = playCombatEffectPlan(
            fxCtx.layer,
            anchorLocalBox(fxCtx.layer, actorEl),
            plan.spriteEffect,
            {
                targets: effectTargets,
                authoredTargets,
                duration: Math.max(180, totalMs),
                size: 180,
                actor: actorEl,
                localBox: anchorLocalBox,
                recipientEffects: !plan.effectEvents?.some(event =>
                    Array.isArray(event.recipientEffects)
                ),
            },
        );
        const actionClass = ['slash', 'thrust', 'strike', 'projectile'].includes(plan.family)
            ? 'act-attack'
            : 'act-move';
        const overrides = {
            'animation-duration': totalMs + 'ms',
            '--enemy-attack-duration': totalMs + 'ms',
            '--action-travel': `${direction * 26 * reach}px`,
            '--action-recoil': `${-direction * 12 * reach}px`,
            // Tilt does not grow past reach 1: at reach 2 a sweep swung 48 degrees.
            '--action-tilt': `${direction * 12 * Math.min(reach, 1)}deg`,
            '--action-windup-tilt': `${-direction * 8 * Math.min(reach, 1)}deg`,
            '--action-lift': `${-8 * reach}px`,
        };
        const original = Object.keys(overrides).map((
            name,
        ) => [name, actorEl.style.getPropertyValue(name), actorEl.style.getPropertyPriority(name)]);
        let contactCue = null;
        if (totalMs && fxCtx.figureAnimations !== false)
        {
            // A class that is not on needs no flush to restart its animation.
            if (actorEl.classList.contains(actionClass))
            {
                actorEl.classList.remove(actionClass);
                void actorEl.offsetWidth;
            }
            for (const [name, value] of Object.entries(overrides))
            {
                actorEl.style.setProperty(name, value);
            }
            if (!stage?.ownsMotion)
            {
                actorEl.classList.add(actionClass);
            }
            // A damaging spell still needs its enemy attack drawing; its motion
            // family remains a cast rather than being changed into a melee lunge.
            if (enemyAttack)
            {
                actorEl.classList.add('enemy-attack-pose');
            }
            if (plan.pose)
            {
                stage?.play(plan.pose, totalMs, plan.aura);
                contactCue = stage?.contactCue?.();
            }
        }
        return {
            totalMs,
            contact: contactCue?.contact,
            remainingMs: contactCue?.remainingMs,
            impactMs: authoredTiming?.impactMs
                ?? Math.round(totalMs * COMBAT_TIMING.windupFraction),
            hold: (ms) =>
            {
                if (fxCtx.figureAnimations !== false)
                {
                    stage?.hold?.(ms);
                }
            },
            cancel: () =>
            {
                if (fxCtx.figureAnimations === false)
                {
                    cancelEffect();
                    return;
                }
                actorEl.classList.remove(actionClass);
                if (enemyAttack)
                {
                    actorEl.classList.remove('enemy-attack-pose');
                }
                for (const [name, value, priority] of original)
                {
                    if (value)
                    {
                        actorEl.style.setProperty(name, value, priority);
                    }
                    else
                    {
                        actorEl.style.removeProperty(name);
                    }
                }
                cancelEffect();
                stage?.settle();
            },
        };
    }

    let selected = null; // card instanceId in click-targeting mode
    const upcastRanksByCard = new Map();
    const rangeRoutesByCard = new Map();
    let releaseRangeAction = () =>
    {};
    let upcastPreviewRefresh = false;
    let expansionChoiceShell = null;
    let selectedFlask = null; // flask slot index awaiting a target
    let selfArm = null; // self/buff card armed for a confirm (keyboard/gamepad)
    let selectedCombatantId = null; // contextual reading selection; never combat targeting
    let heldTurnHand = null;
    let enemyPlayback = false;
    const playback = CreateCombatPlayback({
        playTimeline,
        isCurrentMount,
        renderBeat,
        requestFrame: typeof requestAnimationFrame === 'function'
            ? callback => requestAnimationFrame(callback)
            : null,
        cancelFrame: typeof cancelAnimationFrame === 'function'
            ? frame => cancelAnimationFrame(frame)
            : null,
        setTimer: (callback, delay) => setTimeout(callback, delay),
        clearTimer: timer => clearTimeout(timer),
        reportStartFailure: error =>
            console.warn('[combat] timeline failed to start:', error && error.message),
    });
    let pileReceivedFrame = 0;
    let busy = false; // animating / resolving (written only through setBusy)
    // Plays the player queued while an earlier card's animations resolve (owner, 2026-11-02): each left the hand at once
    // and waits here, in order. They live in this controller only; the engine sees a play when its turn comes.
    const playQueue = [];
    let endTurnAfterQueue = false;
    // While a card the player just played animates, further cards may be played into the queue. Not during the enemy's
    // turn, once the fight is decided, or while a reaction offer or a card choice owns the screen.
    function canQueue()
    {
        return busy && !!disp?.leftHand?.size && !enemyPlayback && !heldTurnHand && !combat.result
            && !combat.pendingReaction
            && combat.phase === 'player' && !hasCardChoice(combat);
    }
    function inputBusy()
    {
        return busy && !canQueue();
    }
    // Diagnostic only. When a tap is ignored because the screen is busy, the log
    // line names every lock and how long busy has held: an input that "does
    // nothing" on a slow phone is either a long wait (busyForMs climbs and ends)
    // or a lock that never clears (busyForMs keeps growing, the next report
    // shows it). The stamp is written where busy changes (setBusy), not sampled
    // by a timer; nothing reads it but the log.
    let busyStamp = 0;
    function setBusy(value)
    {
        busy = value;
        if (value)
        {
            busyStamp ||= performance.now();
        }
        else
        {
            busyStamp = 0;
        }
    }
    const lockReport = () =>
    {
        const busyForMs = busy && busyStamp ? Math.round(performance.now() - busyStamp) : 0;
        return {
            busy,
            busyForMs,
            enemyPlayback,
            pendingReaction: combat.pendingReaction?.id || null,
            reactionModalOpen: !!reactionShell,
            pendingDiscard: hasCardChoice(combat),
            phase: combat.phase,
            result: combat.result,
        };
    };
    // One line of combat input state, recorded when the console is opened from
    // combat. Reads existing state only; a failure is swallowed by openConsoleLog.
    const releaseConsoleSnapshot = registerConsoleSnapshot(() =>
    {
        if (!combatEl.isConnected)
        {
            return null;
        }
        const p = combat.player || {};
        let card = 'none';
        if (selected != null)
        {
            const inst = combat.piles.hand.find(c => c.instanceId === selected);
            let cost = '?';
            try
            {
                const pv = previewCard(
                    combat,
                    selected,
                    undefined,
                    upcastRanksByCard.get(selected),
                );
                cost = `${pv.costIsX ? 'X' : pv.cost}E/${pv.staminaCost || 0}SP/${
                    pv.manaCost || 0
                }MP`;
            }
            catch (e)
            {
                /* cost unknown */
            }
            card = `${selected}${inst ? '' : ' (not in hand)'} cost ${cost}`;
        }
        return `combat input: phase=${combat.phase} result=${
            combat.result || 'none'
        } busy=${busy} enemyPlayback=${enemyPlayback} `
            + `dragging=${
                combatEl.classList.contains('drag-targeting')
            } selected=${card} selectedFlask=${selectedFlask ?? 'none'} selfArm=${
                selfArm ?? 'none'
            } `
            + `energy=${p.energy}/${p.energyMax} stamina=${p.stamina} mana=${p.mana} pickTarget=${
                selected != null || selectedFlask != null
            } `
            + `pendingReaction=${
                combat.pendingReaction?.id || 'none'
            } reactionModal=${!!reactionShell} cardChoice=${
                hasCardChoice(combat)
            } modalOpen=${!!modalOpen()}`;
    });
    // One extra line once the lock has held for more than 3 s.
    const logIgnored = (what, why) =>
    {
        dlog('ignored', what, why);
        if (why.busyForMs > 3000)
        {
            dlog('stuck', `${what} ignored: busy for ${why.busyForMs} ms`, why);
        }
    };
    previewMemo.invalidate();
    // The fight has resolved and this screen is handing off (see the
    // `combat.result` branch in the settle callback). Its menu is closed from
    // that moment: the run is mid-handoff and nothing the menu offers is sound.
    let fightOver = false;
    let lastTargetId = null; // remember the last enemy aimed at (keyboard/pad QoL)
    let aimScheduled = false; // debounce for the aim-highlight observer
    let handPageCursor = null; // survives focus moving onto Previous/Next itself
    const HAND_PAGE_THRESHOLD = 7;
    const handOverlay = $('.hand-overlay');
    const handPages = [$('.hand-prev'), $('.hand-next')];

    function selectCombatant(id, { updateHud = true } = {})
    {
        if (id && !getEntity(combat, id)?.alive)
        {
            return;
        }
        selectedCombatantId = id;
        selectCombatantInfo(combatEl, id);
        if (updateHud)
        {
            updateTargetHud();
        }
    }

    // A blank press dismisses only the floating explanation. The edge inspector
    // is a separately owned Folding Tray and remains until its label is folded.
    combatEl.addEventListener('click', (event) =>
    {
        if (event.target.closest('.combatant, .combatant-inspector-host, .target-hud-layer'))
        {
            return;
        }
        selectCombatant(null);
    });

    // THE ONE HAND RENDERER (components/hand.js) — the strip, its fan, key
    // hints, the inspect hold, the overlap arm of balance.ui.handLayout and the
    // Law 5 exemption all live there, once, for both surfaces. This screen
    // supplies the viewer half per render (renderHand below): live previewCard
    // entries off the paced snapshot, and wireCardInput as the play wiring.
    // wireCardInput is a hoisted declaration below; cards with no preview
    // (stale playback snapshot on a combat-ending play) render inert.
    const cardRelive = new WeakMap(); // hand card element -> the function that hands its wiring the entry's new values
    const handStrip = mountHand($('.hand'), {
        inspectHold: false,
        reuseCards: true,
        animateArrival: true,
        fitFan: true,
        registries,
        // A card keeps its element (and its listeners) while only its preview, affordability or availability move:
        // updateCard hands the wiring the new values on every hand pass (wireCardInput's cardRelive).
        liveWiring: true,
        wireCard: (el, entry) =>
        {
            if (!entry.preview)
            {
                return null;
            }
            const release = wireCardInput(el, entry.inst, entry.preview, entry.affordable);
            wireUpcastControl(el, entry.inst, entry.preview);
            return release;
        },
        updateCard: (el, entry) =>
        {
            cardRelive.get(el)?.(entry);
            // The upcast toggle was built disabled if the card arrived mid-playback; the kept card re-reads the lock.
            const upcast = el.querySelector?.('.card-upcast');
            if (upcast)
            {
                upcast.disabled = busy || enemyPlayback || !!combat.result;
            }
        },
        // The upcast control is built from the preview's upcast options and the chosen tier: when either moves, the card is rebuilt.
        rebuildKey: entry =>
        {
            const def = entry.preview?.resolvedDefinition;
            if (combat.combatExpansionVersion !== 2 || !UpcastingOffered(def))
            {
                return '';
            }
            return JSON.stringify([
                def.upcast.baseTier,
                upcastChoicePlan(def).options.map(option => [option.id, option.name]),
                upcastRanksByCard.get(entry.inst.instanceId) ?? def.upcast.baseTier,
                entry.preview.name,
            ]);
        },
    });

    // WGC11 lists the WGH8 contents: ONE projection (models/PotionContentsModel.js)
    // of the charge flasks and the carried consumables, each carried kind once
    // with its count. A carried entry's Use spends its first slot.
    function potionEntries()
    {
        return combatPotionRows(registries, combat.player);
    }

    // `shortcut` is the flask action a key pressed (flask1..flask3), or the WGH8
    // entry key a Potions mini was tapped for; that entry opens folded out.
    // Found by action or key, not by list position.
    function openPotions(shortcut = null)
    {
        const turnOpen = () =>
            !busy && !combat.pendingReaction && !combat.result && combat.phase === 'player';
        openCombatPotions({
            rows: potionEntries(),
            opener: $('.combat-potions'),
            shortcut,
            arm,
            useReason: ({ options }) =>
                options.remaining <= 0
                    ? 'No charges remaining'
                    : !turnOpen()
                    ? 'Wait for your turn'
                    : '',
            stillUsable: turnOpen,
            onUse: ({ def, options: { slot = null, chargeKind = null } }) =>
            {
                if (def.targeted)
                {
                    selectedFlask = slot;
                    selected = null;
                    selfArm = null;
                    render();
                    focusTargeting();
                }
                else
                {
                    useFlask(slot, null, chargeKind);
                }
            },
        });
    }

    // Entering targeting mode: move the focus cursor onto an enemy so keyboard /
    // gamepad players confirm a target next, not wander into the top bar. Prefer
    // the last enemy they attacked (if still alive), else the first living one.
    function focusTargeting()
    {
        const legal = pendingTargetPlan().legalIds;
        const living = combat.enemies.filter((e) => e.alive && legal.includes(e.id));
        if (!living.length)
        {
            return;
        }
        const pref = (lastTargetId && living.find((e) => e.id === lastTargetId)) || living[0];
        focusFirst(`.combatant.enemy[data-eid="${pref.id}"]`);
    }

    // ---- likely-target highlight (SPEC §7.3) ----------------------------------
    // A tinted, slightly-enlarged clone of the prospective target's sprite sits
    // behind it, so the target you're about to hit glows red (an enemy) or blue
    // (self/buff). Follows mouse hover and keyboard/pad focus. Works for the SVG
    // player figure (recolor fills) and emoji-box enemies (solid colored box).
    function clearAim()
    {
        clearTargetSilhouettes(app);
    }

    function setAim(combatantEl, kind)
    {
        renderTargetSilhouette(combatantEl, kind);
    }

    // Selection previews every legal target without spending or auto-arming.
    function currentAims()
    {
        const cardId = $('.hand .card.inspection-selected')?.dataset.instanceId || selected
            || selfArm;
        const inst = cardId && combat.piles.hand.find(card => card.instanceId === cardId);
        if (inst)
        {
            if (!inspectionPlayAction(cardId).enabled)
            {
                return [];
            }
            const def = resolveCombatCard(combat, inst, {
                upcastRanks: upcastRanksByCard.get(inst.instanceId),
            });
            const plan = cardTargets(inst.instanceId);
            if (plan.mode === 'enemy')
            {
                return plan.legalIds.map(id => ({
                    el: combatEl.querySelector(`.combatant.enemy[data-eid="${CSS.escape(id)}"]`),
                    kind: 'enemy',
                })).filter(target => target.el);
            }
            const legal = friendlyTargetPlan(def, combat.player.id, [
                { id: combat.player.id, alive: combat.player.alive, connected: true },
            ]).legalIds;
            const player = $('.combatant.player');
            return player && legal.includes(combat.player.id) ? [{ el: player, kind: 'self' }] : [];
        }
        if (selectedFlask != null)
        {
            const el = $('.combatant.enemy.hover-target') || $('.combatant.enemy.gp-focus');
            return el && getEntity(combat, el.dataset.eid)?.alive ? [{ el, kind: 'enemy' }] : [];
        }
        return [];
    }

    function previewAimedTarget(event)
    {
        if (!selected || inputBusy() || enemyPlayback)
        {
            return;
        }
        const targetId = event.target.closest?.('.combatant.enemy')?.dataset.eid;
        if (!targetId || !cardTargets(selected).legalIds.includes(targetId))
        {
            return;
        }
        if (combatEl.classList.contains('drag-targeting'))
        {
            return;
        }
        lastTargetId = targetId;
        renderHand();
    }
    combatEl.addEventListener('pointerover', previewAimedTarget);
    combatEl.addEventListener('focusin', previewAimedTarget);

    // A target armed without a hover (a touch has none: the picker, the cursor or a tap's focus ring) quotes the card at that enemy, so a
    // back-row enemy's +1 Stamina shows on the card's cost before the play, like the hovered quote on desktop. Shown = paid.
    function syncArmedTarget()
    {
        if (
            !selected || inputBusy() || enemyPlayback
            || combatEl.classList.contains('drag-targeting')
        )
        {
            return;
        }
        const id = combatEl.querySelector(
            '.combatant.enemy.hover-target, .combatant.enemy.gp-focus',
        )?.dataset.eid;
        if (!id || id === lastTargetId || !cardTargets(selected).legalIds.includes(id))
        {
            return;
        }
        lastTargetId = id;
        renderHand();
    }

    function refreshAim()
    {
        if (combatEl.classList.contains('drag-targeting'))
        {
            return;
        }
        const want = currentAims();
        const current = [...combatEl.querySelectorAll('.combatant.aiming')];
        if (
            current.length === want.length && want.every(target =>
                current.includes(target.el)
                && target.el.classList.contains(`aim-${target.kind}`)
                && target.el.querySelector('.aim-silho')
            )
        )
        {
            return;
        }
        clearAim();
        want.forEach(target => setAim(target.el, target.kind));
    }
    combatEl.addEventListener('cardinspectionselect', event =>
    {
        selectCombatant(null);
        const id = event.target.closest('.hand .card')?.dataset.instanceId;
        if (
            id && id !== selected && id !== selfArm
            && (selected || selfArm || selectedFlask != null)
        )
        {
            selected = null;
            selectedFlask = null;
            selfArm = null;
            // Inspecting another card disarms: the figure drops the armed card's preview
            // (syncCardSelection would also strip the inspection highlight just lit).
            syncPlayerPreview($('.combatant.player'), null, null);
        }
        refreshAim();
    });

    // A DOUSED CARD IS A DISARMED CARD.
    //
    // When a card is armed THROUGH THE INSPECT DOOR, the door lit it in the shared
    // store first, so the store's lit card is combat's `selected`. Empty the store
    // — which every card screen now does on mount, and the mid-fight Armoury is a
    // screen that mounts OVER a live fight — and the store runs that card's
    // `douse`, stripping `inspection-selected` AND
    // `selected` and setting `aria-pressed="false"` on the very node the player is
    // looking at. Closing the overlay does not remount combat, so without this the
    // module kept its `selected` while the card had stopped saying so: enemies
    // still wearing `.targetable`, and the next enemy tap committing a card the
    // player could no longer see was armed.
    //
    // THIS WATCH IS NOT SUFFICIENT ON ITS OWN, and an earlier version of this
    // comment claimed otherwise — that `selected` is written in exactly one place.
    // It is not. Arming also happens at the drag/flick `select()`, at the
    // positional card key, and through `armSelf`, and NONE of those light the
    // store. `clearSelection()` returns without notifying when the store is
    // already empty, so on those paths this callback never runs at all. That is
    // why `openCombatArmoury` puts the aim down directly, below, rather than
    // trusting a notification that may not come. This watch remains because it is
    // the only thing that answers the DOUSE — the case where the glass has already
    // changed under an arming that is still live.
    //
    // ONLY THE EMPTY CASE IS HANDLED HERE. A store that moves to a DIFFERENT card
    // is the `cardinspectionselect` listener's business above, and that listener
    // deliberately ignores a lit card outside the hand — lighting a relic does
    // not disarm you. Widening this watcher to every change would take that away.
    // `selectedFlask` is untouched for the same reason: a flask is not a card in
    // the store, so nothing douses it and nothing has gone out of step.
    const releaseSelectionWatch = onSelectionChange((lit) =>
    {
        // A later fight's mount empties the store, and this mount's watch is not
        // released until its observer runs — so an outgoing mount can be notified
        // once after its own DOM is gone. It has nothing left to re-dress.
        if (!isCurrentMount())
        {
            return;
        }
        if (upcastPreviewRefresh || lit !== null || (!selected && !selfArm))
        {
            return;
        }
        selected = null;
        selfArm = null;
        // Refresh the stage, then let the target layer update the existing keycaps.
        // A raised flask remains armed, so its legal enemies keep their keycaps.
        renderCombatantStage();
        syncCardSelection();
    });
    // WGC4: the one writer of the target layer. Selection changes and board
    // rebuilds both land here. render() skips frames whose key is unchanged and
    // only removes classes it added itself, so a highlight toggled on selection
    // used to outlive the play or cancel that ended it.
    function cardTargets(instanceId)
    {
        const inst = findInst(instanceId);
        const upcastRanks = inst && upcastRanksByCard.get(inst.instanceId);
        const def = inst && resolveCombatCard(combat, inst, { upcastRanks });
        const plan = cardTargetPlan(
            inst
                ? {
                    ...def,
                    combatPreview: previewCard(combat, inst.instanceId, undefined, upcastRanks),
                }
                : null,
            combat.player.id,
            combat.enemies,
            [{ id: combat.player.id, alive: combat.player.alive, connected: true }],
            { solo: true },
        );
        return PlayConditionTargetPlan(combat, def, plan);
    }

    function pendingTargetPlan(instanceId = selected || selfArm)
    {
        return PendingCombatTargetPlan(instanceId, selectedFlask, combat.enemies, cardTargets);
    }

    function applyTargetLayer(dragInstanceId = null)
    {
        const armed = !!dragInstanceId || !!selected || !!selfArm || selectedFlask != null;
        const plan = pendingTargetPlan(dragInstanceId || selected || selfArm);
        const layer = targetLayer({
            armed: armed && plan.mode === 'enemy',
            enemies: combat.enemies,
            legalIds: plan.legalIds,
        });
        {
            const mode = layer.active ? 'armed' : 'idle';
            if (combatEl.dataset.targetLayer !== mode)
            {
                combatEl.dataset.targetLayer = mode;
            }
        }
        updateTargetHud(armed ? plan.legalIds : []);
        combatEl.querySelectorAll('.combatant').forEach(frame =>
        {
            const id = frame.classList.contains('player') ? combat.player.id : frame.dataset.eid;
            const alive = !!getEntity(combat, id)?.alive;
            const legal = armed && plan.legalIds.includes(id);
            frame.classList.toggle('targetable', legal && frame.classList.contains('enemy'));
            const key = frame.querySelector('.enemy-key');
            const showKey = legal && !dragInstanceId;
            if (key && key.hidden === showKey)
            {
                key.hidden = !showKey;
            }
            // Same-value writes are skipped: a repeated inert/aria write still dirties the frame's subtree.
            const inert = !alive || (armed && !legal);
            if (frame.inert !== inert)
            {
                frame.inert = inert;
            }
            if (inert)
            {
                if (frame.getAttribute('aria-disabled') !== 'true')
                {
                    frame.setAttribute('aria-disabled', 'true');
                }
                frame.classList.remove('hover-target', 'gp-focus');
            }
            else if (frame.hasAttribute('aria-disabled'))
            {
                frame.removeAttribute('aria-disabled');
            }
        });
        renderEnemyTargetPicker($('.field'), {
            targets: (combatEl.dataset.targetHud === 'true' ? [] : layer.eligibleIds).map(id =>
            {
                const enemy = getEntity(combat, id);
                return {
                    id,
                    name: registries.enemies.get(enemy.enemyId).name,
                    hp: enemy.hp,
                    maxHp: enemy.maxHp,
                };
            }),
            disabled: inputBusy() || enemyPlayback || combat.phase !== 'player' || !!combat.result,
            onActivate: id =>
            {
                if (
                    inputBusy() || combat.phase !== 'player' || combat.result
                    || !pendingTargetPlan().legalIds.includes(id)
                )
                {
                    if (selected || selectedFlask != null)
                    {
                        dlog(
                            'ignored',
                            `target picker ${id}`,
                            busy
                                ? 'busy'
                                : combat.result
                                ? 'combat over'
                                : combat.phase !== 'player'
                                ? `phase ${combat.phase}`
                                : 'not a legal target',
                        );
                    }
                    return;
                }
                if (selected)
                {
                    playCard(selected, id);
                }
                else if (selectedFlask != null)
                {
                    useFlask(selectedFlask, id);
                }
            },
            onPreview: id =>
            {
                combatEl.querySelectorAll('.combatant.enemy').forEach(frame =>
                    frame.classList.toggle(
                        'hover-target',
                        frame.dataset.eid === id && layer.eligibleIds.includes(id),
                    )
                );
            },
        });
    }

    // Selection changes presentation only; every input waits for confirmation.
    function syncCardSelection()
    {
        // Place odds once below, after the final card classes and stance are applied.
        if (
            !busy && !enemyPlayback && !combatEl.classList.contains('drag-targeting')
            && !combatEl.querySelector('.hand [data-hold="holding"]')
        )
        {
            renderHand({ refreshHitChances: false });
        }
        const active = selected || selfArm;
        // applyTargetLayer below updates the HUD once with the final legal targets.
        if (active)
        {
            selectCombatant(null, { updateHud: false });
        }
        // A stale inspection mark never outlives its card's turn at the front: with nothing armed, or another card armed,
        // only the armed card keeps it (owner, 2026-10-31: the hand shows one select state).
        combatEl.querySelectorAll('.hand .inspection-selected').forEach(card =>
        {
            if (active && card.dataset.instanceId === active)
            {
                return;
            }
            card.classList.remove('inspection-selected');
            card.removeAttribute('aria-current');
        });
        combatEl.querySelectorAll('.hand .card').forEach(card =>
        {
            const on = card.dataset.instanceId === active;
            card.classList.toggle('selected', on);
            card.setAttribute('aria-pressed', String(on));
        });
        // `.hand[data-has-selection]` stands in for `.hand:has(.selected)` in combat.css.
        const handEl = $('.hand');
        handEl?.setAttribute('data-has-selection', String(!!handEl.querySelector('.selected')));
        // The preview's target outline follows the aimed card, which this sync is the one place that changes.
        decorateRoundsScreen();
        const player = $('.combatant.player');
        player?.classList.toggle('armed', !!selfArm);
        if (player)
        {
            player.tabIndex = selfArm ? 0 : -1;
            player.setAttribute(
                'aria-label',
                selfArm ? 'Play selected card on yourself' : 'Player information',
            );
        }
        const inst = active && findInst(active);
        const def = inst
            && resolveCombatCard(combat, inst, {
                upcastRanks: upcastRanksByCard.get(inst.instanceId),
            });
        player?.classList.toggle('skill-selected', cardKind(def) === 'skill');
        // The figure and its glyph preview the selected card; deselecting returns them to the held
        // stance. While a play's receipt is pending (hand frozen), keep the preview: the held ledgers
        // still name the stance before the play until its cardPlayed beat lands.
        if (def || !$('.hand')?.inert)
        {
            syncPlayerPreview(player, inst, def);
        }
        syncHitChances();
        applyTargetLayer();
        setHintMode(active ? 'targeting' : null);
        hideTooltip();
        refreshAim();
    }

    // The figure's glyph and stance: the armed card's, else the held ones.
    function syncPlayerPreview(player, inst, def)
    {
        syncPlayerActionIntent(player, inst, heldKinds.get());
        // Owner (2026-11-06): static figure. Arming, hovering or targeting a card never changes the pose; only a played
        // card's action or a resolved stance change does, so the preview shows the held stance.
        stageFor(player?.querySelector('.sprite'))?.setStance?.(playerStance(null));
    }

    // An armed card's kind shows while it is armed; otherwise the last confirmed
    // card's kind stays above the figure, and before any card is confirmed the
    // neutral resting mark does, so the player's intent glyph is always shown.
    function syncPlayerActionIntent(player, inst, held = null)
    {
        const leading = player?.querySelector('.combatant-leading');
        if (!leading)
        {
            return;
        }
        const def = inst
            ? resolveCombatCard(combat, inst, {
                upcastRanks: upcastRanksByCard.get(inst.instanceId),
            })
            : null;
        const armed = def ? kindForCard(def) : null;
        const profile = armed ?? held ?? RESTING_PLAYER_ACTION;
        const maneuver = profile.maneuver || 'prepare';
        const previous = player.querySelector('.player-action-intent');
        // The glyph node is built once and kept (owner, 2026-11-06): a new maneuver only switches which of its drawn
        // glyphs shows, so nothing is removed, re-created or refitted for it.
        // W25-F: a caster's second stance icon: the elemental flux (or the plain magic mark), from the display state so it moves with the paced beats.
        const fluxView = PlayerFluxView(
            ElementFluxRules(combat),
            dv(combat.player),
            inPreparedStance(dv(combat.player)),
        );
        if (previous)
        {
            setPlayerActionManeuver(previous, profile);
            SetPlayerFlux(previous, fluxView);
            SetPlayerAdvanced(previous, combat.player?.advanced > 0);
            return;
        }
        const action = playerActionIntent(profile, () =>
        {
            if (selfArm)
            {
                playCard(selfArm, null);
            }
            else
            {
                selectCombatant('player');
            }
        });
        if (action)
        {
            SetPlayerFlux(action, fluxView);
            SetPlayerAdvanced(action, combat.player?.advanced > 0);
            // Selection can change after the HUD's gate has already run. Keep a
            // replacement inside its existing rack without relying on another fit.
            const rack = player.querySelector('.target-hud-overhead-meters');
            if (rack)
            {
                rack.prepend(action);
            }
            else
            {
                leading.append(action);
            }
        }
        combatEl.dispatchEvent(
            new CustomEvent('combatantselectionchange', { detail: { geometry: 'overhead' } }),
        );
    }

    function armSelf(instanceId)
    {
        selfArm = instanceId;
        selected = null;
        selectedFlask = null;
        syncCardSelection();
    }

    // Land the cursor on the leftmost playable card at the start of your turn —
    // only once the player has actually used keyboard/gamepad (mouse users never
    // get an unrequested focus ring).
    function focusHandDefault()
    {
        if (!isEngaged() || busy || combat.result || combat.phase !== 'player')
        {
            return;
        }
        if (selected || selectedFlask != null || selfArm)
        {
            return;
        }
        if (!focusFirst('.hand .card:not(.unaffordable)'))
        {
            focusFirst('.hand .card');
        }
    }

    // Display snapshot for paced playback (SPEC §7.4): while a timeline plays,
    // bars/hand render from this pre-dispatch copy, advanced beat by beat, so
    // the HUD updates one actor at a time instead of jumping to the outcome.
    let disp = null;
    // The stage's range ranks; holds the pose a fight was decided in (CombatRangeRankModel.StageRangeRanks).
    const stageRanks = StageRangeRanks();
    // Weakness discovery (SPEC 5.3): a weakness shows once its event has played; the ledger lives on the run so a save keeps it.
    let weaknessScanned = 0;
    const syncWeaknessDiscovery = () =>
    {
        const upTo = disp?.logLength ?? combat.eventLog.length;
        if (upTo > weaknessScanned)
        {
            // A new discovery changes what a preview may show, so the kept previews are dropped.
            if (
                recordWeaknessDiscoveries(
                    run.weaknessDiscovery ||= {},
                    combat.eventLog.slice(weaknessScanned, upTo),
                    combat.enemies,
                )
            )
            {
                previewMemo.invalidate();
            }
            weaknessScanned = upTo;
        }
    };
    // The "?" row survives the playback record: a reaction window opens mid-turn with `disp` cleared, and the resumed
    // dispatch snapshots again. The plan and the row on screen stay here, per enemy, until the turn ends.
    const followMemo = createFollowMemo();
    const reduceFollowRows = CreateFollowUpReduction(followMemo);
    let recentArcaneEvents = [];
    const dv = (ent) => (disp && disp.ents[ent.id]) || ent;
    const enemySpriteState = enemy => ({
        ...dv(enemy),
        maxHp: enemy.maxHp,
        presentationStance: disp?.ents[enemy.id]
            ? disp.ents[enemy.id].presentationStance
            : enemyStanceCategory(enemy.intent),
    });

    const words = (value) =>
        String(value || '')
            .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
            .replace(/[_-]+/g, ' ')
            .replace(/\b\w/g, (letter) => letter.toUpperCase());

    function statusDetails(entity)
    {
        const v = dv(entity);
        return Object.entries(v.statuses || {}).flatMap(([statusId, instance]) =>
        {
            if (!instance)
            {
                return [];
            }
            const amount = instance.meter ? instance.meter.value : instance.stacks;
            if (!(amount > 0))
            {
                return [];
            }
            const def = registries.frameworkTerms.withStatusWords(
                registries.statuses.get(statusId, entity),
            );
            if (!def)
            {
                return [];
            }
            const presentation = statusInstancePresentation(def, instance);
            return [{ name: def.name, detail: presentation.tooltip }];
        });
    }

    // A move read off its roster row is scaled by the enemy's damageMult (a
    // tier-scaled boss), the same helper the intent, the hit and the move
    // cards read, so the skill list and Previous actions never print authored
    // damage beside a scaled hit.
    function moveDetail(move, preview = null, entity = null)
    {
        const source = preview || { ...(move || {}), damage: enemyMoveDamage(entity, move) };
        const pieces = [];
        const sequence = variableIntentDamage(source);
        if (source.damage != null)
        {
            pieces.push(
                `${
                    sequence
                        ? `${sequence.text} (${sequence.totalDamage} total)`
                        : `${source.damage}${source.hits > 1 ? ` × ${source.hits}` : ''}`
                } damage`,
            );
        }
        if (source.block != null)
        {
            pieces.push(`${source.block} Block`);
        }
        for (const effect of move?.effects || [])
        {
            if (effect.op === 'applyStatus')
            {
                pieces.push(`applies ${words(effect.status)}`);
            }
            else if (effect.op === 'heal')
            {
                pieces.push('heals');
            }
            else if (effect.op === 'addCard')
            {
                pieces.push(`adds ${words(effect.card)}`);
            }
            else
            {
                pieces.push(words(effect.op));
            }
        }
        return pieces.join(' · ') || words(source.kind || move?.intent || 'Unknown action');
    }

    // Context labels need only identity; inspection projects the full model on demand.
    function combatantName(role, entity)
    {
        return role === 'player'
            ? CharacterDisplayName(run.customization?.name, runClassIdentity(registries, run).name)
            : registries.enemies.get(entity.enemyId).name;
    }

    function combatantSubject(role, entity)
    {
        const v = dv(entity);
        if (role === 'player')
        {
            const abilities = activeCombatAbilities(registries, {
                ...v,
                stanceId: entity.stanceId,
                evade: entity.evade,
            });
            return {
                role: 'player',
                name: CharacterDisplayName(
                    run.customization?.name,
                    runClassIdentity(registries, run).name,
                ),
                subtitle: `${runClassIdentity(registries, run).name} · Level ${
                    characterLevel(run)
                }`,
                resources: inspectorResources(
                    [
                        { label: 'HP', value: v.hp, max: entity.maxHp },
                        { label: 'MP', value: v.mana, max: entity.maxMana },
                        ...inspectorPoiseRows(
                            combat,
                            v,
                            entity,
                        ),
                        ...(entity.wardMeter
                            ? [{
                                label: 'Ward',
                                value: v.wardMeter?.value || 0,
                                max: v.wardMeter?.max || entity.wardMeter.max,
                            }]
                            : []),
                        // Poise / Ward guards (the Dodge Roll): absorb impact until your next turn.
                        ...(entity.poiseGuard > 0
                            ? [{
                                label: t('combat.protection.poiseGuard'),
                                tipId: 'poiseGuard',
                                value: entity.poiseGuard,
                            }]
                            : []),
                        ...(entity.wardGuard > 0
                            ? [{
                                label: t('combat.protection.wardGuard'),
                                tipId: 'wardGuard',
                                value: entity.wardGuard,
                            }]
                            : []),
                        ...(entity.ratings && combat.breakMeterVersion === 1
                            ? ['ward'].map(id => ({
                                label: t('combat.protection.ward'),
                                value: ratingValue(combat, entity, id),
                            }))
                            : []),
                        ...combatStatRows(v, entity, 'player'),
                        { label: t('combat.protection.block'), value: v.block || 0 },
                    ],
                    'player',
                    entity,
                ),
                ac: acFor(combat, entity),
                skillLabel: 'Active skills & stance',
                abilities,
                skills: abilities,
                statuses: abilities.filter(row => row.kind !== 'stance'),
                entityId: 'player',
                // No recorded play history, traits or lore for the player yet: unknown.
                history: null,
                traits: null,
                lore: null,
            };
        }

        // The instance's move set: its level-card moves (owner, 2026-11-20) show with its own, under the card's name.
        const def = EnemyDefinitionOf(registries, entity);
        const intent = configuredArt && !gameModule(run, 'intent')
            ? { hidden: true, label: t('gameProfile.combat.unreadIntent') }
            : disp?.ents[entity.id]?.intentPreview || projectCombatIntent(combat, entity.id);
        const moveCardOptions = {
            registries,
            combatMatchupRules: combat.combatMatchupRules,
            combatExpansionVersion: combat.combatExpansionVersion,
            stanceRules: combat.stanceRules,
        };
        const learning = combat.enemyKnowledge
            ? projectEnemyKnowledge(
                def,
                combat.enemyKnowledge.owners.player?.knowledge.enemies[def.id],
                { ...moveCardOptions, weaknesses: knownWeaknesses(entity) },
            )
            : null;
        const currentMoveId = intent.moveId;
        // A level-card move reads by its card's name; the others by their move id, as before.
        const moveName = moveId =>
            def.moves?.[moveId]?.levelCard ? def.moves[moveId].name : words(moveId);
        const skills = learning ? null : Object.entries(def.moves || {}).map(([moveId, move]) => ({
            name: moveName(moveId),
            detail: moveDetail(move, moveId === currentMoveId ? intent : null, entity),
            active: moveId === currentMoveId,
        }));
        // Previous actions are the moves that RESOLVED (oldest first). movesHistory
        // records rolls, and a roll cancelled by a stagger never happened.
        const past = entity.performedMoves || [];
        const actionPreviews = Object.fromEntries(
            Object.keys(def.moves || {}).map(
                moveId => [moveId, previewEnemyAction(combat, entity, moveId)],
            ),
        );
        const inspectedMoves = enemyMoveCards(def, {
            ...moveCardOptions,
            enemy: entity,
            preview: intent,
            actionPreviews,
        });
        const deckInspection = enemyDeckInspection(combat, entity, inspectedMoves, intent);
        return {
            role: 'enemy',
            deckInspection,
            ...(learning
                ? {
                    learning,
                    perception: combat.skills?.perception?.level || 0,
                    prediction: knowledgePredictionModel(combat, entity),
                    onPredict: (actionSerial, maneuver) =>
                    {
                        dispatch(combat, {
                            type: 'predictIntent',
                            enemyInstanceId: entity.id,
                            actionSerial,
                            maneuver,
                        });
                        return { accepted: true, prediction: maneuver };
                    },
                }
                : {}),
            name: def.name,
            subtitle: [
                (def.tags || []).map(words).join(' · ') || t('combat.log.role.enemy'),
                ...(Number.isFinite(entity.level) ? [`Level ${entity.level}`] : []),
            ].join(' · '),
            resources: inspectorResources(
                [
                    { label: 'HP', value: v.hp, max: entity.maxHp },
                    ...(Number.isFinite(entity.maxStamina)
                        ? [{
                            label: 'SP',
                            value: v.fixCoreStaminaRemaining ?? v.stamina ?? entity.stamina ?? 0,
                            max: entity.maxStamina,
                        }]
                        : []),
                    ...inspectorPoiseRows(
                        combat,
                        v,
                        entity,
                    ),
                    // Own points (the level budget, SPEC §17) first, then the signed gear and relic bonus when it is not zero.
                    ...(entity.attributes && typeof entity.attributes === 'object'
                        ? [{
                            id: 'attributes',
                            label: t('combat.inspector.attributes'),
                            always: true,
                            value: [
                                'strength',
                                'dexterity',
                                'constitution',
                                'wisdom',
                                'intelligence',
                            ].map((id) =>
                            {
                                const own = entity.ownAttributes?.[id] ?? entity.attributes[id]
                                        ?? 0,
                                    bonus = entity.ownAttributes
                                        ? entity.attributeBonuses?.[id] || 0
                                        : 0;
                                return `${t(`combat.attr.short.${id}`)} ${own}${
                                    bonus ? `${bonus > 0 ? '+' : '\u2212'}${Math.abs(bonus)}` : ''
                                }`;
                            }).join(' · '),
                        }]
                        : []),
                    ...(entity.wardMeter
                        ? [{
                            label: 'Ward',
                            value: v.wardMeter?.value || 0,
                            max: v.wardMeter?.max || entity.wardMeter.max,
                        }]
                        : []),
                    ...(combat.breakMeterVersion === 1 && entity.ratings
                        ? [{
                            label: t('combat.rating.ward'),
                            value: ratingValue(combat, entity, 'ward'),
                        }]
                        : []),
                    ...combatStatRows(v, entity, 'enemy'),
                    { label: t('combat.protection.block'), value: v.block || 0 },
                ],
                'enemy',
                entity,
            ),
            intent: enemyIntentRead(combat, entity, {
                preview: intent,
                inspectedMoves,
                unknownDetail: t('combat.targetHud.unknown'),
            }),
            burdenRead: projectEnemyBurdenHand(entity, {
                turn: combat.turn,
                registries,
                ownerId: combat.playerKey || 'player',
                legacySolo: !(combat.players instanceof Map),
            }),
            skillLabel: 'Move set',
            moveCards: learning ? learning.moveCards : inspectedMoves,
            skills,
            // The stance an enemy's telegraph set reads only as far as its intent does.
            statuses: [
                ...[intent.hidden ? null : combatStanceRow(v), preparedEvadeRow(v)].filter(Boolean),
                ...statusDetails(entity),
            ],
            entityId: entity.id,
            history: past.map((moveId) => ({
                name: moveName(moveId),
                detail: moveDetail(def.moves?.[moveId], null, entity),
            })),
            traits: learning
                ? learning.traits
                : [
                    ...weaknessTraitRows(knownWeaknesses(entity)),
                    ...(def.tags || []).map((tag) => ({ name: words(tag) })),
                ],
            // No authored lore exists for enemies yet; unknown, not none.
            lore: learning ? learning.lore : null,
        };
    }

    /**
     * openCombatantDoor(subject) — THE FULL READ, in the kit's own door
     * (Constantine, 2026-09-04: "no way to expand combatant tooltip to see more
     * details"). The tooltip is the glance: HP, poise, effects. This is the
     * study: pools as Meters, the current intent, the whole move set, every
     * active effect — `combatantDetailBody`, the same sections the edge tray
     * renders, so the two can never drift.
     */
    // W1w preview art: a fresh still from the same asset functions the field uses.
    function inspectorPreviewSprite(subject)
    {
        if (subject.role === 'player')
        {
            const figure = figureSpec(registries, run.loadout, run.class);
            return profilePlayerSprite(run.customization || {}, run.class, figure.armourId, {
                animation: equipmentAnimationForLoadout(registries, run.loadout, run.class),
                view: 'portrait',
            });
        }
        const enemy = combat.enemies.find((e) => e.id === subject.entityId);
        if (!enemy)
        {
            return null;
        }
        const def = registries.enemies.get(enemy.enemyId);
        return profileEnemySprite(
            enemyAppearance[def.id] ? { ...def, id: enemyAppearance[def.id] } : def,
            enemySpriteState(enemy),
        );
    }

    function openCombatantDoor(subject, opener = document.activeElement)
    {
        if (!subject?.name)
        {
            return;
        }
        hideTooltip();
        const done = button({
            label: 'Close',
            role: 'exit',
            attrs: { 'data-focusable': 'true', title: helpText('close') },
        });
        const shell = openModal({
            size: 'lg',
            className: 'combatant-door',
            opener,
            eyebrow: subject.subtitle || 'Combatant',
            title: subject.name,
            closeLabel: `Close ${subject.name}`,
            bodyClassName: 'combatant-inspector-body',
            body: (host) =>
                host.replaceChildren(
                    combatantInspectorLayout(subject, {
                        sprite: inspectorPreviewSprite(subject),
                        previewFraction: wireframeUi.inspector.previewFraction,
                    }),
                ),
            primary: done,
            footSize: 'short',
        });
        done.addEventListener('click', shell.close);
    }

    // Attributes a render can change; a reused frame gets these again without
    // a second set of listeners.
    function refreshCombatantContext(box, name)
    {
        // Written only when it differs: this runs for every combatant on every
        // render, and an attribute write on the focused box makes the browser
        // flush style to re-check that it can keep focus.
        const setAttr = (attr, value) =>
        {
            if (box.getAttribute(attr) !== value)
            {
                box.setAttribute(attr, value);
            }
        };
        setAttr('tabindex', '-1');
        if (box.dataset.focusable !== '')
        {
            box.dataset.focusable = '';
        }
        setAttr('role', 'button');
        setAttr('aria-label', `Select ${name}`);
        setAttr('aria-pressed', String(selectedCombatantId === box.dataset.eid));
    }
    function wireCombatantContext(box, name)
    {
        refreshCombatantContext(box, name);
        box.addEventListener('focus', () =>
        {
            if (box.matches(':focus-visible'))
            {
                selectCombatant(box.dataset.eid);
            }
        });
        box.addEventListener('gpfocus', event =>
        {
            if (event.target === box)
            {
                selectCombatant(box.dataset.eid);
            }
        });
        if (configuredArt)
        {
            const inspectTarget = () =>
            {
                const entity = getEntity(combat, box.dataset.eid);
                if (!entity)
                {
                    return;
                }
                selectCombatant(box.dataset.eid);
                openCombatantDoor(
                    combatantSubject(entity.kind === 'player' ? 'player' : 'enemy', entity),
                    box,
                );
            };
            ArmLongPress(box, {
                holdMs: uiConfig.presentation.combatInspection.behavior.holdMs,
                tolerancePx: uiConfig.presentation.combatInspection.behavior.movementTolerancePx,
                shouldCapturePointer: false,
                onHold: () =>
                {
                    if (!box.isConnected)
                    {
                        return false;
                    }
                    // A touch long-press may already have opened the reading through its context menu.
                    if (!modalOpen())
                    {
                        inspectTarget();
                    }
                    return true;
                },
            });
            // A right-click, or the browser's own long-press menu on a phone, reads the fighter instead of
            // showing the image menu (whose pointercancel used to end the hold before it fired). While a
            // card or flask is armed the combat screen's own handler cancels the targeting instead.
            box.addEventListener('contextmenu', event =>
            {
                if (selected || selectedFlask != null || selfArm)
                {
                    return;
                }
                event.preventDefault();
                if (!modalOpen())
                {
                    inspectTarget();
                }
            });
            box.addEventListener('click', event =>
            {
                if (
                    !selected && selectedFlask == null && selectedCombatantId === box.dataset.eid
                    && event.target.closest('.combatant-mini-hud, .meters')
                    && !event.target.closest('button')
                )
                {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    inspectTarget();
                }
            }, true);
        }
        box.addEventListener('keydown', event =>
        {
            if (event.target !== box || !['Enter', ' '].includes(event.key))
            {
                return;
            }
            event.preventDefault();
            box.click();
        });
    }

    // The snapshot is the PACED state the whole HUD renders from. It must carry
    // every value the board draws, or that layer silently renders post-state
    // while the rest plays back (Sunna's PX gate: meters were missing, so the
    // proc bar blinked out at play time — which reads as "bleed broke" — and
    // the drain animation targeted a bar the re-render had already removed).
    // Statuses and poise ride along; applyBeatToDisp advances them per beat.
    function takeSnapshot({ enemyPhase = false } = {})
    {
        // Every dispatch that captures `disp` (a card, flask, move, End Turn): each live enemy's follow-up marks are frozen
        // here, before the dispatch, so a card that breaks Poise or trims the plan changes them only when its own beat plays,
        // and an enemy that has not acted yet keeps its row through the others' beats (SPEC 4.9).
        const seed = combat.phase === 'player' && !combat.reactionCursor && !combat.pendingReaction
                && !enemyPlayback
            ? new Map(
                combat.enemies.filter(enemy => enemy.alive).map(
                    enemy => [enemy.id, playerTurnFollowUps(enemy)],
                ),
            )
            : null;
        const snapshot = CaptureCombatDisplay(combat, {
            registries,
            projectCombatIntent,
            previewCard,
            followMemo,
            upcastRanksByCard,
            paintedHandQuotes: handPreviewCache.cards,
        });
        if (seed)
        {
            for (const [id, symbols] of seed)
            {
                if (symbols == null || !snapshot.ents[id])
                {
                    continue;
                }
                snapshot.ents[id].followUps = symbols;
                // End Turn: the memo outlives `disp`, which a reaction pause clears, so the rows also live there until the turn ends.
                if (enemyPhase)
                {
                    followMemo.setRow(id, symbols);
                }
            }
        }
        return snapshot;
    }
    function findInst(instanceId)
    {
        for (const pile of ['hand', 'draw', 'discard', 'exhaust'])
        {
            const c = combat.piles[pile].find((x) => x.instanceId === instanceId);
            if (c)
            {
                return c;
            }
        }
        return null;
    }
    // Cost receipts a committed play already put on the HUD (payPlayAtCommit); the timeline must not charge them twice.
    const paidAtCommit = new WeakSet();
    function payPlayAtCommit(events)
    {
        if (!disp)
        {
            return;
        }
        const paid = PlayCostEvents(events).filter(event => !paidAtCommit.has(event));
        if (paid.length)
        {
            applyBeatToDisp({ events: paid, committing: true });
            for (const event of paid)
            {
                paidAtCommit.add(event);
            }
        }
        RequoteHeldHand(disp, combat, previewCard, upcastRanksByCard);
        renderTopbar();
        paintActionCounts(); // the Stamina / Mana orb
    }
    function applyBeatToDisp(beat)
    {
        const fresh = beat.events.filter(event => !paidAtCommit.has(event) || beat.committing);
        if (
            ApplyCombatBeat(disp, fresh, {
                combat,
                registries,
                projectCombatIntent,
                findInst,
                playbackEvents,
                reduceFollowRows,
            })
        )
        {
            heldTurnHand = null;
        }
    }

    // Detail presentation consumes the exact paced values used by the overhead
    // HUD. Eligibility comes from the real card plan, not a living-enemy shortcut.
    function activateTargetHud(id)
    {
        const action = ResolveTargetHudAction(id, {
            combat,
            busy,
            inputBusy,
            enemyPlayback,
            hasCardChoice,
            veilIsOpen,
            selected,
            selfArm,
            selectedFlask,
            readTargetPlan: pendingTargetPlan,
        });
        if (!action)
        {
            return;
        }
        if (action.type === 'refused')
        {
            dlog('ignored', `target hud ${id}`, action.reason);
        }
        else if (action.type === 'playCard')
        {
            playCard(action.cardInstanceId, action.targetId);
        }
        else
        {
            useFlask(action.slot, action.targetId);
        }
    }

    function updateTargetHud(eligibleIds = null)
    {
        const active = findInst(selected || selfArm);
        const activeDef = active
            && resolveCombatCard(combat, active, {
                upcastRanks: upcastRanksByCard.get(active.instanceId),
            });
        const action = activeDef
            ? kindForCard(activeDef)
            : heldKinds.get() || RESTING_PLAYER_ACTION;
        const combatants = [combat.player, ...combat.enemies].filter(entity =>
            dv(entity).alive !== false
        ).map(entity =>
        {
            const role = entity.kind === 'enemy' ? 'enemy' : 'player';
            const intent = role === 'enemy'
                ? configuredArt && !gameModule(run, 'intent')
                    ? { hidden: true, label: t('gameProfile.combat.unreadIntent') }
                    : disp?.ents[entity.id]?.intentPreview || projectCombatIntent(combat, entity.id)
                : null;
            const matchupActive = role === 'enemy' && !!activeDef;
            const matchup = matchupActive
                ? targetHudMatchup(action, intent, gameModule(run, 'stances'))
                : 'neutral';
            const auraColor = role === 'player' ? '#87caff' : TARGET_HUD_AURA[matchup];
            return {
                id: entity.id,
                role,
                matchup,
                matchupActive,
                auraColor,
                inspect: opener => openCombatantDoor(combatantSubject(role, entity), opener),
                name: role === 'enemy'
                    ? registries.enemies.get(entity.enemyId).name
                    : run.customization?.name || runClassIdentity(registries, run).name,
                intent,
                action: role === 'player' ? action : null,
                key: JSON.stringify([
                    dv(entity),
                    intent,
                    role === 'player' && action,
                    matchup,
                    matchupActive,
                ]),
                statusKey: JSON.stringify(statusRows(entity)),
                createMeters: () => meterBars(entity),
                createStatuses: () => statusRow(entity, { inspection: true }),
                // The enemy panel's name slot holds its intent (owner 2026-11-06); null when intents are not shown.
                createIntent: role === 'enemy' && entity.alive
                        && (run.gameProfile?.foundation?.mode !== 'configured'
                            || gameModule(run, 'intent'))
                        && intentVisible('enemy')
                    ? () => intentEl(entity)
                    : null,
            };
        });
        targetHud.update({
            combatants,
            eligibleIds: eligibleIds
                || (selected || selfArm || selectedFlask != null
                    ? pendingTargetPlan().legalIds
                    : []),
            focusedId: selectedCombatantId,
        });
    }

    // Auto-combat answers this seat's reaction prompts (D12, 2026-10-18) and, by the owner's override of
    // 2026-10-26, also plays its cards and ends its turn (autoPlayStep). Every input is what this seat can see: its own intent read, its last stance, and
    // its own manual picks; another seat's prompt is never answered here.
    const ownSeat = () => combat.playerKey || 'player';
    const reactionKind = option =>
    {
        if (option.autoCounter)
        {
            return 'counter'; // the card-less Counter (owner 2026-10-31)
        }
        const inst = findInst(option.play?.cardInstanceId);
        // The card's combat profile names its maneuver for every card family (counters and prepared
        // spells included); kindForCard is the at-rest glyph classifier and returns null for those.
        try
        {
            if (!inst)
            {
                return null;
            }
            const card = resolveCombatCard(combat, inst);
            return combatProfileFor(card)?.maneuver ?? kindForCard(card)?.maneuver ?? null;
        }
        catch
        {
            return null;
        }
    };
    function autoReactionChoice()
    {
        const pending = combat.pendingReaction;
        const policy = resolveCombatAutomation(readSettings());
        if (
            !policy.enabled || !pending || pending.ownerId !== ownSeat() || !reactionShell || busy
            || combat.result || hasCardChoice(combat)
            || document.hidden || document.visibilityState === 'hidden'
            || performance.now() < autoCombatPausedUntil
        )
        {
            return undefined;
        }
        const enemy = combat.enemies.find(row => row.id === pending.sourceId);
        let intent = null;
        // projectCombatIntent applies the same visibility gate as previewIntent (reveals, proposals, exact reads);
        // a hidden intent stays unknown to the chooser.
        // The player sees "unread intent" when this game profile has no intent module: unknown here too.
        const intentShown = !(configuredArt && !gameModule(run, 'intent'));
        const seat = ownSeat();
        // A prompt answering a stacked enemy reaction move reads that stack entry (public in the modal),
        // not the enemy's separate normal intent.
        try
        {
            intent = stackedEnemyReactionIntent(combat, pending, seat);
            if (!intent && enemy?.alive && intentShown)
            {
                intent = projectCombatIntent(combat, enemy.id);
            }
        }
        catch
        {
            intent = null;
        }
        const options = pending.options.map(option => ({
            id: option.id,
            kind: reactionKind(option),
        }));
        const picked = chooseReaction(
            {
                matchups: gameModule(run, 'stances')?.matchups,
                seats: {
                    [seat]: {
                        intent,
                        lastStance: heldKinds.get(seat)?.maneuver ?? null,
                        picks: manualReactionPicks(run, seat),
                    },
                },
            },
            seat,
            options,
        );
        // undefined = automation not eligible; null = chose to decline.
        return picked ? pending.options.find(option => option.id === picked.id) : null;
    }
    // Auto battle (owner, 2026-10-26, overriding D12): with auto combat on, the player's own turn is played too. One
    // step per call: pick a card with chooseCardPlay (seat-visible info only), play it through playCard, the same
    // function a click reaches, or end the turn through commitEndTurn, the same function the End Turn control reaches.
    // A card that would open a stance prompt is left to the player, so the loop never starts a modal; a card of named modes
    // (Dodge Roll's Advance or Retreat, the unarmed fallback) plays its first mode, the same as a headless play (AutoCardChoice).
    let autoPlays = 0;
    let autoPlayReadyAt = 0;
    let autoRejected = new Set(); // cards the engine or the screen refused this turn: never re-picked
    let autoEndTried = null; // the turn, hand size and energy at auto's last End Turn attempt; a cancelled discard prompt is not reopened
    let autoPlayTurn = null;
    function autoPlayStep()
    {
        const policy = resolveCombatAutomation(readSettings());
        if (
            !policy.enabled || busy || enemyPlayback || combat.result || combat.phase !== 'player'
            || combat.pendingReaction || reactionShell
            || expansionChoiceShell || hasCardChoice(combat) || veilIsOpen() || selected || selfArm
            || selectedFlask != null
            || document.hidden || document.visibilityState === 'hidden'
            || performance.now() < autoCombatPausedUntil
        )
        {
            return false;
        }
        const turnKey = `${combat.turn}`;
        if (autoPlayTurn !== turnKey)
        {
            autoPlayTurn = turnKey;
            autoPlays = 0;
            autoRejected = new Set();
            autoEndTried = null;
        }
        const livingIds = combat.enemies.filter(enemy => enemy.alive).map(enemy => enemy.id);
        const hand = [];
        const byId = new Map();
        for (const inst of combat.piles.hand)
        {
            let entry = { id: inst.instanceId, playable: false };
            try
            {
                const ranks = upcastRanksByCard.get(inst.instanceId);
                const pv = previewCard(combat, inst.instanceId, undefined, ranks);
                const def = resolveCombatCard(combat, inst, { upcastRanks: ranks });
                const plan = cardTargets(inst.instanceId);
                const friendly = friendlyTargetPlan(
                    { ...def, combatPreview: pv },
                    combat.player.id,
                    [{ ...combat.player, connected: true }],
                );
                const autoChoice = AutoCardChoice(cardChoicePlan(combat, inst.instanceId));
                const playable = !isUnplayable(inst) && autoChoice.playable
                    && (!pv.needsTarget || livingIds.length > 0)
                    && !(friendly.active && !friendly.legalIds.length)
                    && !autoRejected.has(inst.instanceId)
                    // An X-cost card with nothing to spend would play for X = 0.
                    && !(pv.costIsX && combat.player.energy <= 0);
                entry = {
                    id: inst.instanceId,
                    kind: combatProfileFor(def)?.maneuver ?? kindForCard(def)?.maneuver ?? null,
                    offense: pv.needsTarget === true,
                    cost: pv.costIsX ? 0 : pv.cost,
                    manaCost: pv.manaCost,
                    staminaCost: pv.staminaCost || 0,
                    playable,
                };
                byId.set(inst.instanceId, {
                    needsTarget: pv.needsTarget,
                    plan,
                    choice: autoChoice.choice,
                    rank: UPCASTING_ENABLED ? ranks ?? def.upcast?.baseTier ?? 0 : undefined,
                });
            }
            catch
            {
                /* a card the preview cannot resolve is not playable */
            }
            hand.push(entry);
        }
        const seat = ownSeat();
        let intent = null;
        try
        {
            const enemy = combat.enemies.find(row => row.alive);
            if (enemy && !(configuredArt && !gameModule(run, 'intent')))
            {
                intent = projectCombatIntent(combat, enemy.id);
            }
        }
        catch
        {
            intent = null;
        }
        const picked = autoPlays >= AUTOMATION_DEFAULTS.maxActionsPerTurn
            ? null
            : chooseCardPlay(
                {
                    preference: policy.preference,
                    energy: combat.player.energy,
                    mana: combat.player.mana,
                    stamina: combat.player.stamina,
                    matchups: gameModule(run, 'stances')?.matchups,
                    seats: { [seat]: { intent } },
                },
                seat,
                hand,
            );
        const endTurn = () =>
        {
            autoPlays = 0;
            // Once per turn until the hand changes: a cancelled discard prompt must not reopen every gap.
            // Playing or drawing a card changes the signature, so the player acting by hand re-enables it.
            const signature = `${turnKey}:${combat.piles.hand.length}:${combat.player.energy}`;
            if (autoEndTried === signature)
            {
                return false;
            }
            autoEndTried = signature;
            commitEndTurn();
            return true;
        };
        if (!picked)
        {
            return endTurn();
        }
        const info = byId.get(picked.id);
        // The same default target a click uses: the last enemy aimed at while it is still a legal living target,
        // else the first legal living enemy.
        let targetId = null;
        if (info.needsTarget)
        {
            const legal = info.plan.legalIds.filter(id => getEntity(combat, id)?.alive);
            targetId = (lastTargetId && legal.includes(lastTargetId) ? lastTargetId : legal[0])
                ?? null;
            if (!targetId)
            {
                return endTurn();
            }
        }
        autoPlays += 1;
        playCard(picked.id, targetId, info.choice, info.rank);
        // A play that started sets busy; anything else was refused, and the same card is not tried again this turn.
        if (!busy)
        {
            autoRejected.add(picked.id);
        }
        return true;
    }
    function scheduleAutoCombat()
    {
        if (autoCombatTimer !== null || !combatEl.isConnected)
        {
            return;
        }
        const policy = resolveCombatAutomation(readSettings());
        // Auto combat off: nothing to poll for (this used to tick every 500 ms for the whole fight). Turning it on re-arms
        // from the footer switch, the Settings write settling, or the overlay closing (all below).
        if (!policy.enabled)
        {
            return;
        }
        const armedOffer = !!combat.pendingReaction && autoArmedReaction === reactionShell;
        const AUTO_POLL_MS = 50;
        autoCombatTimer = setTimeout(
            () =>
            {
                autoCombatTimer = null;
                if (!combatEl.isConnected || combat.result)
                {
                    return;
                }
                const pending = combat.pendingReaction;
                // Arm the delay when the offer's modal is open and playback is idle, so the answer
                // waits a full combatStepPause after the reaction words rather than the rest of an old tick.
                // Arming also needs a visible page: an offer that opened while hidden arms when the player returns.
                if (
                    pending && reactionShell && !busy && !document.hidden
                    && document.visibilityState !== 'hidden'
                    && autoArmedReaction !== reactionShell
                )
                {
                    autoArmedReaction = reactionShell;
                    scheduleAutoCombat();
                    return;
                }
                const option = autoReactionChoice();
                if (option !== undefined)
                {
                    reactionShell.dismiss();
                    answerReaction(reactionAnswer(pending, option), false);
                }
                else if (!pending && policy.enabled)
                {
                    // Player turn: one action per tick, each after a full automation gap (the same scaled pause as a reaction).
                    const idle = !busy && !enemyPlayback && combat.phase === 'player';
                    if (!idle)
                    {
                        autoPlayReadyAt = 0;
                    }
                    else if (!autoPlayReadyAt)
                    {
                        autoPlayReadyAt = performance.now()
                            + actionPacing({ reduced: reducedMotionRequested() }).gapMs;
                    }
                    else if (performance.now() >= autoPlayReadyAt && autoPlayStep())
                    {
                        autoPlayReadyAt = 0;
                    }
                }
                scheduleAutoCombat();
                // One wait per answer: a fresh offer arms on a short tick, then the timeline's own gap (scaled by the
                // animation pace, the auto speed and Reduced motion, so 0 on Instant) passes once before the answer.
            },
            armedOffer
                ? Math.max(AUTO_POLL_MS, actionPacing({ reduced: reducedMotionRequested() }).gapMs)
                : AUTO_POLL_MS,
        );
    }

    // ---------- rendering ----------
    function renderCombatantStage({ fit = true, refreshTargets = true } = {})
    {
        const field = $('.field');
        setData(field, 'playerCell', combat.player.formationCell || '');
        globalThis.__perfCount?.('stage');
        setData(field, 'formationPolicy', JSON.stringify(combat.formationPolicy || null));
        setData(field, 'formationOccupancy', JSON.stringify(formationOccupancy(combat)));
        // Melee stands in the front strip, reach in the back (display only); keyed by frame id, empty without range state.
        // The displayed snapshot during playback, the live state otherwise. (The typeof guards keep the vm-sliced stage tests,
        // which inject only the names they exercise, rendering.)
        const shown = typeof disp !== 'undefined' ? disp?.rangeRanks : null;
        const rangeRanks = typeof stageRanks === 'function'
            ? stageRanks(shown || rangeRankSnapshot(combat))
            : shown
            ? rangeRanksFromSnapshot(shown)
            : typeof combatRangeRanks === 'function'
            ? combatRangeRanks(combat)
            : null;
        setData(
            field,
            'rangeRanks',
            rangeRanks
                ? JSON.stringify(
                    Object.fromEntries(
                        [...rangeRanks].map((
                            [key, rank],
                        ) => [key.slice(key.indexOf(':') + 1), rank]),
                    ),
                )
                : '',
        );
        hideTooltip();
        if (selected || selfArm || selectedFlask != null)
        {
            selectedCombatantId = null;
        }
        if (
            selectedCombatantId && selectedCombatantId !== 'player'
            && !combat.enemies.some((enemy) => enemy.id === selectedCombatantId && enemy.alive)
        )
        {
            selectedCombatantId = null;
        }
        renderPlayer();
        renderEnemies({ refreshTargets });
        if (fit)
        {
            battlefieldStage.refresh();
            formationMovement?.refresh();
        }
    }

    function render()
    {
        globalThis.__perfCount?.('render');
        handStrip.primeStripBox();
        renderTopbar();
        syncEditLock();
        renderPotionTray();
        renderCombatantStage({ fit: false, refreshTargets: false });
        renderControls();
        renderCombatTools();
        renderHand({ refreshHitChances: false });
        // The full render owns one final quote/badge update after the new hand
        // faces and costs exist. Individual stage/hand renders retain immediate
        // refreshes; no state or geometry is cached across playback beats.
        syncHitChances();
        // The tools occupy the incoming hand's top band without consuming width.
        // Measure that authored hand before the single full-board HUD/target fit.
        combatTools.flushGeometry();
        battlefieldStage.refresh();
        formationMovement?.refresh();
        applyTargetLayer();
        KeepIntentRowsInside(combatEl);
        refreshAim(); // re-apply the target glow after the board rebuilds
        decorateRoundsScreen();
        // Hint bar context: while aiming, show Confirm/Cancel instead of zone keys.
        setHintMode(selected || selectedFlask != null || selfArm ? 'targeting' : null);
        scheduleAutoCombat();
        handStrip.primeStripBox(false); // a render that never reached the hand leaves nothing primed
    }
    // The end of a played-out sequence. The same sequence as render(), but the renderers say whether they
    // wrote, and the two geometry passes that follow (the tools' measure and the full battlefield fit, which
    // between them force most of the layout in a play) run only when something that can move the board wrote:
    // a stage slot, the top bar, or a hand pass that reshaped the fan. Otherwise the board is as the last beat
    // left it and syncHitChances' own badge placement is all the geometry owed. A skipped playback and the
    // mount/resync paths keep the full render().
    function finishRender()
    {
        globalThis.__perfCount?.('finishRender');
        let moved = false;
        handStrip.primeStripBox();
        if (renderTopbar())
        {
            moved = true;
        }
        syncEditLock();
        renderPotionTray();
        stageWrote = false;
        renderCombatantStage({ fit: false, refreshTargets: false });
        if (stageWrote)
        {
            moved = true;
        }
        renderControls();
        renderCombatTools();
        if (renderHand({ refreshHitChances: false })?.reshaped)
        {
            moved = true;
        }
        syncHitChances();
        if (moved)
        {
            combatTools.flushGeometry();
            battlefieldStage.refresh();
        }
        // The movement grid's cells follow `busy`, which has just cleared: always refreshed (it writes only on change).
        formationMovement?.refresh();
        applyTargetLayer();
        KeepIntentRowsInside(combatEl);
        refreshAim();
        decorateRoundsScreen();
        setHintMode(selected || selectedFlask != null || selfArm ? 'targeting' : null);
        scheduleAutoCombat();
        handStrip.primeStripBox(false);
    }
    // The follow-up symbols and the stance outline (SPEC §4.9, §4.6a).
    function decorateRoundsScreen()
    {
        decorateCombatRoundsScreen(combatEl, combat, {
            armedCardId: selected || null,
            memo: previewMemo.memo,
        });
    }
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('shot'))
    {
        // Shot probes edit the fight directly (a seeded hand, a forced intent) and then render: no dispatch
        // ran, so the memoised previews and knowledge view are dropped here, or the render would read the
        // fight as it was before the edit and refuse the seeded cards.
        window.__renderCombatForShot = () =>
        {
            previewMemo.invalidate();
            return render();
        };
        window.__combatRunForShot = run;
    }

    // The formatted log, memoised on what it reads: the event log object and how much of it is shown,
    // the registries, and the combatants it names. A pass that changes none of them (the several a play
    // makes) reuses the rows; a longer log is formatted once. combatTools asks for the rows only when a
    // reader (drawer or full log) is open or opens.
    let logMemo = null;
    function logEntries()
    {
        const shown = disp?.logLength ?? combat.eventLog.length;
        const who = `${run.name || ''}|${
            combat.enemies.map(enemy => `${enemy.id}:${enemy.enemyId}`).join(',')
        }`;
        if (
            logMemo && logMemo.log === combat.eventLog && logMemo.shown === shown
            && logMemo.registries === registries && logMemo.who === who
        )
        {
            return logMemo.rows;
        }
        globalThis.__perfCount?.('combatLogFormat');
        const rows = combatLogEntries(combat.eventLog.slice(0, shown), {
            registries,
            players: [{
                id: 'player',
                name: CharacterDisplayName(
                    run.customization?.name,
                    runClassIdentity(registries, run).name,
                ),
            }],
            enemies: combat.enemies,
        });
        logMemo = { log: combat.eventLog, shown, registries, who, rows };
        return rows;
    }

    function renderCombatTools()
    {
        debugButton.sync();
        combatTools.update(
            combatToolsModel({
                supported: combat.reactionRulesVersion >= 1,
                enabled: combat.player.reactionsEnabled !== false,
                disabled: busy || combat.phase !== 'player' || hasCardChoice(combat)
                    || !!combat.pendingReaction,
                ...combatToolsState,
                entries: [],
            }),
            { auto: resolveCombatAutomation(readSettings()).enabled, entries: logEntries },
        );
        renderReactionNote();
    }

    function renderReactionNote()
    {
        reactionNote.attach(combatEl);
        // Only the entries after the last note shown can hold a new one: read that tail, never a copy of the
        // whole log (it grows all fight, and this runs on every render).
        const start = Math.max(0, reactionNoteSeen + 1),
            shown = disp?.logLength ?? combat.eventLog.length;
        if (start >= shown)
        {
            return;
        }
        const note = latestReactionNote(combat.eventLog.slice(start, shown), {
            registries,
            players: [{
                id: 'player',
                name: CharacterDisplayName(
                    run.customization?.name,
                    runClassIdentity(registries, run).name,
                ),
            }],
            enemies: combat.enemies,
        });
        if (note)
        {
            reactionNoteSeen = start + note.index;
            reactionNote.show(note.text);
        }
    }

    function renderTopbar()
    {
        const p = combat.player;
        const pv = dv(p);
        const key = JSON.stringify([p, pv, readSettings()]);
        if (topbarRenderKey === key)
        {
            return false;
        }
        // Each piece below is rewritten only when what it draws changed; the key above moves
        // for any player field (stamina, stance) that none of the three shows.
        let wrote = false;
        const write = (node, id, value, apply) =>
        {
            let memo = topbarWrites.get(node);
            if (!memo)
            {
                topbarWrites.set(node, memo = {});
            }
            if (memo[id] === value)
            {
                return;
            }
            memo[id] = value;
            apply();
            wrote = true;
        };
        const blightHud = $('.combat-blight-hud');
        const blightHtml = ashenBlightBarHtml({ ...p, ...pv }, { compact: true });
        write(blightHud, 'blight', blightHtml, () =>
        {
            blightHud.innerHTML = blightHtml;
        });
        // THE MAIN HUD BAR STACK — HP, MP, SP, vertically. Which rows appear is
        // content/resources.js's business, not this screen's. Player Poise belongs
        // only on the combat character card's model surface; it is deliberately
        // absent from this shared map/combat top HUD.
        const host = $('.topbar .resbars-host');
        if (host)
        {
            const mainPlan = resourceBarPlan(registries, 'main', pv, p, resDomains);
            write(host, 'resbars', JSON.stringify(mainPlan.filter(bar => bar.id === 'hp')), () =>
            {
                host.innerHTML = '';
                host.appendChild(
                    resourceBars(mainPlan.filter(bar => bar.id === 'hp'), {
                        surface: 'main',
                        tooltipExtra: poiseTip('player'),
                    }),
                );
                host.querySelectorAll('[data-tip-attached]').forEach(node =>
                {
                    node.tabIndex = 0;
                });
            });
        }
        // WGH6: the same relic tile renderer the rooms use (components/relicRail.js);
        // a HUD whose relic layer is off has no rail and draws none.
        const rail = $('.topbar .relics');
        if (rail)
        {
            write(
                rail,
                'relics',
                JSON.stringify(p.relicIds || []),
                () => mountRelicRail(rail, registries, p.relicIds),
            );
        }
        // Combat potions live in the bottom menu; the shared map HUD is unchanged.
        // Quick Access no longer carries a charge-flask tray — Crimson and Azure
        // moved into the potion belt — so the tray is looked up optionally rather
        // than assumed present. A missing tray is the expected state, not a fault.
        for (const selector of ['.hud-charge-flasks', '.hud-potions'])
        {
            const tray = $('.topbar ' + selector);
            if (!tray)
            {
                continue;
            }
            if (tray.childNodes.length)
            {
                tray.replaceChildren();
                wrote = true;
            }
            if (!tray.hidden)
            {
                tray.hidden = true;
            }
        }
        const shared = $('.topbar .shared-hud');
        if (shared && shared.getAttribute('data-has-utility-potions') !== 'false')
        {
            shared.setAttribute('data-has-utility-potions', 'false');
        }
        topbarRenderKey = key;
        return wrote;
    }

    // THE POTIONS MINIS (owner, 2026-09-14): the WGH8 entries — the charge
    // flasks and the carried consumables, each with its count — as the shared
    // icon tray, hung over the footer Potions control (WGC11) that owns them.
    // The top HUD never draws potions. A tap explains a potion; a second tap (or
    // Enter) opens the Potions list with that potion folded out. The render key
    // lives on the tray, not in a `let`: render() runs before this file's later
    // declarations on the first paint (see `endTurnBeat` above).
    function renderPotionTray()
    {
        renderCombatPotionTray(
            $('.combat-potion-tray'),
            potionEntries(),
            (key) => openPotions(key ?? null),
        );
    }

    // #61 M4 — ONE meter grammar for every threshold-proc row, data-driven so a
    // fourth row needs zero new UI. Display cap is a RULE: at most two proc
    // meters render as bars (the two closest to threshold); the rest collapse
    // to ring-fill pips in the status row — same fill semantics, smaller
    // grammar, independent of how many rows content ships.
    // All three read the PACED view (dv) — the snapshot during playback, the
    // live entity otherwise — so meters move on their own beat (Sunna's gate).
    function procDisplayPlan(entity)
    {
        const v = dv(entity);
        const live = Object.entries(v.statuses || {})
            .filter(([sid, inst]) =>
            {
                const def = registries.statuses.get(sid);
                return def && def.proc && inst.meter && inst.meter.value > 0;
            })
            .sort((a, b) => b[1].meter.value / b[1].meter.max - a[1].meter.value / a[1].meter.max);
        // WCF2 ordered active stack (models/CombatantStackModel.js): HP, other
        // resources, buildup by fill, stance, icons; at most five rows. Buildup
        // that does not fit joins the icon row as a ring pip.
        // Poise is hidden on the HUD (owner 2026-11-07); the inspect panel keeps it. It is never drawn, so it must not take a stack row.
        const resources = resourceBarPlan(registries, 'model', v, entity, resDomains).map((bar) =>
            bar.id
        ).filter((id) => id !== 'poise');
        if (
            entity.kind === 'enemy'
            && arcaneExposureReceipt(registries, v, disp ? disp.arcaneEvents : recentArcaneEvents)
        )
        {
            resources.push('arcaneExposure');
        }
        const icons = Object.entries(v.statuses || {}).filter(([sid, inst]) =>
        {
            const def = registries.statuses.get(sid);
            return def && !(def.proc && (inst.meter ? inst.meter.value : inst.stacks) <= 0);
        }).length;
        // An entity with no HP row (a legacy fixture) keeps the old two-bar split
        // rather than failing the whole combatant render.
        if (!resources.includes('hp'))
        {
            return {
                bars: live.slice(0, 2).map(([sid]) => sid),
                pips: live.slice(2).map(([sid]) => sid),
                hidden: [],
            };
        }
        const stack = planCombatantStack({
            resources,
            buildups: live.map(([sid]) => sid),
            stance: Boolean(entity.stanceId),
            icons,
        });
        const buildups = new Set(live.map(([sid]) => sid));
        return {
            bars: stack.bars.filter((id) => buildups.has(id)),
            pips: [...stack.promoted],
            hidden: [...stack.hidden],
        };
    }

    function hasResistAgainst(entity, statusId)
    {
        return Object.entries(dv(entity).statuses || {}).some(([sid, inst]) =>
        {
            const d = registries.statuses.get(sid);
            return d && d.resists && d.resists.status === statusId
                && (inst.meter ? inst.meter.value : inst.stacks) > 0;
        });
    }

    /**
     * answerOnTap(el, contentFn) — a tap IS the question on a phone, where
     * `attachTooltip`'s hover clock never runs and its touch route wants a
     * double tap. Without this a tap on a status pip travels to the frame,
     * which answers with a DIFFERENT reading (its own glance) over the top of
     * the one the player asked for. It yields entirely while a card or flask is
     * armed: then a tap on the frame is a play, and swallowing it would make
     * the pips dead patches on a target.
     */
    function answerOnTap(el, contentFn)
    {
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
        el.addEventListener('keydown', event =>
        {
            if (!['Enter', ' '].includes(event.key) || selected || selectedFlask != null || selfArm)
            {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            el.click();
        });
        el.addEventListener('click', (event) =>
        {
            if (selected || selectedFlask != null || selfArm)
            {
                return;
            }
            event.stopPropagation();
            showTooltipFor(el, contentFn(), { intent: 'above', align: 'center' });
        });
    }

    // Every status icon's inputs as plain data. The row is drawn from these and the
    // stage keys it by them, so what is keyed is exactly what is drawn.
    function statusRows(entity)
    {
        const plan = entity.kind === 'enemy' ? procDisplayPlan(entity) : { bars: [], pips: [] };
        const rows = [];
        // Evasion and Precision stacks have one home: the dedicated defense badge. Prepared
        // reaction charges remain available in the actor's inspection details.
        for (const [sid, inst] of Object.entries(dv(entity).statuses || {}))
        {
            if (combat.combatExpansionVersion === 2 && (sid === 'evade' || sid === 'precision'))
            {
                continue;
            }
            const def = registries.frameworkTerms.withStatusWords(
                registries.statuses.get(sid, entity),
            );
            const stacks = inst.meter ? inst.meter.value : inst.stacks;
            const presentation = statusInstancePresentation(def, inst);
            // M1's "absent at zero", applied to pips too: a spent proc row (Mana 0
            // after a burst) is an empty frame, not information (Sunna's S-flag).
            if (def.proc && stacks <= 0)
            {
                continue;
            }
            const semanticAttrs = statusInstanceSemanticAttrs(presentation);
            const pip = plan.pips.includes(sid);
            rows.push({
                sid,
                glyph: def.icon || '?',
                count: presentation.valueText,
                tone: def.tint || 'var(--muted)',
                ring: pip,
                label: semanticAttrs['aria-label'],
                statusId: semanticAttrs['data-status-id'],
                valueToken: semanticAttrs['data-status-value-token'],
                tipTitle: presentation.label,
                tipText: presentation.tooltip,
                build: inst.meter ? { value: inst.meter.value, max: inst.meter.max } : null,
                fillPct: pip ? Math.min(100, (inst.meter.value / inst.meter.max) * 100) : null,
            });
        }
        return rows;
    }

    function statusRow(entity, { inspection = false } = {}, rows = statusRows(entity))
    {
        // The status row is THE shared icon tray (components/iconTray.js) — the
        // reference the relic rail and the Potions minis inherit: one round Pip per
        // effect, its count a round StatePill on the corner, one row that never
        // wraps. Each meaningful battlefield detail has its own half-second
        // explanation; the frame remains the broader reading when the pointer
        // leaves a detail. A tap explains at once, and yields while a card or flask
        // is armed: then a tap on the frame is a play, and swallowing it would
        // make the pips dead patches on a target.
        const row = iconTray({ label: t('iconTray.status'), attrs: { class: 'statuses' } });
        markUiComponent(row, UI.statusEffectTray, entity.kind);
        row.dataset.morphKeep = 'true'; // a morph of the meters (an HP or Block change) leaves the tray in the badge row alone
        const armed = () => !inspection && !!(selected || selectedFlask != null || selfArm);
        for (const status of rows)
        {
            const statusTip = () =>
            {
                let extra = '';
                if (status.build)
                {
                    extra = `<br>Build-up: ${status.build.value} / ${status.build.max}`;
                }
                return `<div class="tt-title">${esc(status.tipTitle)}</div>${
                    esc(status.tipText)
                }${extra}`;
            };
            const el = trayIcon({
                glyph: status.glyph,
                count: status.count,
                tone: status.tone,
                ring: status.ring,
                label: status.label,
                attrs: { class: 'status-icon' },
                tip: statusTip,
                yieldTap: armed,
            });
            el.setAttribute('data-status-id', status.statusId);
            el.setAttribute('data-status-value-token', status.valueToken);
            // Collapsed proc meter (M4 display cap): ring-fill pip — the pip's own
            // background is a conic fill in the row's tint, same value/threshold
            // semantics as the bar it stands in for. A resistance pip's number is its
            // countdown (M3 — the receipt reads in turns); every other pip keeps its
            // stack count, and that choice is made where `shownValue` is derived.
            if (status.ring)
            {
                el.classList.add('proc-pip');
                el.style.background =
                    `conic-gradient(${status.tone} ${status.fillPct}%, transparent ${status.fillPct}%)`;
            }
            row.appendChild(el);
        }
        // The final +N tile opens the inspector, which lists every effect.
        // Like the pips, it yields while a card or flask is armed: the tap is a play.
        setIconTrayOverflow(row, (opener) =>
        {
            if (armed())
            {
                return false;
            }
            openCombatantDoor(
                combatantSubject(entity.kind === 'enemy' ? 'enemy' : 'player', entity),
                opener,
            );
        });
        return row;
    }

    // Stagger's own text, from the status def (data), so a poise tooltip cannot
    // drift from the balance numbers. Passed INTO the renderer rather than known
    // by it — resbars.js must not learn what poise is. Kind-aware since the
    // player grew a vessel (2026-08-14): an enemy's meter fills and staggers; the
    // player's is real-but-empty — its max is true (equipment + relics), and the
    // tooltip says out loud that nothing moves it yet, because a vessel that
    // implies a live mechanic it does not have is the lie the refusal path
    // exists to prevent. When the player-poise mechanics land, this branch is
    // the sentence that must change with them.
    function poiseTip(kind, entity = null)
    {
        return (bar) =>
        {
            if (bar.id === 'hp')
            {
                const wardHp = FixCoreStackPoolPoints(
                    combat,
                    entity || combat.player,
                    WARD_STATUS_ID,
                );
                return wardHp > 0
                    ? `${esc(helpText('hp'))}<br>${
                        esc(UiFullText('combat.protection.hpWardAria', {
                            hp: (entity || combat.player).hp,
                            maxHp: (entity || combat.player).maxHp,
                            ward: wardHp,
                        }))
                    }`
                    : esc(helpText('hp'));
            }
            if (bar.id === 'block')
            {
                return esc(helpText(bar.id));
            }
            if (['precision', 'evasion', 'critChance'].includes(bar.id))
            {
                return esc(UiFullText(`combat.stat.${bar.id}`));
            }
            if (bar.id === 'poiseGuard' || bar.id === 'wardGuard')
            {
                return esc(UiFullText(`combat.protection.${bar.id}`));
            }
            if (['mana', 'stamina'].includes(bar.id))
            {
                return esc(helpText(bar.id));
            }
            if (bar.id !== 'poise')
            {
                return '';
            }
            if (kind === 'player')
            {
                return esc(helpText('playerPoise'));
            }
            const staggered = registries.frameworkTerms.withStatusWords(
                registries.statuses.get('staggered'),
            );
            const stagDesc = (staggered && staggered.tooltip) || '';
            return esc(helpText('enemyPoise', { effect: stagDesc }));
        };
    }

    // Perception gates intent knowledge (and what auto-play may know), not the hit-% badge.
    function hitChanceKnown(enemy)
    {
        const ownerId = combat.playerKey || 'player';
        return enemy.knowledgeAction?.reads?.[ownerId]?.visibility === 'exact';
    }

    function hitChanceBadge(enemy)
    {
        if (combat.combatExpansionVersion !== 2 || !enemy.alive || !selected)
        {
            return null;
        }
        let preview;
        try
        {
            const inst = selected && findInst(selected);
            const carrier = inst
                && resolveCombatCard(combat, inst, {
                    upcastRanks: upcastRanksByCard.get(selected),
                });
            if (!hitBadgeTargetIds(carrier, [enemy]).length)
            {
                return null;
            }
            preview = previewCardHit(combat, selected, enemy.id, upcastRanksByCard.get(selected), {
                observerId: combat.playerKey || 'player',
                rangeRoute: rangeRoutesByCard.get(selected) ?? 'advance',
            });
        }
        catch
        {
            return null;
        }
        // An insight contest has no hit chance and no range: the badge prices the DC the d20 + attributes + rank must reach.
        const label = rangeHitLabel(preview, {
            targetId: enemy.id,
            certainHits: FixCoreHitRollOff(combat.fixCoreRules || combat.gameProfile?.fixCoreRules),
        });
        // Owner, 2026-11-14: in a Core 2 fight the badge is the per-target quote (the HP this enemy loses, its cause word or refusal, and the
        // Stamina or Mana it costs when that differs from the face); a fight that still rolls to hit keeps its hit chance beside it.
        const quote = targetQuoteFor(enemy, preview);
        if (quote)
        {
            return targetQuoteBadge(
                quote,
                FixCoreHitRollOff(combat.fixCoreRules || combat.gameProfile?.fixCoreRules)
                    ? null
                    : label,
                preview,
            );
        }
        if (!label)
        {
            return null;
        }
        const node = document.createElement('span');
        node.className = 'combat-hit-chance';
        if (label.length > 6)
        {
            node.dataset.rangeDetail = 'true';
        }
        node.dataset.rollMode = preview.advantage
            ? 'advantage'
            : preview.disadvantage
            ? 'disadvantage'
            : 'neutral';
        node.textContent = label;
        node.setAttribute(
            'aria-label',
            t(preview?.contest ? 'combat.quote.contestAria' : 'combat.quote.chanceAria', {
                chance: node.textContent,
            }),
        );
        return node;
    }

    // The enemy the card face is priced against while a card is selected: the last aimed one, else the first it can hit.
    function quoteReferenceId()
    {
        const legal = cardTargets(selected).legalIds;
        return (lastTargetId && legal.includes(lastTargetId)
            ? lastTargetId
            : legal.find(id => getEntity(combat, id)?.kind === 'enemy')) ?? null;
    }

    function targetQuoteFor(enemy, hitPreview)
    {
        if (!fixCoreEnabled(combat) || hitPreview?.contest)
        {
            return null;
        }
        try
        {
            const referenceId = quoteReferenceId();
            return TargetQuote({
                preview: previewCard,
                combat,
                instanceId: selected,
                targetId: enemy.id,
                ranks: upcastRanksByCard.get(selected),
                reference: referenceId
                    ? previewCard(combat, selected, referenceId, upcastRanksByCard.get(selected))
                    : null,
                hitPreview,
            });
        }
        catch
        {
            return null;
        }
    }

    function targetQuoteBadge(quote, chanceLabel, hitPreview)
    {
        const node = document.createElement('span');
        node.className = 'combat-hit-chance target-quote';
        node.dataset.quoteKind = quote.kind;
        node.dataset.rollMode = hitPreview.advantage
            ? 'advantage'
            : hitPreview.disadvantage
            ? 'disadvantage'
            : 'neutral';
        const part = (className, text, attrs = {}) =>
        {
            const span = document.createElement('span');
            span.className = className;
            span.textContent = text;
            Object.assign(span.dataset, attrs);
            node.append(span);
        };
        part('target-quote-text', quote.text);
        if (quote.poise)
        {
            part('target-quote-poise', quote.poise, { break: String(!!quote.poiseBreaks) });
        }
        if (quote.splashText)
        {
            part('target-quote-splash', quote.splashText);
        }
        if (quote.stamina != null)
        {
            part('target-quote-cost', String(quote.stamina), { resource: 'stamina' });
        }
        if (quote.mana != null)
        {
            part('target-quote-cost', String(quote.mana), { resource: 'mana' });
        }
        if (chanceLabel)
        {
            part('target-quote-chance', chanceLabel);
        }
        const spoken = [quote.label];
        if (quote.splashLabel)
        {
            spoken.push(quote.splashLabel);
        }
        if (quote.stamina != null)
        {
            spoken.push(t('combat.quote.staminaAria', { amount: quote.stamina }));
        }
        if (quote.mana != null)
        {
            spoken.push(t('combat.quote.manaAria', { amount: quote.mana }));
        }
        if (chanceLabel)
        {
            spoken.push(t('combat.quote.chanceAria', { chance: chanceLabel }));
        }
        node.setAttribute('aria-label', spoken.join('. '));
        return node;
    }

    function syncHitChances()
    {
        releaseRangeAction();
        releaseRangeAction = () =>
        {};
        const inst = selected && findInst(selected);
        const definition = inst
            && resolveCombatCard(combat, inst, { upcastRanks: upcastRanksByCard.get(selected) });
        const hostile = cardAffectsEnemies(definition);
        const selectedCard = hostile
            && combatEl.querySelector(
                '.hand .card[data-instance-id="' + CSS.escape(selected) + '"]',
            );
        const eligibleIds = definition?.playIf ? cardTargets(selected).legalIds : null;
        for (const enemy of combat.enemies)
        {
            const frame = enemyFrames.get(enemy.id)?.box;
            if (!frame)
            {
                continue;
            }
            // Update the existing badge in place: removing and re-adding it dirtied
            // layout, and the placement pass right after read it back (forced layout).
            const existing = frame.querySelector(':scope > .combat-hit-chance');
            const badge = !eligibleIds || eligibleIds.includes(enemy.id)
                ? hitChanceBadge(enemy)
                : null;
            if (!badge)
            {
                existing?.remove();
            }
            else
            {
                if (!existing)
                {
                    frame.append(badge);
                }
                else if (
                    existing.className !== badge.className
                    || existing.textContent !== badge.textContent
                    || existing.dataset.rollMode !== badge.dataset.rollMode
                    || existing.dataset.rangeDetail !== badge.dataset.rangeDetail
                    || existing.dataset.quoteKind !== badge.dataset.quoteKind
                )
                {
                    existing.replaceWith(badge);
                }
            }
        }
        if (selectedCard && !inputBusy() && !enemyPlayback && !combat.pendingReaction)
        {
            const targetId = eligibleIds
                ? quoteReferenceId()
                : (lastTargetId
                    ?? cardTargets(selected).legalIds.find(id =>
                        getEntity(combat, id)?.kind === 'enemy'
                    ));
            try
            {
                const quote = previewCard(
                    combat,
                    selected,
                    targetId,
                    upcastRanksByCard.get(selected),
                );
                releaseRangeAction = mountCombatRangeAction(selectedCard, quote, {
                    targetName: id =>
                        registries.enemies.get(getEntity(combat, id)?.enemyId)?.name || id,
                    onCancel: () =>
                    {
                        selected = null;
                        selfArm = null;
                        clearSelection();
                        syncCardSelection();
                        selectedCard.focus({ preventScroll: true });
                    },
                    onChoose: route =>
                    {
                        const instanceId = selected;
                        rangeRoutesByCard.set(instanceId, route);
                        upcastPreviewRefresh = true;
                        try
                        {
                            handRenderKey = null;
                            renderHand({ refreshHitChances: false });
                        }
                        finally
                        {
                            upcastPreviewRefresh = false;
                        }
                        syncCardSelection();
                        combatEl.querySelector(`.combat-range-action [data-range-route="${route}"]`)
                            ?.focus({ preventScroll: true });
                    },
                });
            }
            catch
            {
                /* A stale resolving hand never quotes another action. */
            }
        }
        // A badge added or removed here is centred at once, whatever the motion setting (the pose observer does not watch it).
        battlefieldStage.placeHitBadges();
    }

    function emptyPoiseTrough()
    {
        const row = registries.resources.get(POISE_RESOURCE);
        return {
            id: POISE_RESOURCE,
            name: row.name,
            glyph: row.glyph || '',
            tint: row.tint,
            weight: row.weight,
            band: row.band || null,
            cur: 0,
            max: 0,
            pct: 0,
            lengthPct: 100,
            domain: 0,
            labelMax: 0,
        };
    }

    // The Poise bar sits under HP as Poise left, an empty trough at 0/0.
    // With stagger.poise off there is no Poise, so no bar at all.
    function withPoiseBar(plan)
    {
        if (!PoiseEnabled(combat))
        {
            return plan.filter((bar) => bar.id !== POISE_RESOURCE);
        }
        if (!plan.some((bar) => bar.id === POISE_RESOURCE))
        {
            plan.push(emptyPoiseTrough());
        }
        return plan.map((bar) =>
            bar.id === POISE_RESOURCE
                ? PoiseBarRemaining(bar)
                : bar
        );
    }

    // Everything the meter strip is drawn from, as plain data (the stage keys the strip by `key`).
    function meterInputs(entity)
    {
        const v = dv(entity);
        const procPlan = entity.kind === 'enemy' ? procDisplayPlan(entity) : null;
        const stackHidden = new Set(procPlan ? procPlan.hidden : []);
        const expanded = combat.combatExpansionVersion === 2;
        const shownBar = (bar) =>
            !stackHidden.has(bar.id)
            && (!expanded || bar.id === 'hp' || bar.id === POISE_RESOURCE);
        const fullPlan = resourceBarPlan(
            registries,
            'model',
            v,
            entity,
            resDomains,
        );
        const plan = withPoiseBar(fullPlan.filter(shownBar));
        const hp = {
            hud: {
                ...protectionPresentation(v),
                evasion: combat.combatExpansionVersion === 2
                    ? (v.statuses?.evade?.stacks || 0)
                    : null,
                precision: combat.combatExpansionVersion === 2
                    ? (v.statuses?.precision?.stacks || 0)
                    : null,
                ac: acFor(combat, entity),
                counterStacks: v.counterStacks ?? entity.counterStacks ?? 0,
                ...(FixCoreCounterStacks(combat)
                    ? { counterDecay: FixCoreCounterStacks(combat).decayPerTurn }
                    : {}),
                enemyCounter: entity.kind === 'enemy',
                reflectStacks: v.reflectStacks ?? entity.reflectStacks ?? 0,
            },
            // The holder's own numbers (its gear Evasion), not the player's.
            evadeHelp: fixCoreEnabled(combat)
                ? registries.statuses.get('evade', entity)?.tooltip
                : undefined,
            precisionHelp: fixCoreEnabled(combat)
                ? registries.statuses.get('precision', entity)?.tooltip
                : undefined,
            poiseHelp: poiseHelpText(combat, v),
            broken: !!v.broken, // Wave 3: re-render the Poise bar and the fighter when Broken starts or ends
            wardHp: FixCoreStackPoolPoints(
                combat,
                v,
                WARD_STATUS_ID,
            ),
            wardHelp: fixCoreProtectionDescription(combat, v, 'ward')
                || UiFullText('combat.protection.ward'),
        };
        const arcane = procPlan && !stackHidden.has('arcaneExposure')
            ? arcaneExposureReceipt(registries, v, disp ? disp.arcaneEvents : recentArcaneEvents)
            : null;
        const procs = procPlan && !expanded
            ? procPlan.bars.map((sid) => ({
                sid,
                value: v.statuses[sid].meter.value,
                max: v.statuses[sid].meter.max,
                resisted: hasResistAgainst(entity, sid),
            }))
            : [];
        return { v, plan, stackHidden, hp, procs, key: [entity.kind, plan, hp, arcane, procs] };
    }

    function meterBars(entity, { tooltips = true, inputs = meterInputs(entity) } = {})
    {
        const { v, stackHidden, plan, hp, procs } = inputs;
        const wrap = meters([], { class: 'meters tight' });
        // THE UNDER-MODEL HUD — "should really just show health and poise", his
        // words. Same renderer, same table, different surface: the rows carry which
        // surfaces they appear on, so the two-HUD split he drew is DATA and neither
        // screen decides it. Since 2026-08-14 that sentence is true of the player
        // too: the player entity carries the real-but-empty vessel, so his strip
        // shows health and poise exactly as the enemies' do — and a zero-threshold
        // entity still refuses (no meter → ABSENT).
        // Resources the WCF2 stack could not fit stay readable in the inspector (see meterInputs).
        const bars = resourceBars(plan, {
            surface: 'model',
            tooltipExtra: poiseTip(entity.kind, entity),
            tooltips,
            showLabels: entity.kind === 'player',
        });
        for (const bar of plan)
        {
            const el = bars.querySelector(`[data-res="${bar.id}"]`);
            if (!el)
            {
                continue;
            }
            if (tooltips)
            {
                el.tabIndex = 0;
            }
            if (bar.id === 'hp')
            {
                markUiComponent(el, UI.healthStatusBar, entity.kind);
                const poiseEl = bars.querySelector('.as-meter[data-res="poise"]');
                const next = poiseEl && el.nextSibling === poiseEl
                    ? poiseEl.nextSibling
                    : el.nextSibling;
                const { hud, evadeHelp, precisionHelp, poiseHelp, wardHelp } = hp;
                // The Poise bar joins the HP row: bars stacked, then one badge row. The status tray is seated in that badge row by combatantFrame.js.
                const row = combatHealthRow(el, hud, {
                    tooltips,
                    blockHelp: helpText('block'),
                    evadeHelp,
                    precisionHelp,
                    poiseHelp,
                    wardHelp,
                    persistent: true,
                    poise: poiseEl,
                });
                bars.insertBefore(row, next);
                ApplyHealthWard(el, HealthWardView(v.hp, v.maxHp, hp.wardHp));
                if (poiseEl)
                {
                    poiseEl.dataset.broken = String(!!v.broken);
                    // Broken: the empty bar says so in words until Broken ends and it refills (the bar's own number would read 0).
                    const poiseValue = poiseEl.querySelector('.m-value');
                    if (v.broken && poiseValue)
                    {
                        poiseValue.textContent = t('combat.broken.label');
                        poiseValue.setAttribute('aria-label', t('combat.broken.label'));
                    }
                    // Bonus Poise (owner, 2026-11-15; purple 2026-11-24): "8/8" in yellow then "+5" in purple, and a purple segment on the bar, while Poise is above its base maximum.
                    if (!v.broken)
                    {
                        ApplyPoiseBonus(poiseEl, PoiseBonusView(v.persistentPoise));
                    }
                }
            }
            if (bar.id === 'poise')
            {
                markUiComponent(el, UI.poiseStatusBar, entity.kind);
            }
        }
        // The near-break pulse (PoiseNearBreak) is a per-row display rule, not a resource fact; it stays
        // on this screen rather than moving into the shared renderer.
        for (const bar of plan)
        {
            if (PoiseNearBreak(bar))
            {
                const el = bars.querySelector('.as-meter[data-res="poise"]');
                if (el)
                {
                    el.classList.add('pulse');
                }
            }
        }
        while (bars.firstChild)
        {
            wrap.appendChild(bars.firstChild);
        }
        if (entity.kind === 'enemy')
        {
            const arcane = stackHidden.has('arcaneExposure')
                ? null
                : renderArcaneExposure(
                    registries,
                    v,
                    disp ? disp.arcaneEvents : recentArcaneEvents,
                    { tooltips },
                );
            if (arcane)
            {
                wrap.appendChild(arcane);
            }
            // #61 M1/M4: the shipped bleedbar, generalized into the one grammar —
            // a thin bar per threshold-proc row (max two, procDisplayPlan's cap),
            // tint + glyph nub from the row's own data, absent at zero. Numbers
            // live in the tooltip; the bar's job is HOW CLOSE, at a glance.
            for (const { sid, resisted } of procs)
            {
                // v, not entity: the bar is the thing the drain animates, so it must
                // read the paced snapshot like every other meter on this card.
                const inst = v.statuses[sid];
                const def = registries.frameworkTerms.withStatusWords(registries.statuses.get(sid));
                // A threshold-proc row is a skinny Meter in the row's own tint, with the
                // row's glyph as its plate — hue is never the only channel. S2: an
                // active resistance stripes the fill, so the state reads without a
                // tooltip.
                const meterEl = meter({
                    id: sid,
                    valueNode: engravedIcon(def.icon || 'unknown') || document.createTextNode('?'),
                    cur: inst.meter.value,
                    max: inst.meter.max,
                    pct: Math.min(100, (inst.meter.value / inst.meter.max) * 100),
                    ariaLabel: `${def.name} ${inst.meter.value} of ${inst.meter.max}`,
                    attrs: {
                        class: `procbar${resisted ? ' resisted' : ''}`,
                        style: { '--meter-tone': def.tint || 'var(--muted)' },
                    },
                    trackAttrs: { class: 'bar procbar-track', dataset: { status: sid } },
                });
                meterEl.dataset.status = sid;
                markUiComponent(meterEl, UI.procStatusBar, sid);
                // A proc bar is a status row: it answers for itself like the pips.
                const procTip = () =>
                    `<div class="tt-title">${
                        esc(def.name)
                    }</div>${inst.meter.value} / ${inst.meter.max}. ${esc(statusTooltipText(def))}`;
                attachTooltip(meterEl, procTip);
                answerOnTap(meterEl, procTip);
                wrap.appendChild(meterEl);
            }
        }
        // WCM0: each row names its kind; the configured kinds wait for selection.
        for (const row of wrap.children)
        {
            markMeterRow(
                row,
                row.dataset.meterRow === 'hp' || row.dataset.res === 'hp'
                    ? 'hp'
                    : row.classList.contains('procbar')
                    ? 'buildup'
                    : 'resource',
            );
        }
        return wrap;
    }

    function markMeterRow(node, kind)
    {
        node.dataset.meterRow = kind;
        if (meterRowSelectedOnly(kind))
        {
            node.dataset.selectedOnly = 'true';
        }
        return node;
    }

    function bindAbilityBadge(chip, entity, abilityId)
    {
        const ability = () =>
            activeCombatAbilities(registries, entity).find(row => row.id === abilityId);
        chip.classList.add('combat-ability-badge');
        chip.tabIndex = 0;
        chip.setAttribute('role', 'button');
        chip.setAttribute('data-focusable', 'true');
        chip.setAttribute('aria-haspopup', 'dialog');
        chip.setAttribute(
            'aria-label',
            `Inspect active skills and effects: ${ability()?.name || chip.textContent}`,
        );
        attachTooltip(chip, () =>
        {
            const row = ability();
            return row
                ? `<div class="tt-title">${esc(row.name)}</div><p>${
                    esc(row.detail)
                }</p><p>Click or tap to inspect all active skills and effects.</p>`
                : '';
        }, { intent: 'above', align: 'center' });
        const inspect = event =>
        {
            if (event.type === 'keydown' && !['Enter', ' '].includes(event.key))
            {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            openCombatantDoor(combatantSubject('player', entity), chip);
        };
        chip.addEventListener('click', inspect);
        chip.addEventListener('keydown', inspect);
    }

    // The settings object is part of every slot key (any setting can restyle any slot), but as a short stamp
    // that moves only when the serialised settings do, not the whole text five times over.
    // Set by renderPlayer/renderEnemies whenever they wrote; finishRender clears it before its stage pass and reads it after.
    let stageWrote = false;
    let settingsText = null, settingsSerial = 0;
    function settingsStamp()
    {
        const text = JSON.stringify(readSettings());
        if (text !== settingsText)
        {
            settingsText = text;
            settingsSerial++;
        }
        return settingsSerial;
    }

    let playerArtKey = null;
    let playerRenderKey = null;
    let topbarRenderKey = null;
    let handRenderKey = null;
    let handPreviewCache = { stateKey: null, cards: new Map() };
    let handPaintedIds = null;
    let lastEndTurnPlayable = null;
    const enemyFrames = new Map();

    // Each combatant slot (leading / name / meters / statuses / chips / classes) is keyed on
    // the data it is drawn from. A slot whose key is unchanged is left in the frame, so one
    // changed number no longer rebuilds the whole HUD. The frame-wide `renderKey` below still
    // gates the frame's non-slot work (pose, attributes).
    function writeSlots(box, record, keys, build)
    {
        const changed = {};
        let any = false;
        for (const name of Object.keys(keys))
        {
            if (record.slotKeys[name] !== keys[name])
            {
                changed[name] = true;
                any = true;
            }
        }
        // The frame's classes are reconciled either way (a repeat is a no-op); only a changed key is a write.
        if (!any)
        {
            updateCombatantSlots(box, { classNames: build.classNames() });
            return false;
        }
        const slots = { classNames: build.classNames() };
        if (changed.leading)
        {
            slots.leading = build.leading();
        }
        if (changed.name)
        {
            slots.name = build.name();
        }
        if (changed.meters)
        {
            slots.meters = build.meters();
        }
        if (changed.statuses)
        {
            slots.statuses = build.statuses();
        }
        if (changed.chips)
        {
            slots.chips = build.chips();
        }
        updateCombatantSlots(box, slots);
        record.slotKeys = keys;

        return true;
    }

    const playerSlots = { slotKeys: {} };
    function renderPlayer()
    {
        const zone = $('.player-zone');
        const p = combat.player;
        const figure = figureSpec(registries, run.loadout, run.class);
        const animation = combatEquipmentAnimationForLoadout(registries, run.loadout, run.class);
        const artKey = JSON.stringify([
            run.class,
            run.customization,
            figure.armourId,
            selectedProfile(),
            smashProfile(),
            animation?.setId,
            animation?.grip,
            spritesAreEnabled(),
            document.documentElement.dataset.effects,
        ]);
        const existing = artKey === playerArtKey ? zone.querySelector('.combatant.player') : null;
        const renderKey = JSON.stringify([
            artKey,
            p,
            dv(p),
            run.attributes,
            run.loadout,
            selected,
            selfArm,
            playerRest,
            heldStances.get(),
            heldKinds.get(),
            readinessOrder,
            readSettings(),
        ]);
        if (existing && playerRenderKey === renderKey)
        {
            return false;
        }
        if (!existing)
        {
            stageFor(zone)?.dispose?.();
            zone.replaceChildren();
            playerSlots.slotKeys = {};
        }
        playerArtKey = artKey;
        if (
            isReaverAttackEligible({
                classId: run.class,
                figure,
                customization: run.customization,
                spritesEnabled: spritesAreEnabled(),
            })
        )
        {
            preloadReaverAttackFrames();
        }
        const settings = settingsStamp();
        const stanceDef = p.stanceId
            ? registries.frameworkTerms.withStanceWords(registries.stances.get(p.stanceId))
            : null;
        const companionRows = [];
        for (const id of combat.companions || [])
        {
            if (!registries.companions.has(id))
            {
                continue;
            }
            const def = registries.companions.get(id);
            companionRows.push({
                id,
                def,
                fightsLeft: ((run.companions || []).find((row) => row.id === id) || {}).combatsLeft
                    || 1,
            });
        }
        const abilityName = (id) =>
            activeCombatAbilities(registries, p).find(row => row.id === id)?.name;
        const playerName = combatantName('player', p);
        const nameLabel = `${
            CharacterDisplayName(run.customization?.name, runClassIdentity(registries, run).name)
        } · Lv ${characterLevel(run)}`;
        const meterIn = meterInputs(p);
        const statusIn = statusRows(p);
        const classNames = () => [
            selfArm ? 'armed' : '',
            dv(combat.player).broken ? 'broken' : '',
            selectedCombatantId === 'player' ? 'context-selected' : '',
        ];
        const keys = {
            classes: JSON.stringify(classNames()),
            leading: JSON.stringify([playerName, settings]),
            name: JSON.stringify([nameLabel, settings]),
            meters: JSON.stringify([meterIn.key, settings]),
            statuses: JSON.stringify([statusIn, settings]),
            chips: JSON.stringify([
                stanceDef && [p.stanceId, stanceDef.name, stanceDef.icon, abilityName(p.stanceId)],
                companionRows.map((
                    { id, def, fightsLeft },
                ) => [id, def.name, def.blurb, fightsLeft]),
                settings,
            ]),
        };
        const build = {
            classNames,
            leading: () => [
                combatantInfo(
                    combatantName('player', p),
                    opener => openCombatantDoor(combatantSubject('player', p), opener),
                ),
            ],
            name: () =>
                markMeterRow(labelStack({ label: nameLabel, attrs: { class: 'nm' } }), 'name'),
            meters: () => meterBars(p, { inputs: meterIn }),
            statuses: () => statusRow(p, {}, statusIn),
            chips: () =>
            {
                const chips = [];
                if (stanceDef)
                {
                    const st = stanceDef;
                    // The stance is a StatePill in its own tone — ember by default, frost for
                    // Bulwark, which is the stance's own colour and not this screen's.
                    const chip = pill({
                        label: st.name,
                        attrs: {
                            class: `stance-chip lg ${p.stanceId}`,
                            dataset: { tone: p.stanceId === 'bulwark' ? 'frost' : 'ember' },
                        },
                    });
                    if (st.icon)
                    {
                        chip.prepend(glyph(st.icon, { class: 'ic' }));
                    }
                    bindAbilityBadge(chip, p, p.stanceId);
                    // WCM4: in formation the chip is the stance strip, after the buildup rows.
                    markMeterRow(chip, 'stance');
                    chips.push(chip);
                }
                // SPEC §14.3: each companion travelling with the run stands beside the
                // player as an ally portrait — its name and the fights it has left.
                for (const { id, def, fightsLeft } of companionRows)
                {
                    const chip = pill({
                        label: t('combat.companion.left', { name: def.name, n: fightsLeft }),
                        attrs: { class: 'companion-chip', dataset: { companion: id } },
                    });
                    chip.setAttribute('title', def.blurb);
                    const art = alternativeCompanionIcon(id);
                    if (art)
                    {
                        chip.prepend(art);
                    }
                    chips.push(chip);
                }
                return chips;
            },
        };
        const slots = existing ? null : {
            role: 'player',
            entityId: 'player',
            leading: build.leading(),
            classNames: build.classNames(),
            sprite: profilePlayerSprite(run.customization || {}, run.class, figure.armourId, {
                animation,
                view: 'combat',
                selectedWeaponProfile: selectedProfile(),
                classSmashProfile: smashProfile(),
            }),
            name: build.name(),
            meters: build.meters(),
            trailing: [build.statuses(), ...build.chips()],
        };
        const box = existing ? existing : combatantFrame(slots);
        let wrote;
        if (existing)
        {
            wrote = writeSlots(box, playerSlots, keys, build);
            // A reused frame keeps its listeners; only the per-render attributes move.
            refreshCombatantContext(box, playerName);
        }
        else
        {
            playerSlots.slotKeys = keys;
            wrote = true;
            wireCombatantContext(box, playerName);
        }
        // When a self/buff card is armed, the player is a confirmable target.
        // Publish that temporary target through the same unified focus door as an
        // enemy target. Without this, armSelf() asks focusFirst() for the player,
        // focusFirst() correctly refuses the non-focusable frame, and the cursor
        // remains on the card: a second controller Confirm then toggles the card
        // off instead of committing it.
        if (selfArm)
        {
            const armedInst = findInst(selfArm);
            const armedDef = armedInst ? resolveCard(registries, armedInst) : null;
            box.dataset.focusable = '';
            box.tabIndex = -1;
            box.setAttribute('role', 'button');
            box.setAttribute(
                'aria-label',
                `Confirm ${armedDef?.name || 'selected card'} on ${playerName}`,
            );
        }
        if (!existing)
        {
            box.addEventListener('click', (event) =>
            {
                event.stopPropagation();
                if (selfArm)
                {
                    playCard(selfArm, null);
                }
                // Self-and-all (owner 2026-11-18 section 22): the player is a legal target of a card that affects them and every enemy.
                else if (selected && pendingTargetPlan().legalIds.includes(combat.player.id))
                {
                    playCard(selected, combat.player.id);
                }
                else if (!selected && selectedFlask == null)
                {
                    selectCombatant('player');
                }
            });
        }
        if (!existing)
        {
            box.addEventListener('click', event =>
            {
                if (!selfArm || !event.target.closest('.combatant-mini-hud'))
                {
                    return;
                }
                // The ordinary frame click handler is registered on this same element.
                // Consuming a HUD click must stop that sibling listener too, otherwise a
                // choice card such as Warrior's Vow can open its modal twice.
                event.preventDefault();
                event.stopImmediatePropagation();
                playCard(selfArm, null);
            }, true);
        }
        if (!existing)
        {
            zone.appendChild(box);
        }
        const activeCard = findInst(selected || selfArm);
        const activeDef = activeCard
            ? resolveCombatCard(combat, activeCard, {
                upcastRanks: upcastRanksByCard.get(activeCard.instanceId),
            })
            : null;
        syncPlayerActionIntent(box, activeCard, heldKinds.get());
        stageFor(box)?.setStance?.(playerStance(null));
        stageFor(box)?.setRestPose?.(resolveCombatPose(dv(p), playerRest, readinessOrder), {
            immediate: !existing || !figureAnimationsEnabled(run),
        });
        playerRenderKey = renderKey;
        if (wrote)
        {
            stageWrote = true;
        }
        return wrote;
    }

    // The intent is one StatePill in the fact's own tone, glyph first — the kit's
    // `pill.lg` (uiContent.js intentBadge picks the tone and the words).
    // The follow-up symbols an enemy's intent node carries: the enemy phase / playback row as ever; on the player's turn
    // the planned follow-ups under the Perception rule (SPEC 4.9), read from the memoised preview, so every rebuild of
    // the node draws them and nothing is added afterwards.
    function followUpsFor(enemy)
    {
        // A row on the snapshot (seeded before the dispatch, then advanced by the reducer) is what is on screen, in every phase.
        const shown = disp?.ents[enemy.id]?.followUps;
        if (shown != null)
        {
            return shown;
        }
        const live = combat.phase === 'enemy' || !!combat.reactionCursor;
        if (live || enemyPlayback)
        {
            return followMemo.row(enemy.id, live);
        }
        if (!enemy.alive)
        {
            return null;
        }
        return playerTurnFollowUps(enemy);
    }
    function playerTurnFollowUps(enemy)
    {
        if (!multiActionOn(combat))
        {
            return null;
        }
        const intent = previewMemo.memo(
            `intent:${enemy.id}`,
            () => previewIntent(combat, enemy.id),
        );
        const actions = previewMemo.memo(`plan:${enemy.id}`, () => enemyPlanActions(combat, enemy));
        const symbols = followUpSymbols(actions, perceptionLevel(combat), readStage(intent));
        if (!symbols.some(symbol => symbol.kind === 'action'))
        {
            return symbols;
        }
        // Owner, 2026-11-14: follow-ups of the head's own stance show their own number too (the HP each costs after the ones before it).
        const head = combatIntentPresentation(projectCombatIntent(combat, enemy.id)).parts[0];
        return SameStanceNumbers(
            head,
            symbols,
            index =>
                previewMemo.memo(
                    `followDamage:${enemy.id}:${index}`,
                    () => ProjectPlannedFollowUpDamage(combat, enemy.id, index),
                ),
        );
    }
    function intentEl(enemy)
    {
        const shown = disp?.ents[enemy.id]?.intentPreview || projectCombatIntent(combat, enemy.id);
        const followUps = followUpsFor(enemy);
        return combatantIntent(
            followUps?.length ? { ...shown, followUps } : shown,
            () =>
            {
                const currentRead = (busy || enemyPlayback || combat.pendingReaction)
                        && disp?.ents[enemy.id]?.intentPreview
                    || projectCombatIntent(combat, enemy.id);
                const intent = enemyIntentRead(combat, enemy, {
                    preview: currentRead,
                    unknownDetail: t('combat.targetHud.unknown'),
                });
                const lines = intent.lines?.length ? intent.lines : [intent.detail];
                return `<div class="tt-title">Intent: ${
                    esc(intent.name)
                }</div><ul class="ti-list tt-intent-lines">${
                    lines.map(line => `<li>${esc(line)}</li>`).join('')
                }</ul>`;
            },
            registries,
            {
                onTarget: () =>
                {
                    if (inputBusy() || !getEntity(combat, enemy.id)?.alive || selfArm)
                    {
                        if (selected || selectedFlask != null)
                        {
                            dlog(
                                'ignored',
                                `intent tap ${enemy.id}`,
                                busy ? 'busy' : selfArm ? 'self-armed card' : 'dead target',
                            );
                        }
                        return false;
                    }
                    if (selected)
                    {
                        playCard(selected, enemy.id);
                        return true;
                    }
                    if (selectedFlask != null)
                    {
                        useFlask(selectedFlask, enemy.id);
                        return true;
                    }
                    selectCombatant(enemy.id);
                    // Unarmed taps still belong to the intent's selection-first tooltip.
                    return false;
                },
            },
        );
    }

    function renderEnemies({ refreshTargets = true } = {})
    {
        const row = $('.enemy-row');
        let wrote = false;
        const present = new Set(combat.enemies.map(enemy => enemy.id));
        for (const [id, record] of enemyFrames)
        {
            if (!present.has(id))
            {
                stageFor(record.box)?.dispose?.();
                record.box.remove();
                enemyFrames.delete(id);
                wrote = true;
            }
        }
        const targeting = selected || selectedFlask != null;
        // WGC4: one eligibility home; a defeated enemy is never highlighted.
        const eligibleTargets = targetLayer({
            armed: !!targeting,
            enemies: combat.enemies,
            legalIds: targeting ? pendingTargetPlan().legalIds : [],
        }).eligibleIds;
        const living = combat.enemies.filter((e) => e.alive);
        syncWeaknessDiscovery();
        for (const enemy of combat.enemies)
        {
            const def = registries.enemies.get(enemy.enemyId);
            const artKey = JSON.stringify([
                def.id,
                enemyAppearance[def.id],
                document.documentElement.dataset.effects,
            ]);
            let record = enemyFrames.get(enemy.id);
            if (record && record.key !== artKey)
            {
                stageFor(record.box)?.dispose?.();
                record.box.remove();
                record = null;
                wrote = true;
            }
            // `combat.player` is deliberately not part of this key, but the intent is: it reads the player through
            // projectCombatIntent (an equipment swap changes the defences without touching the enemy), so the shown
            // intent is computed before the guard and keyed. The hit-chance badges read the player too but are synced
            // by syncHitChances, not drawn here.
            const showIntent = enemy.alive
                && (run.gameProfile?.foundation?.mode !== 'configured' || gameModule(run, 'intent'))
                && intentVisible('enemy');
            const shownIntent = showIntent
                ? (disp?.ents[enemy.id]?.intentPreview || projectCombatIntent(combat, enemy.id))
                : null;
            const followUps = showIntent ? followUpsFor(enemy) : null;
            const eligible = eligibleTargets.includes(enemy.id);
            const renderKey = JSON.stringify([
                artKey,
                enemy,
                dv(enemy),
                targeting,
                eligible,
                selectedCombatantId,
                living.map(e => e.id),
                shownIntent,
                followUps,
                disp ? disp.arcaneEvents : recentArcaneEvents,
                readSettings(),
            ]);
            if (record?.renderKey === renderKey)
            {
                continue;
            }
            const settings = settingsStamp();
            const idx = living.indexOf(enemy);
            const meterIn = meterInputs(enemy);
            const statusIn = statusRows(enemy);
            const classNames = () => [
                dv(enemy).alive ? '' : 'dead',
                dv(enemy).broken ? 'broken' : '',
                eligible ? 'targetable' : '',
                selectedCombatantId === enemy.id ? 'context-selected' : '',
            ];
            const keys = {
                classes: JSON.stringify(classNames()),
                leading: JSON.stringify([
                    enemy.alive,
                    def.name,
                    showIntent,
                    shownIntent,
                    followUps,
                    enemy.alive && idx >= 0 && idx < 9 ? idx : null,
                    settings,
                ]),
                name: JSON.stringify([def.name, enemy.alive, settings]),
                meters: JSON.stringify([meterIn.key, settings]),
                statuses: JSON.stringify([statusIn, settings]),
                chips: JSON.stringify([
                    knownWeaknesses(enemy),
                    enemy.alive
                        ? StanceWeaknessFor(dv(enemy).combatStance, StanceBenefitRules(combat))
                        : null,
                ]),
            };
            const build = {
                classNames,
                leading: () =>
                {
                    const leading = [];
                    // WCO1: Inspect above the intent; the intent shows per the overlay config.
                    if (enemy.alive)
                    {
                        leading.push(
                            combatantInfo(
                                def.name,
                                opener =>
                                    openCombatantDoor(combatantSubject('enemy', enemy), opener),
                            ),
                            showIntent ? intentEl(enemy) : null,
                        );
                    }
                    // Target-number badge for keyboard targeting (SPEC §7.3).
                    // Owner (2026-11-06): the key is part of the frame from the start and only shown while a card is armed,
                    // so arming a card adds no node to the HUD.
                    if (enemy.alive && idx >= 0 && idx < 9)
                    {
                        // The target number is a Keycap, the same atom every other key wears.
                        const key = keycap(String(idx + 1), { class: 'enemy-key' });
                        key.hidden = true;
                        leading.push(key);
                    }
                    return leading;
                },
                name: () =>
                {
                    // The nameplate is a LabelStack: the name, and under it what kind of
                    // thing it is (its stature reads from the frame, so the hint is the tags).
                    // Owner 2026-11-06: no visible enemy name (its intent took the panel's name slot); the label stays for screen readers.
                    const nm = labelStack({ label: def.name, attrs: { class: 'nm nm-sr' } });
                    // With no card/flask selected, the name opens the full read directly;
                    // the separate side core selects the fighter's contextual explanation.
                    // During targeting both retain the existing card/flask commit behavior.
                    // (Sprite, intent and HP select; the name never only selects —
                    // docs/combat-target-pointer-behavior.md.)
                    // Stop bubbling so the name never invokes the frame's handler as well.
                    if (enemy.alive)
                    {
                        nm.classList.add('nm-inspect');
                        nm.setAttribute('role', 'button');
                        nm.tabIndex = 0;
                        nm.setAttribute('aria-label', `${def.name}: the full read`);
                    }
                    const openThisRead = (event) =>
                    {
                        event.stopPropagation();
                        if (!getEntity(combat, enemy.id)?.alive)
                        {
                            if (selected || selectedFlask != null)
                            {
                                dlog('ignored', `enemy name tap ${enemy.id}`, 'dead target');
                            }
                            return;
                        }
                        if (selected)
                        {
                            playCard(selected, enemy.id);
                        }
                        else if (selectedFlask != null)
                        {
                            useFlask(selectedFlask, enemy.id);
                        }
                        else
                        {
                            openCombatantDoor(combatantSubject('enemy', enemy), nm);
                        }
                    };
                    nm.addEventListener('click', openThisRead);
                    nm.addEventListener('keydown', (event) =>
                    {
                        if (event.key !== 'Enter' && event.key !== ' ')
                        {
                            return;
                        }
                        event.preventDefault();
                        openThisRead(event);
                    });
                    return markMeterRow(nm, 'name');
                },
                meters: () => meterBars(enemy, { inputs: meterIn }),
                statuses: () => statusRow(enemy, {}, statusIn),
                chips: () =>
                    [
                        StanceWeaknessChip(
                            enemy.alive
                                ? StanceWeaknessFor(
                                    dv(enemy).combatStance,
                                    StanceBenefitRules(combat),
                                )
                                : null,
                        ),
                        ...weaknessChips(knownWeaknesses(enemy)),
                    ].filter(Boolean),
            };
            const slots = record ? null : {
                role: 'enemy',
                entityId: enemy.id,
                classNames: build.classNames(),
                leading: build.leading(),
                sprite: profileEnemySprite(
                    enemyAppearance[def.id] ? { ...def, id: enemyAppearance[def.id] } : def,
                    enemySpriteState(enemy),
                ),
                name: build.name(),
                meters: build.meters(),
                trailing: [build.statuses(), ...build.chips()],
            };
            const box = record ? record.box : combatantFrame(slots);
            // A promotion (a resolved move's successor moving into the head slot) is drawn as a shift: the old row is measured
            // before the rebuild replaces it, then the new nodes animate from there. Presentation only, nothing waits on it.
            const promotedNow = !!shownIntent?.promoted;
            const shiftFrom = record && promotedNow && !record.promoted
                ? SnapshotIntentShift(box.querySelector('.intent'))
                : null;
            const rowWrote = record ? writeSlots(box, record, keys, build) : true;
            if (shiftFrom)
            {
                AnimateIntentShift(shiftFrom, box.querySelector('.intent'));
            }
            if (rowWrote)
            {
                wrote = true;
            }
            stageFor(box)?.setState?.(enemySpriteState(enemy));
            box.dataset.stature = statureFor(registries, def.id);
            if (!record)
            {
                wireCombatantContext(box, def.name);
                box.addEventListener('click', (event) =>
                {
                    event.stopPropagation();
                    if (!getEntity(combat, enemy.id)?.alive)
                    {
                        if (selected || selectedFlask != null)
                        {
                            dlog('ignored', `enemy tap ${enemy.id}`, 'dead target');
                        }
                        return;
                    }
                    if (selected)
                    {
                        playCard(selected, enemy.id);
                    }
                    else if (selectedFlask != null)
                    {
                        useFlask(selectedFlask, enemy.id);
                    }
                    else if (!selfArm)
                    {
                        selectCombatant(enemy.id);
                    }
                    else
                    {
                        dlog('ignored', `enemy tap ${enemy.id}`, 'self-armed card');
                    }
                });
                box.addEventListener(
                    'pointerenter',
                    () =>
                        getEntity(combat, enemy.id)?.alive && (selected || selectedFlask != null)
                        && pendingTargetPlan().legalIds.includes(enemy.id)
                        && box.classList.add('hover-target'),
                );
                box.addEventListener('pointerleave', () => box.classList.remove('hover-target'));
            }
            setAttrIfChanged(box, 'aria-pressed', selectedCombatantId === enemy.id);
            // Frames and their listeners survive death for the defeat animation.
            // Disable descendants too: nameplates/tooltips can opt back into pointer
            // events even when the frame's .dead style disables its own hit area.
            box.inert = !enemy.alive;
            if (!enemy.alive)
            {
                delete box.dataset.focusable;
                box.removeAttribute('tabindex');
                box.setAttribute('aria-disabled', 'true');
                box.classList.remove('hover-target', 'gp-focus', 'aiming', 'aim-enemy');
                box.querySelectorAll('.aim-silho').forEach(node => node.remove());
            }
            else
            {
                refreshCombatantContext(box, def.name);
                box.removeAttribute('aria-disabled');
            }
            // W25-BANDS: a small Front / Back tag at the enemy's feet (the row is drawn as a rank; the word makes it plain). Absent in a fight without rows.
            setData(box, 'bandRow', enemy.alive && enemy.row ? enemy.row : '');
            const rowHome = box.querySelector(':scope > .combatant-stack') || box; // the figure's stack: its bottom edge is the enemy's feet
            let rowTag = rowHome.querySelector(':scope > .band-row-tag');
            if (enemy.alive && enemy.row)
            {
                if (!rowTag)
                {
                    rowTag = document.createElement('span');
                    rowTag.className = 'band-row-tag';
                    rowTag.setAttribute('aria-hidden', 'true');
                    rowHome.append(rowTag);
                }
                const label = t(`combat.row.${enemy.row}`);
                if (rowTag.textContent !== label)
                {
                    rowTag.textContent = label;
                }
            }
            else
            {
                rowTag?.remove();
            }
            if (!record)
            {
                row.appendChild(box);
            }
            enemyFrames.set(enemy.id, {
                key: artKey,
                renderKey,
                box,
                slotKeys: record ? record.slotKeys : keys,
                promoted: promotedNow,
            });
        }
        // `data-wide-enemy-row` stands in for `.field:has(.enemy-row > .combatant:nth-child(4))`
        // in combat.css. One frame per enemy, dead ones included, and nothing else lives in the row.
        $('.field')?.setAttribute?.('data-wide-enemy-row', String(enemyFrames.size >= 4));
        if (refreshTargets)
        {
            syncHitChances();
            applyTargetLayer();
        }
        if (wrote)
        {
            stageWrote = true;
        }
        return wrote;
    }

    function renderHand({ refreshHitChances = true } = {})
    {
        globalThis.__perfCount?.('hand');
        // A card just played leaves the hand at once: the pre-play snapshot still lists it for the timeline's own lookups.
        // Cards waiting in the play queue have left the hand too.
        const leftIds = new Set([
            ...(disp?.leftHand || []),
            ...playQueue.map(entry => entry.instanceId),
        ]);
        const shownHand = disp ? disp.hand : combat.piles.hand;
        const handList = heldTurnHand
            || (leftIds.size ? shownHand.filter(inst => !leftIds.has(inst.instanceId)) : shownHand);
        // Each write below is skipped when it would repeat: an unchanged attribute or text node
        // still dirties style/layout for the board that hangs off it.
        const enemySide = enemyPlayback || combat.phase === 'enemy';
        if (combatEl.dataset.turn !== (enemySide ? 'enemy' : 'player'))
        {
            combatEl.dataset.turn = enemySide ? 'enemy' : 'player';
        }
        const ribbon = $('.turn-ribbon');
        if (ribbon.textContent !== (enemySide ? 'Enemy Turn' : 'Player Turn'))
        {
            ribbon.textContent = enemySide ? 'Enemy Turn' : 'Player Turn';
        }
        const handLocked = inputBusy() || enemyPlayback || !!combat.pendingReaction
            || !!combat.result;
        const handNode = $('.hand');
        if (handNode.inert !== handLocked)
        {
            handNode.inert = handLocked;
        }
        if (handNode.getAttribute('aria-disabled') !== String(handLocked))
        {
            handNode.setAttribute('aria-disabled', String(handLocked));
        }
        if (heldTurnHand)
        {
            return; // Preserve the exact last hand face, fan and input focus during playback.
        }
        const stackedIds = stackedCardIds(combat.reactionStack);
        // The state half of the key is everything a card's preview can read; the aim
        // half (selected / selfArm / lastTargetId) changes on every tap. Stringified
        // once, the halves let a pure selection change reuse the unselected cards'
        // previews instead of re-quoting the whole hand.
        const stateKey = JSON.stringify([
            handList,
            combat.player,
            combat.enemies,
            combat.loadout,
            combat.attributes,
            {
                fixCoreRules: combat.fixCoreRules,
                profileHash: combat.gameProfile?.hash,
                combatExpansionVersion: combat.combatExpansionVersion,
            },
            combat.turn,
            combat.phase,
            combat.result,
            combat.rangeState,
            [...rangeRoutesByCard],
            [...upcastRanksByCard],
            [...stackedIds],
            readSettings(),
        ]);
        // A play paints the hand from `disp.handPreviews`, the quotes taken BEFORE the dispatch, while `combat` is already
        // post-dispatch, so stateKey alone is the same before and after the animation ends. The tag keeps those two paints
        // apart: without it the repaint after `disp` clears is skipped and a card keeps its pre-play price and affordability
        // (Evade+ stayed at 2 SP after Defend entered Defend stance, so a 1 SP tap refused).
        const key = stateKey + '|' + JSON.stringify([selected, selfArm, lastTargetId])
            + (disp?.handPreviews?.size ? '|disp' : '');
        if (
            handRenderKey === key
            || (combat.pendingReaction && handRenderKey === stateKey + '|paused')
        )
        {
            syncHandPager(handList);
            return;
        }
        // While a reaction offer is pending the hand is inert and the fight is mid-turn, so a repaint
        // of the same cards would only re-quote them against state that changes again when the offer
        // resolves. Keep the faces as painted; the key below is never a live key, so the first render
        // after the offer repaints and re-quotes.
        // The stack's members are part of what is painted: a committed reaction card stays in hand but
        // wears its stacked marker, so a new offer on the same stack must repaint it.
        const handIds = handList.map(inst => inst.instanceId).join('|') + '#'
            + [...stackedIds].join('|');
        if (
            combat.pendingReaction && handRenderKey !== null && !upcastPreviewRefresh
            && handPaintedIds === handIds && selected == null && selfArm == null
        )
        {
            handRenderKey = stateKey + '|paused';
            syncHandPager(handList);
            return;
        }
        const previewCache = handPreviewCache.stateKey === stateKey && handRenderKey !== null
                && !upcastPreviewRefresh
            ? handPreviewCache.cards
            : new Map();
        const nextPreviews = new Map();
        const painted = handStrip.render({
            cards: handList.map((inst) =>
            {
                // disp.hand is a pre-dispatch snapshot; on a combat-ending play the
                // engine strands the in-flight card in no pile (finishCombat clears the
                // queue), so previewCard can no longer resolve it. Such cards render
                // inert (no preview → no play wiring) instead of letting the throw
                // wedge the timeline (this froze the game on the killing blow).
                let pv = null;
                try
                {
                    if (disp?.handPreviews.has(inst.instanceId))
                    {
                        pv = disp.handPreviews.get(inst.instanceId);
                    }
                    else if (!heldTurnHand)
                    {
                        const isSelected = selected === inst.instanceId;
                        // A card's quote depends on the target only while it is the selected card, so a
                        // card keeps one quote for each: plain, and aimed at the last target.
                        const cached = previewCache.get(inst.instanceId) || {};
                        const hit = isSelected
                            ? (cached.aimed && cached.aimed.aim === lastTargetId
                                ? cached.aimed
                                : null)
                            : cached.plain;
                        if (hit)
                        {
                            pv = hit.pv;
                        }
                        else
                        {
                            const targetId = isSelected
                                ? (lastTargetId
                                        && cardTargets(inst.instanceId).legalIds.includes(
                                            lastTargetId,
                                        )
                                    ? lastTargetId
                                    : cardTargets(inst.instanceId).legalIds.find(id =>
                                        getEntity(combat, id)?.kind === 'enemy'
                                    ))
                                : undefined;
                            pv = previewCard(
                                combat,
                                inst.instanceId,
                                targetId,
                                upcastRanksByCard.get(inst.instanceId),
                            );
                            if (targetId)
                            {
                                pv = {
                                    ...pv,
                                    targetName:
                                        registries.enemies.get(getEntity(combat, targetId)?.enemyId)
                                            ?.name || targetId,
                                };
                            }
                        }
                        nextPreviews.set(
                            inst.instanceId,
                            isSelected
                                ? { ...cached, aimed: hit || { aim: lastTargetId, pv } }
                                : { ...cached, plain: hit || { pv } },
                        );
                    }
                }
                catch (e)
                {
                    console.warn(
                        '[combat] hand card not previewable (stale snapshot):',
                        inst.instanceId,
                    );
                }
                const affordable = !!pv && combat.player.energy >= (pv.costIsX ? 0 : pv.cost)
                    && combat.player.mana >= pv.manaCost
                    && combat.player.stamina >= (pv.staminaCost || 0) && !isUnplayable(inst);
                return {
                    inst,
                    preview: pv,
                    rules: combat,
                    affordable,
                    selected: inst.instanceId === selected || inst.instanceId === selfArm,
                    stacked: stackedIds.has(inst.instanceId),
                    maxRange: combat.rangeState?.policy?.maxRange,
                    // The surface names itself and hands over its own commit; the
                    // verb and its availability sentence come from the service.
                    surface: 'combat',
                    availability: {
                        get play()
                        {
                            return playAvailability(inst.instanceId);
                        },
                    },
                    commands: { play: () => inspectionPlayAction(inst.instanceId).play?.() },
                };
            }),
            // The turn-start refresh is drawn once: the last hand leaves, then the new one arrives.
            turnRefresh: disp?.turnRefresh || null,
        });
        if (disp?.turnRefresh)
        {
            disp.turnRefresh = null;
        }
        syncHandPager(handList);
        handRenderKey = key;
        handPaintedIds = handIds;
        handPreviewCache = { stateKey, cards: nextPreviews };
        if (refreshHitChances)
        {
            syncHitChances();
        }
        return painted;
    }

    /**
     * The service asks one question — is this act available, and if not, what
     * is the sentence — so this adapts the resolver below to that answer.
     * `true` when it can be played; the refusal's own words otherwise. The
     * needs-a-target case is AVAILABLE: choosing a target is part of playing it,
     * not a reason it cannot be played, which is what the old caption implied.
     */
    function playAvailability(instanceId)
    {
        const action = inspectionPlayAction(instanceId);
        return action.enabled ? true : (action.reason || 'This card cannot be played right now.');
    }

    function inspectionPlayAction(instanceId)
    {
        const unavailable = reason => ({ enabled: false, reason });
        if (!combatEl.isConnected)
        {
            return unavailable('This combat is no longer active.');
        }
        if (combat.result)
        {
            return unavailable('Combat has ended.');
        }
        if (inputBusy() || combat.phase !== 'player')
        {
            return unavailable('Wait for your turn.');
        }
        const inst = combat.piles.hand.find(card => card.instanceId === instanceId);
        if (!inst)
        {
            return unavailable('This card is no longer in your hand.');
        }
        const reason = unplayableReason(inst);
        if (reason)
        {
            return unavailable(reason);
        }
        // The hand render already treats a card the engine cannot resolve (stranded by a combat-ending play,
        // or a snapshot older than the fight) as inert; its availability sentence must not throw instead.
        // Price it the way the hand face is priced: a selected card against its aimed enemy, else untargeted.
        let pv;
        try
        {
            const targetId = selected === instanceId
                ? (lastTargetId && cardTargets(instanceId).legalIds.includes(lastTargetId)
                    ? lastTargetId
                    : cardTargets(instanceId).legalIds.find(id =>
                        getEntity(combat, id)?.kind === 'enemy'
                    ))
                : undefined;
            pv = previewCard(combat, instanceId, targetId, upcastRanksByCard.get(instanceId));
        }
        catch (e)
        {
            console.warn('[combat] card not previewable for availability:', instanceId);
            return unavailable('This card cannot be played right now.');
        }
        const resourceReason = cardResourceReason(pv);
        if (resourceReason)
        {
            return unavailable(resourceReason);
        }
        return {
            enabled: true,
            needsTarget: pv.needsTarget,
            play: () =>
            {
                if (!inspectionPlayAction(instanceId).enabled)
                {
                    return;
                }
                if (pv.needsTarget)
                {
                    selected = instanceId;
                    selectedFlask = null;
                    selfArm = null;
                    render();
                    focusTargeting();
                }
                else
                {
                    playCard(instanceId, null);
                }
            },
        };
    }

    /** Each pool the card is short in, with the live need and have; '' when it is affordable. */
    function cardResourceReason(pv)
    {
        const player = combat.player;
        const actionCost = pv.costIsX ? 0 : pv.cost;
        const staminaCost = pv.staminaCost || 0;
        const reasons = [];
        if (player.energy < actionCost)
        {
            reasons.push(
                t('combat.card.unavailable.sp', { need: actionCost, have: player.energy }),
            );
        }
        if (player.stamina < staminaCost)
        {
            const reason = t('combat.card.unavailable.sp', {
                need: staminaCost,
                have: player.stamina,
            });
            // Check the same two fields as the gray face, but do not repeat a
            // shortage when the legacy energy field aliases the Stamina budget.
            if (!reasons.includes(reason))
            {
                reasons.push(reason);
            }
        }
        if (player.mana < pv.manaCost)
        {
            reasons.push(t('combat.card.unavailable.mp', { need: pv.manaCost, have: player.mana }));
        }
        return reasons.join(' ');
    }

    // Paging exists only when it adds reach. The controls stay mounted so their
    // listeners and identity are stable, but `hidden` removes them from paint,
    // hit testing, the AX tree, and every focus ring at 0-7 cards. The overlay's
    // state is also the one CSS door that reserves their two columns at 8+.
    function syncHandPager(handList)
    {
        const obscured = veilIsOpen();
        const paging = handList.length > HAND_PAGE_THRESHOLD && !obscured;
        const focusedPage = handPages.find((page) =>
            page.classList.contains('gp-focus') || document.activeElement === page
        );
        if (!paging && focusedPage)
        {
            if (obscured)
            {
                // A standing veil owns input. Do not move its focus behind the modal;
                // only retire the pager cursor that the covered combat no longer owns.
                focusedPage.classList.remove('gp-focus');
            }
            else
            {
                const cards = [...app.querySelectorAll('.hand .card')];
                const surviving = cards.find((card) => card.dataset.instanceId === handPageCursor)
                    || cards.find((card) => card.classList.contains('selected'))
                    || cards[0]
                    || null;
                if (surviving)
                {
                    surviving.dataset.pageTarget = '';
                    focusFirst('.hand .card[data-page-target]');
                    delete surviving.dataset.pageTarget;
                }
            }
            if (document.activeElement === focusedPage)
            {
                focusedPage.blur();
            }
        }
        handPageCursor = paging ? handPageCursor : null;
        handOverlay.dataset.paging = String(paging);
        handPages.forEach((page) =>
        {
            if (page.hidden === paging)
            {
                page.hidden = !paging;
            }
        });
    }

    // F1's previous/next controls move the real focus cursor through the real
    // hand. They do not select or play a card; every input reaches this click and
    // the card keeps its existing Confirm semantics.
    function stepHand(delta)
    {
        if (handOverlay.dataset.paging !== 'true')
        {
            return;
        }
        const cards = [...app.querySelectorAll('.hand .card')];
        if (!cards.length)
        {
            return;
        }
        let at = cards.findIndex((card) => card.classList.contains('gp-focus'));
        if (at < 0)
        {
            at = cards.findIndex((card) => card.classList.contains('selected'));
        }
        if (at < 0 && handPageCursor)
        {
            at = cards.findIndex((card) => card.dataset.instanceId === handPageCursor);
        }
        const next = at < 0
            ? (delta > 0 ? 0 : cards.length - 1)
            : (at + delta + cards.length) % cards.length;
        handPageCursor = cards[next].dataset.instanceId || null;
        cards[next].dataset.pageTarget = '';
        focusFirst('.hand .card[data-page-target]');
        delete cards[next].dataset.pageTarget;
        cards[next].scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    }

    function unplayableReason(inst)
    {
        const def = resolveCombatCard(combat, inst, {
            upcastRanks: upcastRanksByCard.get(inst.instanceId),
        });
        // The engine refuses a restricted play ("Restricted by <status>"), so the hand names that effect first.
        const restriction = proposalCardPlan(combat, combat.player, def);
        if (!restriction.allowed)
        {
            const status = /^Restricted by (.+)$/.exec(restriction.refusal || '')?.[1];
            return status
                ? t('combat.card.unavailable.effect', { effect: blockingStatusName(status) })
                : restriction.refusal || t('combat.card.unavailable.unplayable');
        }
        const control = controlGate(combat, combat.player, def);
        if (!control.allowed)
        {
            const covered = def.usableWhile || def.recovery?.usableWhile || [];
            const effects = control.locks.filter(id => !covered.includes(id)).map(
                blockingStatusName,
            ).join(', ');
            return t('combat.card.unavailable.control', { effects });
        }
        if (combat.player.ashenBlight?.milestones.some(row => row.path === null))
        {
            return t('combat.card.unavailable.blight');
        }
        if (registries.framework.isUnplayable(def))
        {
            return t('combat.card.unavailable.unplayable');
        }
        if (!PlayConditionReachable(combat, def))
        {
            return 'Its play condition is not met.';
        }
        // A nonlethal HP cost may never kill: the engine refuses the play, so the hand says why first.
        const hp = NonlethalHpRefusal(def, combat.player);
        if (hp)
        {
            return hp;
        }
        return '';
    }
    function blockingStatusName(id)
    {
        try
        {
            return registries.statuses.get(id, combat.player).name || id;
        }
        catch
        {
            return id;
        }
    }
    function isUnplayable(inst)
    {
        return !!unplayableReason(inst);
    }

    /** A card in hand the player can still afford and play. The End Turn beat reads this and nothing broader: the ruling is "no card in hand is playable" (owner, 2026-10-18). */
    function endTurnHasPlayableCard()
    {
        // No outer Energy gate: a Light dodge costs 0 Actions and 1 Stamina, so a
        // player at 0 Energy with Stamina left still holds a playable card, and
        // the per-card check below already prices every pool.
        // End Turn is disabled while a reaction offer is pending, so the answer keeps the value it had
        // before the offer rather than quoting the whole hand again for each beat.
        if (combat.pendingReaction && lastEndTurnPlayable !== null)
        {
            return lastEndTurnPlayable;
        }
        return lastEndTurnPlayable = combat.piles.hand.some((inst) =>
        {
            if (isUnplayable(inst))
            {
                return false;
            }
            // The live preview — class-priced dodge costs, Power reductions — the
            // same numbers the badge shows and the engine charges, in all three
            // pools. A card the preview cannot resolve is not a playable card.
            let pv = null;
            try
            {
                pv = previewCard(
                    combat,
                    inst.instanceId,
                    undefined,
                    upcastRanksByCard.get(inst.instanceId),
                );
            }
            catch (e)
            {
                return false;
            }
            if (pv.needsTarget && !combat.enemies.some(enemy => enemy.alive))
            {
                return false;
            }
            const friendly = friendlyTargetPlan(
                {
                    ...resolveCombatCard(combat, inst, {
                        upcastRanks: upcastRanksByCard.get(inst.instanceId),
                    }),
                    combatPreview: pv,
                },
                combat.player.id,
                [{ ...combat.player, connected: true }],
            );
            if (friendly.active && !friendly.legalIds.length)
            {
                return false;
            }
            return combat.player.energy >= (pv.costIsX ? 0 : pv.cost)
                && combat.player.mana >= pv.manaCost
                && combat.player.stamina >= (pv.staminaCost || 0);
        });
    }

    /** The pulse reports that the player still has an affordable play: a card, or (expansion v2) a control-recovery action. */
    function endTurnHasPlayable()
    {
        return endTurnHasPlayableCard()
            || combat.combatExpansionVersion === 2
                && recoveryControls(combat, combat.player).some(row =>
                    !row.disabled && combat.player.energy >= row.costPerStack
                );
    }

    function paintActionCounts()
    {
        const p = dv(combat.player),
            counts = disp?.pileCounts
                || Object.fromEntries(
                    ['draw', 'discard', 'exhaust'].map(id => [id, combat.piles[id].length]),
                );
        paintCombatActionCounts(actionRow, {
            energy: p.energy,
            energyMax: p.energyMax,
            mana: p.mana,
            maxMana: p.maxMana,
            settings: readSettings(),
            ...counts,
        });
    }

    function renderControls()
    {
        if (combat.gameProfile?.foundation?.mode === 'configured' && !gameModule(combat, 'cards'))
        {
            let actions = combatEl.querySelector('.foundation-actions');
            if (!actions)
            {
                actions = document.createElement('div');
                actions.className = 'foundation-actions';
                actions.style.cssText =
                    'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:1rem;z-index:6;pointer-events:auto';
                const target = document.createElement('select');
                target.setAttribute('aria-label', t('gameProfile.combat.attackTarget'));
                const attack = document.createElement('button');
                attack.textContent = t('gameProfile.combat.attack');
                attack.className = 'as-btn foundation-attack';
                attack.onclick = () =>
                {
                    if (busy || combat.result || combat.phase !== 'player')
                    {
                        return;
                    }
                    disp = takeSnapshot();
                    try
                    {
                        const out = dispatch(combat, {
                            type: 'basicAttack',
                            targetId: target.value,
                        });
                        setBusy(true);
                        afterDispatch(out.events);
                    }
                    catch (error)
                    {
                        disp = null;
                        console.warn('[combat] attack rejected:', error.message);
                        render();
                    }
                };
                actions.append(target, attack);
                $('.hand-overlay').append(actions);
            }
            const target = actions.querySelector('select'), selectedTarget = target.value;
            target.replaceChildren(
                ...combat.enemies.filter(enemy => enemy.alive).map(enemy =>
                    new Option(registries.enemies.get(enemy.enemyId).name, enemy.id)
                ),
            );
            if ([...target.options].some(option => option.value === selectedTarget))
            {
                target.value = selectedTarget;
            }
            actions.querySelector('button').disabled = busy || !!combat.result
                || combat.phase !== 'player';
        }
        // The bound key (or pad button) rides on the End Turn button itself, so the
        // shortcut is discoverable without reading the hint bar. Tracks rebinds.
        const etKey = hasGamepad()
            ? padLabel('endTurn') || keyLabel('endTurn')
            : keyLabel('endTurn');
        // End Turn never asks (owner, 2026-11-14). While a card is still playable it
        // wears a warning and says so instead, so the answer is on the button before
        // the tap and not in a modal after it.
        const cardsLeft = combat.phase === 'player' && endTurnHasPlayableCard();
        paintEndTurnKey($('.end-turn'), etKey);
        PaintEndTurnWarning($('.end-turn'), cardsLeft ? t('combat.endTurn.cardsLeft') : '');
        const hasPlayable = endTurnHasPlayable();
        $('.end-turn').classList.toggle('pulse', hasPlayable);
        const endTurn = $('.end-turn');
        const confirmReady = String(combat.phase === 'player' && !hasPlayable);
        if (endTurn.dataset.confirmReady !== confirmReady)
        {
            endTurn.dataset.confirmReady = confirmReady;
        }
        endTurn.classList.toggle('end-turn--cards-left', cardsLeft);

        // The innerHTML above just dropped the HOLD hint on the floor. `refresh()`
        // re-reads the action's state and re-dresses the button — and it is the
        // reason a beat can live on a control its own screen repaints every frame
        // without any screen tracking the dressing.
        if (endTurnBeat)
        {
            endTurnBeat.refresh();
        }
        const endTurnDisabled = inputBusy() || enemyPlayback || !!combat.pendingReaction
            || combat.phase !== 'player' || !!combat.result;
        if (endTurn.disabled !== endTurnDisabled)
        {
            endTurn.disabled = endTurnDisabled;
        }
        paintActionCounts();
        const expandedHost = $('.combat-expansion-controls');
        if (combat.combatExpansionVersion === 2)
        {
            const pendingFeat = combat.player.ashenBlight?.milestones.some(row =>
                row.path === null
            );
            const recoveries = recoveryControls(combat, combat.player);
            const hidden = !pendingFeat && !recoveries.length;
            if (expandedHost.hidden !== hidden)
            {
                expandedHost.hidden = hidden;
            }
            const html = `${
                pendingFeat
                    ? '<button class="primary" data-blight-feat>Choose Blight feat</button>'
                    : ''
            }${
                recoveries.length
                    ? `<div class="combat-recovery-controls">${
                        recoveries.map(row =>
                            `<button class="subtle" data-control-recovery="${esc(row.status)}" ${
                                row.disabled || busy || enemyPlayback || combat.result
                                    || combat.player.energy < row.costPerStack
                                    ? 'disabled'
                                    : ''
                            }>${
                                row.status === 'prone'
                                    ? 'Stand up'
                                    : `Recover ${esc(registries.statuses.get(row.status).name)}`
                            } · ${row.costPerStack} SP</button>`
                        ).join('')
                    }</div>`
                    : ''
            }`;
            // The handlers below read live state when pressed, so unchanged markup keeps its buttons and handlers.
            if (expansionControlsHtml.get(expandedHost) !== html)
            {
                expansionControlsHtml.set(expandedHost, html);
                expandedHost.innerHTML = html;
                expandedHost.querySelector('[data-blight-feat]')?.addEventListener('click', () =>
                {
                    if (busy || expansionChoiceShell || combat.result)
                    {
                        return;
                    }
                    const pending = combat.player.ashenBlight.milestones.find(row =>
                        row.path === null
                    );
                    expansionChoiceShell = openAshenBlightMilestone({
                        threshold: pending.threshold,
                        onClosed: () =>
                        {
                            expansionChoiceShell = null;
                        },
                        onChoose: selection =>
                            expansionIntent({ type: 'chooseBlightFeat', ...selection }),
                    });
                });
                for (const node of expandedHost.querySelectorAll('[data-control-recovery]'))
                {
                    node.addEventListener(
                        'click',
                        () =>
                            expansionIntent({
                                type: 'recoverControl',
                                selections: [{ status: node.dataset.controlRecovery, stacks: 1 }],
                            }),
                    );
                }
            }
        }
        else
        {
            if (expandedHost.childNodes.length)
            {
                expandedHost.replaceChildren();
            }
            expansionControlsHtml.delete(expandedHost);
            if (!expandedHost.hidden)
            {
                expandedHost.hidden = true;
            }
        }
    }

    function expansionIntent(intent)
    {
        if (busy || enemyPlayback || combat.result || combat.phase !== 'player')
        {
            return false;
        }
        disp = takeSnapshot();
        try
        {
            const out = dispatch(combat, intent);
            setBusy(true);
            afterDispatch(out.events);
            return true;
        }
        catch (error)
        {
            disp = null;
            render();
            return { ok: false, error: error.message };
        }
    }

    function wireUpcastControl(card, inst, preview)
    {
        if (combat.combatExpansionVersion !== 2 || !UpcastingOffered(preview.resolvedDefinition))
        {
            return;
        }
        const baseTier = preview.resolvedDefinition.upcast.baseTier;
        const selectedTier = upcastRanksByCard.get(inst.instanceId) ?? baseTier;
        const controls = document.createElement('div');
        controls.className = 'card-upcast-controls';
        const toggle = document.createElement('button');
        toggle.className = 'card-upcast';
        toggle.textContent = selectedTier > baseTier
            ? `Upcast +${selectedTier - baseTier}`
            : 'Upcast';
        toggle.setAttribute('aria-expanded', 'false');
        toggle.disabled = busy || enemyPlayback || !!combat.result;
        const picker = document.createElement('select');
        picker.className = 'card-upcast-rank';
        picker.hidden = true;
        picker.setAttribute('aria-label', `Upcast tier for ${preview.name}`);
        picker.innerHTML = upcastChoicePlan(preview.resolvedDefinition).options.map(option =>
            `<option value="${option.id}">${esc(option.name)}</option>`
        ).join('');
        picker.value = String(selectedTier);
        for (const event of ['pointerdown', 'pointerup', 'click', 'keydown'])
        {
            controls.addEventListener(event, e => e.stopPropagation());
        }
        toggle.addEventListener('click', () =>
        {
            picker.hidden = !picker.hidden;
            toggle.setAttribute('aria-expanded', String(!picker.hidden));
            if (!picker.hidden)
            {
                picker.focus();
            }
        });
        picker.addEventListener('change', () =>
        {
            upcastRanksByCard.set(inst.instanceId, Number(picker.value));
            // Repainting the rank releases the prior inspection node. This is still
            // the same selected play, so its targeting must survive that release.
            upcastPreviewRefresh = true;
            try
            {
                handRenderKey = null;
                renderHand({ refreshHitChances: false });
            }
            finally
            {
                upcastPreviewRefresh = false;
            }
            syncCardSelection();
        });
        controls.append(toggle, picker);
        card.appendChild(controls);
    }

    // ---------- input: click-to-target + drag (SPEC §7.3, both modes) ----------
    function wireCardInput(el, inst, pv, affordable)
    {
        let rangeSelectable = canChooseRangeRoute(pv) && !isUnplayable(inst);
        let dragGhost = null;
        let dragging = false;
        // What a drag reads once, not on every pointer move: the ghost's own size
        // (its style fixes it) and the drop target, which is re-planned once per
        // frame from the latest pointer position instead of once per event.
        let ghostBox = null, dropFrame = 0, dropEvent = null;
        let dropPrimed = false;
        const queueDropTarget = event =>
        {
            // The first move plans at once, so the ghost never paints a frame without its verdict.
            if (!dropPrimed)
            {
                dropPrimed = true;
                updateDropTarget(event);
                return;
            }
            dropEvent = event;
            if (dropFrame)
            {
                return;
            }
            dropFrame = requestAnimationFrame(() =>
            {
                dropFrame = 0;
                const latest = dropEvent;
                dropEvent = null;
                if (latest)
                {
                    updateDropTarget(latest);
                }
            });
        };
        const cancelDropTarget = () =>
        {
            cancelAnimationFrame(dropFrame);
            dropFrame = 0;
            dropEvent = null;
        };
        let startX = 0;
        let startY = 0;
        let gripX = 0;
        let gripY = 0;
        let ghostWidth = 0;
        let ghostHeight = 0;
        let flickStart = null;
        let flickPoints = [];
        const flickRules = registries.balance.ui.touchFlick;
        const readDragTargetMode = () =>
            pv.needsTarget
                ? 'single'
                : cardTargets(inst.instanceId).mode === 'enemy'
                ? 'all'
                : 'none';
        let dragTargetMode = readDragTargetMode();
        // A card whose only legal target is the player has ONE destination, so the
        // drag names it instead of making him aim at it (his words: "dragging a
        // block should default highlight player character since it can only target
        // that character"). #313 asked which "can only target X" means — the
        // card's DECLARED mode or the BOARD'S current legal set. This is the
        // B-side of that A/B: the legal set, taken at drag start from the one
        // home of the rule (model/friendlyTargets.js, friendlyTargetPlan). On a
        // solo board the set is the player for `self` AND for `mixed` (a
        // self+ally card with no ally has exactly one legal target), and the
        // highlight lights only when the set has exactly one member and it is the
        // player — so it can never light a target the release would refuse. The
        // A-side (declared mode only: `self` lights, `mixed` never does) is the
        // shipped behaviour this replaces. Co-op keeps its own aiming.
        // Read at drag start (the board as it is then) and kept for the drag's moves.
        const readSelfOnlyTarget = () =>
        {
            const dragDef = resolveCombatCard(combat, inst, {
                upcastRanks: upcastRanksByCard.get(inst.instanceId),
            });
            const friendlyLegal = friendlyTargetPlan(dragDef, combat.player.id, [
                { id: combat.player.id, alive: combat.player.alive, connected: true },
            ]).legalIds;
            return dragTargetMode === 'none'
                && friendlyTargetMode(dragDef) !== 'none'
                && friendlyLegal.length === 1 && friendlyLegal[0] === combat.player.id;
        };
        let selfOnlyTarget = false;
        // THE HAND KEEPS THIS ELEMENT when only the preview, the affordability or the availability moved (liveWiring in
        // mountHand): the next values arrive here, and every listener below reads these variables when a gesture
        // happens, so a kept card never plays, refuses or selects on what it was dealt with. `cardRelive` is the
        // screen's registry; the typeof guard is for the source-evaluating tests that run this function alone.
        if (typeof cardRelive !== 'undefined')
        {
            cardRelive.set(el, next =>
            {
                inst = next.inst;
                pv = next.preview;
                affordable = next.affordable;
                rangeSelectable = canChooseRangeRoute(pv) && !isUnplayable(inst);
                dragTargetMode = readDragTargetMode();
            });
        }

        const enemyElsFor = legalIds =>
            [...app.querySelectorAll('.enemy:not(.dead)')].filter(enemy =>
                legalIds.includes(enemy.dataset.eid)
            );

        const nearestEnemy = (x, y, legalIds) =>
            nearestFlickTarget(
                enemyElsFor(legalIds)
                    .map(enemy =>
                    {
                        const r = enemy.getBoundingClientRect();
                        return {
                            id: enemy.dataset.eid,
                            x: r.left + r.width / 2,
                            y: r.top + r.height / 2,
                            enemy,
                        };
                    }),
                { x, y },
            )?.enemy || null;

        const showDragAims = (enemies) =>
        {
            const wanted = new Set(enemies);
            const current = [...app.querySelectorAll('.enemy.aiming.aim-enemy')];
            if (
                current.length === wanted.size
                && current.every((enemy) => wanted.has(enemy) && enemy.querySelector('.aim-silho'))
            )
            {
                return;
            }
            clearAim();
            enemies.forEach((enemy) => setAim(enemy, 'enemy'));
        };

        // The blue half of the same one visual the red aim uses (TARGET_COLORS.self,
        // #4d94e0 — friendlyTargets.js). Lit while the drop point is LEGAL, exactly
        // as the enemy aim is, so the highlight and the ghost's verdict never say
        // two different things about the same release.
        //
        // SCOPED TO THE PLAYER'S OWN ZONE, and that is not tidiness — it is the
        // second shape of this function. The first called `clearAim()`, which owns
        // the whole board, and let this branch skip `showDragAims([])` entirely.
        // #198's accepted plant ("non-targeting drag incorrectly paints enemy aim
        // silhouettes") went UNCAUGHT under it: the one line keeping a non-enemy
        // drag from painting enemy silhouettes stopped running for the 54 self-only
        // cards, so the plant armed and nothing exercised it. This aim owns the blue
        // silhouette and nothing else; the clear reuses friendlyTargets.js rather
        // than restating what an aim is made of.
        const showSelfAim = (on) =>
        {
            const want = on ? app.querySelector('.combatant.player') : null;
            const cur = app.querySelector('.combatant.player.aiming.aim-self');
            if ((want && cur === want && cur.querySelector('.aim-silho')) || (!want && !cur))
            {
                return;
            }
            clearTargetSilhouettes($('.player-zone'));
            if (want)
            {
                setAim(want, 'self');
            }
        };

        const clearDragTargeting = () =>
        {
            cancelDropTarget();
            combatEl.classList.remove('drag-targeting');
            combatEl.removeAttribute('data-drop-state');
            app.querySelectorAll('[data-drop-state]').forEach((node) =>
                node.removeAttribute('data-drop-state')
            );
            clearAim();
            applyTargetLayer();
        };

        const beginDragTargeting = () =>
        {
            clearDragTargeting();
            combatEl.classList.add('drag-targeting');
            applyTargetLayer(inst.instanceId);
        };

        // Preview and commit share target selection; only release requires flick speed.
        const dropPlan = (event, release = false, releaseHit = null) =>
        {
            if (
                !el.isConnected || veilIsOpen() || document.querySelector('.card-inspection-modal')
                || !inspectionPlayAction(inst.instanceId).enabled
            )
            {
                return { legal: false, enemies: [] };
            }
            const point = touchPoint(event);
            const verdict = flickStart
                ? flickVerdict(flickStart, point, flickPoints, readSettings(), flickRules)
                : null;
            const flick = !!verdict?.distanceMet && (!release || verdict.qualifies);
            const targetPlan = cardTargets(inst.instanceId);
            const under = releaseHit || document.elementFromPoint(point.x, point.y);
            const pickerTarget = under?.closest?.('.enemy-target-button, .target-hud-detail')
                ?.dataset.eid;
            const directEnemy = pickerTarget
                ? combatEl.querySelector(`.combatant.enemy[data-eid="${CSS.escape(pickerTarget)}"]`)
                : under?.closest?.('.enemy:not(.dead)');
            const directPlayer = pickerTarget === combat.player.id
                ? combatEl.querySelector('.combatant.player')
                : under?.closest?.('.combatant.player');
            const directLegal = !!((directEnemy
                && targetPlan.legalIds.includes(directEnemy.dataset.eid))
                || (directPlayer && targetPlan.legalIds.includes(combat.player.id)));
            const forbidden = forbiddenCardDrop(
                targetPlan,
                point,
                [...combatEl.querySelectorAll('.combatant')].map(frame => ({
                    id: frame.dataset.eid,
                    alive: !!getEntity(combat, frame.dataset.eid)?.alive,
                    bounds: frame.querySelector('.sprite')?.getBoundingClientRect(),
                })),
            );
            if (forbidden && !directLegal)
            {
                return { legal: false, enemies: [], flick };
            }
            const playerLegal = targetPlan.legalIds.includes(combat.player.id); // self-and-all: the player is a drop target too
            const wrongSide = dragTargetMode === 'none'
                ? !!directEnemy
                : !!directPlayer && !playerLegal;
            if (wrongSide)
            {
                return { legal: false, enemies: [], flick };
            }
            if (dragTargetMode === 'single')
            {
                const enemy = directLegal
                    ? directEnemy
                    : flick
                    ? nearestEnemy(point.x, point.y, targetPlan.legalIds)
                    : null;
                return {
                    legal: !!enemy,
                    enemies: enemy ? [enemy] : [],
                    targetId: enemy?.dataset.eid,
                    flick,
                };
            }
            if (dragTargetMode === 'all')
            {
                const enemies = flick || directEnemy || (directPlayer && playerLegal)
                    ? enemyElsFor(targetPlan.legalIds)
                    : [];
                return { legal: enemies.length > 0, enemies, flick };
            }
            return { legal: flick || !!directPlayer, enemies: [], flick };
        };
        // THE DRAGGED CARD NAMES THE ENEMY IT IS OVER (owner, 2026-11-14): the ghost's face is priced for that enemy, from the same quote the click
        // path uses, and goes back to the card's own face when the drag leaves every enemy. It repaints only when the hovered enemy changes.
        let dragFaceTarget = null;
        const paintDragFace = targetId =>
        {
            if (targetId === dragFaceTarget || !dragGhost)
            {
                return;
            }
            dragFaceTarget = targetId;
            let quote;
            try
            {
                quote = targetId
                    ? DragFaceQuote({
                        preview: previewCard,
                        combat,
                        instanceId: inst.instanceId,
                        targetId,
                        ranks: upcastRanksByCard.get(inst.instanceId),
                        targetName: id =>
                            registries.enemies.get(getEntity(combat, id)?.enemyId)?.name || id,
                        unplayable: isUnplayable(inst),
                    })
                    : { preview: pv, affordable };
            }
            catch (e)
            {
                console.warn('[combat] dragged card not previewable for', targetId);
                return;
            }
            const old = dragGhost;
            const face = renderCard(registries, inst, {
                preview: quote.preview,
                rules: combat,
                affordable: quote.affordable,
                range: true,
                maxRange: combat.rangeState?.policy?.maxRange,
                faceLineLimit: 3,
                inspection: false,
            });
            face.classList.add(...[...old.classList].filter(name => name !== 'unaffordable'));
            face.setAttribute('aria-hidden', 'true');
            face.style.cssText = old.style.cssText;
            if (old.dataset.dropState)
            {
                face.dataset.dropState = old.dataset.dropState;
            }
            const key = old.querySelector(':scope > .key-hint');
            if (key)
            {
                face.appendChild(key);
            }
            const verdict = old.querySelector('.drop-verdict');
            if (verdict)
            {
                face.appendChild(verdict);
            }
            old.replaceWith(face);
            dragGhost = face;
        };
        const updateDropTarget = event =>
        {
            if (!dragGhost)
            {
                return;
            }
            // Reads first (viewport, ghost box, pointer, drop plan), writes after: the
            // ghost's position and the plan's aims must not sit between two reads.
            const view = viewportLocalBox();
            const g = ghostBox ||= anchorLocalBox(VIEWPORT_ORIGIN, dragGhost);
            const at = anchorLocalBox(VIEWPORT_ORIGIN, {
                left: event.clientX,
                top: event.clientY,
                width: 0,
                height: 0,
            });
            const plan = dropPlan(event);
            // keep:40, not the whole box: a card dragged to the screen edge SHOULD hang
            // over it, but must never leave entirely (it did at 1.48).
            const ghostPlacement = clampBox(
                { left: at.left - gripX, top: at.top - gripY, width: g.width, height: g.height },
                view,
                { keep: 40 },
            );
            dragGhost.style.left = `${ghostPlacement.left}px`;
            dragGhost.style.top = `${ghostPlacement.top}px`;
            showDragAims(plan.enemies);
            paintDragFace(DragFaceTargetId(plan));
            if (selfOnlyTarget)
            {
                showSelfAim(plan.legal);
            }
            const state = plan.legal ? 'legal' : 'illegal';
            // Same-value skips: a pointermove that changes nothing must dirty no style.
            if (combatEl.dataset.dropState !== state)
            {
                combatEl.dataset.dropState = state;
            }
            if (dragGhost.dataset.dropState !== state)
            {
                dragGhost.dataset.dropState = state;
            }
            const verdict = dragGhost.querySelector('.drop-verdict');
            const verdictText = plan.legal ? (plan.flick ? 'FLICK TO PLAY' : 'DROP') : 'NO TARGET';
            if (verdict && verdict.textContent !== verdictText)
            {
                verdict.textContent = verdictText;
            }
        };

        el.addEventListener('pointerdown', (ev) =>
        {
            if (
                inputBusy() || !affordable || ev.button !== 0 || ev.isPrimary === false
                || ev.target.closest('.card-info-button') || veilIsOpen()
            )
            {
                return;
            }
            // Mouse, trackpad, pen and touch share the practice area's recognizer.
            flickStart = touchPoint(ev);
            flickPoints = [flickStart];
            startX = ev.clientX;
            startY = ev.clientY;
            const cardBox = el.getBoundingClientRect();
            const localCard = anchorLocalBox(VIEWPORT_ORIGIN, el);
            const localPointer = anchorLocalBox(VIEWPORT_ORIGIN, {
                left: startX,
                top: startY,
                width: 0,
                height: 0,
            });
            gripX = localPointer.left - localCard.left;
            gripY = localPointer.top - localCard.top;
            ghostWidth = cardBox.width;
            ghostHeight = ghostWidth * el.offsetHeight / el.offsetWidth;
            // The lifecycle lives in trackGesture (src/ui/gesture.js — #22): capture
            // on the card, pointerId-scoped, and the end handler runs on pointerup
            // AND pointercancel. The old shape — window listeners removed only in
            // onUp — is the one that played a cancelled drag's card on the next tap
            // (Vira's misplay: discard 0->1 from a tap on a DIFFERENT pointerId).
            const onMove = (mv) =>
            {
                recordFlickPoint(flickPoints, touchPoint(mv), flickRules);
                // An OPEN inspect owns this press: a finger drifting while reading an
                // expanded card must not start a drag whose release over the field
                // would PLAY a no-target card — a read must never be able to become a
                // commit. Guarded on 'open' only: while merely pending, a real drag
                // crossing the shared 12 px boundary abandons the inspect in the same
                // event and proceeds here, whichever handler ran first.
                if (el.dataset.inspect === 'open')
                {
                    return;
                }
                if (!dragging && Math.hypot(mv.clientX - startX, mv.clientY - startY) > 12)
                {
                    dragging = true;
                    el.dispatchEvent(new Event('carddragstart'));
                    el.classList.add('drag-source');
                    hideTooltip();
                    dragGhost = el.cloneNode(true);
                    dragGhost.classList.add('card-drag-ghost');
                    dragGhost.querySelector('.card-info-button')?.remove();
                    dragGhost.setAttribute('aria-hidden', 'true');
                    const verdict = document.createElement('span');
                    verdict.className = 'drop-verdict';
                    verdict.textContent = 'NO TARGET';
                    dragGhost.appendChild(verdict);
                    // The pointer still owns the established 70x100 grip, but the card is
                    // translucent enough that the target beneath it remains readable.
                    const bodyZoom = parseFloat(getComputedStyle(document.body).zoom) || 1;
                    dragGhost.classList.remove('selected', 'card-drawn', 'drag-source');
                    dragGhost.style.cssText =
                        `position:fixed;z-index:600;pointer-events:none;opacity:.8;transform:none;margin:0;zoom:1;width:${
                            ghostWidth / bodyZoom
                        }px;height:${ghostHeight / bodyZoom}px;`;
                    document.body.appendChild(dragGhost);
                    ghostBox = null;
                    dropPrimed = false;
                    dragFaceTarget = null;
                    selfOnlyTarget = readSelfOnlyTarget();
                    beginDragTargeting();
                }
                if (dragging && dragGhost)
                {
                    // The ghost is `position: fixed` in THE VIEWPORT's local px (EldenSpire#15:
                    // clientX is visual px, style.left local px, so every zoom but 1.00 ran
                    // away from the hand). Its placement now lives in updateDropTarget, which
                    // reads before it writes, once per frame.
                    queueDropTarget(mv);
                }
            };
            trackGesture(ev, {
                onMove,
                // The decision — cancelled drops nothing, over the hand reorders,
                // a legal drop plays — is finishCardDrag (src/ui/cardDragEnd.js), the
                // unit tests/visibility-resume.test.mjs drives.
                onEnd: (up, info) =>
                {
                    // Teardown restores the previous card's inert/focus layer and can
                    // remove the picker. Capture the real release hit while this drag
                    // still owns the battlefield so its legal destination survives.
                    const releaseHit = dragging && !info.cancelled
                        ? document.elementFromPoint(up.clientX, up.clientY)
                        : null;
                    return finishCardDrag(up, info, {
                        teardown: () =>
                        {
                            // A tap/inspection never entered drag targeting. Its release is
                            // owned by armHold; do not repaint the target layer before it.
                            if (dragging)
                            {
                                clearDragTargeting();
                            }
                            el.classList.remove('drag-source');
                            if (dragGhost)
                            {
                                dragGhost.remove();
                                dragGhost = null;
                            }
                            const wasDragging = dragging;
                            dragging = false;
                            return wasDragging;
                        },
                        overHand: (at) =>
                        {
                            const handBounds = $('.hand').getBoundingClientRect();
                            return at.clientY >= handBounds.top && at.clientY <= handBounds.bottom
                                && at.clientX >= handBounds.left && at.clientX <= handBounds.right;
                        },
                        reorder: (at) => handStrip.reorderAt(inst.instanceId, at.clientX),
                        dropPlan: (at) => dropPlan(at, true, releaseHit),
                        play: (targetId) => playCard(inst.instanceId, targetId),
                    });
                },
            });
        });

        const select = () =>
        {
            selectedFlask = null;
            if (pv.needsTarget || dragTargetMode === 'all')
            {
                selected = inst.instanceId;
                selfArm = null;
                syncCardSelection();
            }
            else
            {
                armSelf(inst.instanceId);
            }
        };
        // THE PLAY IS UNAMBIGUOUS when there is nothing for the player to choose: a
        // card that needs no target (self cards, and a sweep of every enemy), or a
        // card with exactly one eligible target.
        // OWNER RULING. Owner, 2026-10-18 14:15: "make sure I don't auto play a card when I click on it once"; 14:32: "keep the switch but make it default to not be 1 tap".
        // One-tap play is therefore OPT-IN: it is off by default (oneTapPlay must be
        // exactly true), and only a player who turns the Settings row on gets a
        // single tap that plays. With it off, a tap selects and the next tap on the
        // selected card, or a target pick, plays.
        // The 2026-08-17 "same in all instances" hold ruling and SPEC §7.3's
        // "selection stays separate from play" still govern every other case.
        const playIsUnambiguous = () =>
            !pv.needsTarget
            || cardTargets(inst.instanceId).legalIds.length === 1;
        // Read live through readSettings() so toggling the row mid-fight takes effect
        // on the next tap; meta.settings is only the fallback when no reader is wired.
        const oneTapOn = () =>
            (readSettings ? readSettings() : meta.settings || {}).oneTapPlay === true;
        const oneTapPlays = () => oneTapOn() && playIsUnambiguous();
        const play = () =>
        {
            if (!pv.needsTarget)
            {
                playCard(inst.instanceId, null);
            }
            else
            {
                const legal = cardTargets(inst.instanceId).legalIds;
                const target = $('.enemy.hover-target') || $('.enemy.gp-focus');
                if (target && legal.includes(target.dataset.eid))
                {
                    playCard(inst.instanceId, target.dataset.eid);
                }
                else if (legal.length === 1)
                {
                    playCard(inst.instanceId, legal[0]);
                }
                else
                {
                    focusTargeting();
                    showTooltipFor(el, '<p>Choose a highlighted enemy to play this card.</p>');
                }
            }
        };
        const logUnaffordable = (input) =>
        {
            const reason = unplayableReason(inst);
            logIgnored(
                `card ${input} ${inst.instanceId}`,
                `unaffordable${reason ? `: ${reason}` : ''}; cost energy=${
                    pv.costIsX ? 'X' : pv.cost
                }, mana=${pv.manaCost}, stamina=${
                    pv.staminaCost || 0
                }; available energy=${combat.player.energy}, mana=${combat.player.mana}, stamina=${combat.player.stamina}`,
            );
            return reason;
        };
        const confirm = () =>
        {
            if (inputBusy() || dragging)
            {
                dlog('ignored', 'card tap', busy ? 'busy' : 'dragging');
                return;
            }
            if (!affordable)
            {
                if (rangeSelectable)
                {
                    select();
                }
                return;
            }
            if (selected !== inst.instanceId && selfArm !== inst.instanceId)
            {
                select();
                return;
            }
            play();
        };
        const tap = () =>
        {
            if (inputBusy() || dragging)
            {
                dlog('ignored', 'card tap', busy ? 'busy' : 'dragging');
                return;
            }
            if (!affordable)
            {
                if (rangeSelectable)
                {
                    select();
                    return;
                }
                const reason = logUnaffordable('tap');
                const reasons = [];
                if (reason)
                {
                    reasons.push(reason);
                }
                if (combat.player.energy < (pv.costIsX ? 0 : pv.cost))
                {
                    reasons.push('Not enough stamina.');
                }
                if (combat.player.mana < pv.manaCost)
                {
                    reasons.push('Not enough mana.');
                }
                if (combat.player.stamina < (pv.staminaCost || 0))
                {
                    reasons.push('Not enough stamina.');
                }
                showTooltipFor(el, '<p>' + esc(reasons.join(' ')) + '</p>');
                return;
            }
            // One tap plays when there is nothing to choose, whether or not a hold has
            // already selected the card (a held card is selected, not played, so its
            // next tap must play it). Otherwise a tap selects and the second tap (or
            // a target pick) plays, as before.
            if (oneTapPlays())
            {
                play();
                return;
            }
            if (selected !== inst.instanceId && selfArm !== inst.instanceId)
            {
                select();
                return;
            }
            // The card is already selected: this is the NEXT tap on it, and it plays,
            // with no timing window ("make sure I don't auto play a card when I click on it once", owner, 2026-10-18 14:15).
            play();
        };
        const cardHoldMs = () =>
            holdMs(meta.settings || {}, registries.balance.ui.holdConfirm)
            || Number(registries.balance.ui.holdConfirm.steps.short) || 350;
        const holdProgress = document.createElement('span');
        holdProgress.className = 'card-hold-progress';
        holdProgress.setAttribute('aria-hidden', 'true');
        el.appendChild(holdProgress);
        return armHold(el, {
            // THE CARD HOLD IS A SELECTION GESTURE, NOT A CONFIRM BEAT, so it does not
            // follow the confirm dial to zero (owner, 2026-10-18): with holdConfirm
            // `off` a long press must still select/inspect rather than read as a tap
            // and play. It takes the dial's own `short` step as its fixed duration.
            ms: () => affordable || rangeSelectable ? cardHoldMs() : 0,
            // A card hold is an alternate input for the same selection flow as a tap,
            // not a delayed second route that silently commits before the player has
            // chosen a target. Paint from pointer-down; crossing the shared movement
            // slop still cancels the hold and lets the drag path below continue.
            onHoldStart: () =>
            {
                el.dispatchEvent(new CustomEvent('cardholdstart'));
            },
            onTap: tap,
            tapOnEarlyRelease: true,
            tapOnPointerRelease: true,
            onConfirm: () =>
            {
                if (inputBusy() || dragging)
                {
                    return;
                }
                if (!affordable && !rangeSelectable)
                {
                    logUnaffordable('confirm');
                    return;
                }
                // THE COMPLETED HOLD SELECTS AND NEVER PLAYS, whatever oneTapPlay says
                // (owner, 2026-10-18; SPEC 7.3): selecting is what reveals the
                // information and Upcast controls and, for a card that asks for one
                // enemy, starts the target choice. With one-tap play on a tap is the
                // play; with it off a quick double-tap on the selected card plays.
                select();
                if (pv.needsTarget)
                {
                    focusTargeting();
                }
            },
        });
    }

    combatEl.addEventListener('click', event =>
    {
        // Pointer capture can retarget a card's trailing touch click to its hand
        // after pointerup lifts the selected card. That is still a card gesture.
        if (
            event.target.closest(
                '.combatant, button, .hand, .card, .as-tip, .modal, input, [data-combat-read-only]',
            )
        )
        {
            return;
        }
        if (selected || selfArm || selectedFlask != null)
        {
            const tgt = event.target;
            dlog(
                'input',
                'selection cleared',
                `${tgt.tagName ? tgt.tagName.toLowerCase() : '?'}${
                    typeof tgt.className === 'string' && tgt.className
                        ? '.' + tgt.className.trim().split(/\s+/)[0]
                        : ''
                }`,
            );
        }
        selected = null;
        selfArm = null;
        selectedFlask = null;
        syncCardSelection();
    });

    // Cancel targeting with right-click / Esc.
    combatEl.addEventListener('contextmenu', (ev) =>
    {
        if (ev.target.closest('[data-combat-read-only]'))
        {
            return;
        }
        if (selected || selectedFlask != null || selfArm)
        {
            ev.preventDefault();
            selected = null;
            selectedFlask = null;
            selfArm = null;
            render();
            // Same as Esc: the one writer of selection presentation clears the card and the stance preview.
            syncCardSelection();
        }
    });
    // Keyboard shortcuts (SPEC §7.3): Esc cancels targeting; 1–9 select/play the
    // Nth card (or, while targeting, pick the Nth living enemy); E ends the turn.
    const keyHandler = (ev) =>
    {
        // Self-clean if the combat screen was torn down (e.g. Save & Quit mid-fight)
        // — the listener lives on window, so it must detach when its DOM is gone.
        if (!isCurrentMount())
        {
            removeEventListener('keydown', keyHandler);
            return;
        }
        if (ev.metaKey || ev.ctrlKey || ev.altKey)
        {
            return;
        }
        if (ev.target?.closest?.('[data-combat-read-only]'))
        {
            return;
        }
        const tag = (ev.target && ev.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT')
        {
            return;
        }
        // ANY veil owns input while it stands — not the menu overlay alone. This
        // line read `overlayIsOpen()`, which knew about one of six, so with the
        // draw pile open E ended the turn and the hand went 5 -> 0 under the panel
        // the player was reading. Measured on the draw pile, the discard pile and
        // the in-combat Armoury, both shapes: tools/veil-owns-input.mjs.
        if (veilIsOpen())
        {
            return;
        }

        // `I` is Inspect, everywhere: the full read of whatever the player is
        // looking at — the enemy they selected, else themselves (Constantine,
        // 2026-09-04: "no way to expand combatant tooltip to see more details").
        if (ev.key === 'i' || ev.key === 'I')
        {
            ev.preventDefault();
            const selected = combat.enemies.find((enemy) =>
                enemy.id === selectedCombatantId && enemy.alive
            );
            openCombatantDoor(
                combatantSubject(selected ? 'enemy' : 'player', selected || combat.player),
            );
            return;
        }

        // The menu key opens Settings. The legacy Deck/Stats/Relics bindings all
        // land in Armoury now that it owns every run-information surface.
        const armouryAction = actionDestinationForEvent(ev);
        if (matchAction(ev, 'menu'))
        {
            ev.preventDefault();
            if (onMenu)
            {
                onMenu('settings');
            }
            return;
        }
        if (armouryAction)
        {
            ev.preventDefault();
            openCombatArmoury(armouryAction);
            return;
        }

        if (ev.key === 'Escape')
        {
            combatEl.querySelectorAll('.hand .card.inspection-selected').forEach(card =>
            {
                card.classList.remove('inspection-selected');
                card.removeAttribute('aria-current');
            });
            refreshAim();
            if (selected || selectedFlask != null || selfArm)
            {
                const cancelledSelf = selfArm;
                selected = null;
                selectedFlask = null;
                selfArm = null;
                hideTooltip();
                render();
                // render() repaints the hand only when its key moves, and a selection
                // is not in that key — so the card kept `.selected` (and aria-pressed)
                // after its targeting was cancelled. The one writer of selection
                // presentation clears it, the same way every other disarm does.
                syncCardSelection();
                const cancelledCard = cancelledSelf
                    ? combatEl.querySelector(
                        `.hand .card[data-instance-id="${CSS.escape(cancelledSelf)}"]`,
                    )
                    : null;
                if (cancelledCard)
                {
                    focusElement(cancelledCard);
                }
                else
                {
                    focusHandDefault();
                }
            }
            if (selectedCombatantId)
            {
                selectCombatant(null);
            }
            return;
        }
        if (inputBusy() || combat.result || combat.phase !== 'player')
        {
            return;
        }

        if (matchAction(ev, 'endTurn'))
        {
            ev.preventDefault();
            $('.end-turn').click();
            return;
        }

        // Flask keys open the corresponding potion action menu; they
        // never auto-use.
        for (let slot = 0; slot < 3 && !busy; slot++)
        {
            if (matchAction(ev, `flask${slot + 1}`))
            {
                ev.preventDefault();
                openPotions(`flask${slot + 1}`);
                return;
            }
        }

        // Positional card keys: 1–9 then Q for the 10th (hand caps at 10). The key
        // is tied to the SLOT, not the card — leftmost is always 1. The key→action
        // mapping lives in cardHotkeyAction (pure, unit-tested in
        // tests/card-hotkeys.test.mjs); this handler only carries it out.
        // Not a card key (null whatever the context): leave the event alone before
        // touching the DOM — this is the last check in the handler.
        if (cardHotkeyAction(ev.key) === null)
        {
            return;
        }
        const handCards = app.querySelectorAll('.hand .card');
        const livingEnemies = combat.enemies.filter((e) => e.alive);
        const hotkey = cardHotkeyAction(ev.key, {
            targeting: Boolean(selected || selectedFlask != null),
            handSize: handCards.length,
            livingEnemies: livingEnemies.length,
        });
        if (hotkey)
        {
            ev.preventDefault();
            if (hotkey.kind === 'none')
            {
                return;
            }
            // Targeting mode: a NUMBER picks the Nth living enemy (Q never targets).
            if (hotkey.kind === 'target')
            {
                const enemy = livingEnemies[hotkey.index];
                if (!pendingTargetPlan().legalIds.includes(enemy.id))
                {
                    return;
                }
                if (selected)
                {
                    playCard(selected, enemy.id);
                }
                else
                {
                    useFlask(selectedFlask, enemy.id);
                }
                return;
            }
            // Selection mode: play the Nth hand card (auto-target a lone enemy).
            const visibleId = handCards[hotkey.index]?.dataset.instanceId;
            const inst = combat.piles.hand.find(card => card.instanceId === visibleId);
            if (!inst)
            {
                return;
            }
            const pv = previewCard(
                combat,
                inst.instanceId,
                undefined,
                upcastRanksByCard.get(inst.instanceId),
            );
            const affordable = combat.player.energy >= (pv.costIsX ? 0 : pv.cost)
                && combat.player.mana >= pv.manaCost
                && combat.player.stamina >= (pv.staminaCost || 0) && !isUnplayable(inst);
            if (!affordable && (!canChooseRangeRoute(pv) || isUnplayable(inst)))
            {
                return;
            }
            const hostile = cardTargets(inst.instanceId).mode === 'enemy';
            if (hostile)
            {
                selected = inst.instanceId;
                selfArm = null;
                selectedFlask = null;
                syncCardSelection();
            }
            else
            {
                armSelf(inst.instanceId);
            }
            const chosenCard = combatEl.querySelector(
                `.hand .card[data-instance-id="${CSS.escape(inst.instanceId)}"]`,
            );
            if (chosenCard)
            {
                focusElement(chosenCard);
            }
        }
    };
    addEventListener('keydown', keyHandler);

    // ---------- actions ----------
    // The killing blow is the LAST thing that cost the player HP. hpLost carries
    // only { targetId, amount, cause } — no source — so the striker is the
    // enemy of the damageDealt aimed at the player just before it, and the move
    // is that enemy's latest enemyMoveStarted { sourceId, moveId }. A loss with
    // another cause (a status tick, an HP-cost effect) has no striker: it names
    // the cause. run.stats.lastHit is plain JSON, so it saves with the run; an
    // older save simply has none and the game-over screen draws nothing.
    const movesStarted = new Map();
    let lastStrike = null;
    // A new fight owes nothing to the last one's blows: the line on the defeat
    // screen must come from THIS fight (or name no striker), never from an
    // earlier enemy when this fight ends without an hpLost (an Ashen Blight end).
    run.stats.lastHit = null;
    function trackStats(events)
    {
        for (const e of events)
        {
            if (e.type === 'ashenBlightLost')
            {
                run.stats.lastHit = {
                    sourceId: null,
                    sourceName: 'Ashen Blight',
                    move: null,
                    amount: null,
                };
            }
            if (e.type === 'damageDealt' && e.sourceId === 'player')
            {
                run.stats.damageDealt += e.amount;
            }
            if (e.type === 'enemyMoveStarted' && e.sourceId)
            {
                movesStarted.set(e.sourceId, e.moveId || null);
            }
            if (
                e.type === 'damageDealt' && e.targetId === 'player' && e.sourceId
                && e.sourceId !== 'player'
            )
            {
                lastStrike = e.sourceId;
            }
            if (e.type === 'hpLost' && e.targetId === 'player')
            {
                run.stats.damageTaken += e.amount;
                const sourceId = e.cause === 'attack' ? lastStrike : null;
                const striker = sourceId ? getEntity(combat, sourceId) : null;
                const moveId = sourceId ? movesStarted.get(sourceId) : null;
                const cause = String(e.cause || '').replace(/^proc:/, '');
                run.stats.lastHit = {
                    sourceId,
                    sourceName: striker?.name
                        || (sourceId
                            ? words(sourceId)
                            : (cause && cause !== 'effect' ? words(cause) : 'Unknown')),
                    move: moveId
                        ? (striker && EnemyMoveOf(registries, striker, moveId)?.levelCard
                            ? EnemyMoveOf(registries, striker, moveId).name
                            : words(moveId))
                        : null,
                    amount: e.amount,
                };
            }
        }
    }

    function useFlask(slot, targetId, chargeKind = null)
    {
        if (hasCardChoice(combat))
        {
            showPendingDiscard();
            return;
        }
        if (targetId && !getEntity(combat, targetId)?.alive)
        {
            return;
        }
        if (busy || combat.result)
        {
            logIgnored(`useFlask slot=${slot}`, lockReport());
            return;
        }
        selectedFlask = null;
        selected = null;
        hideTooltip();
        disp = takeSnapshot();
        let out;
        try
        {
            out = dispatch(combat, {
                type: 'useFlask',
                slot,
                chargeKind,
                targetId: targetId || undefined,
            });
        }
        catch (err)
        {
            console.warn('[combat] dispatch rejected:', err && err.message);
            dlog('rejected', `useFlask slot=${slot}`, err && err.message);
            disp = null;
            render();
            return;
        }
        dlog('dispatch', `useFlask slot=${slot}${targetId ? ' -> ' + targetId : ''}`, {
            events: out.events.length,
        });
        sfx.play('flask');
        setBusy(true);
        afterDispatch(out.events);
    }

    let discardShell = null;
    let reactionShell = null;
    function showPendingReaction()
    {
        const pending = combat.pendingReaction;
        if (!pending || reactionShell || busy || hasCardChoice(combat))
        {
            return;
        }
        const stack = committedReactionStack(combat.reactionStack, pending.groupKey)
            .map(entry => ({
                name: reactionStackEntryName(entry, registries),
                cardInstanceId: entry.cardInstanceId,
            }));
        // Each tile reads the card's live numbers against the incoming attacker, as its hand face would.
        const handCard = option =>
            combat.piles.hand.find(card => card.instanceId === option.play.cardInstanceId);
        const summarize = option => summarizeCardOption(registries, combat, option, {
            defOf: o =>
            {
                const inst = handCard(o);
                return inst
                    ? resolveCombatCard(combat, inst, { upcastTier: o.play.upcastTier })
                    : null;
            },
            previewOf: o =>
                previewCard(
                    combat,
                    o.play.cardInstanceId,
                    o.play.targetId ?? o.sourceId ?? pending.sourceId,
                    o.play.upcastTier,
                    { rangeRoute: o.play.rangeRoute ?? 'advance', choice: o.play.choice },
                ),
            // The engine's own predicate evaluator, for the card owner against the fight as it stands now.
            conditionHolds: (effect, o) =>
                evalPredicate(combat, effect.if, {
                    owner: combat.player,
                    source: combat.player,
                    meta: {},
                    target: combat.enemies.find(enemy =>
                        enemy.id === (o.play.targetId ?? o.sourceId ?? pending.sourceId)
                    ),
                }),
        });
        reactionShell = openReactionChoiceModal({
            pending,
            stack,
            summarize,
            registries,
            onClosed: () =>
            {
                reactionShell = null;
            },
            onAnswer: intent => answerReaction(intent, true),
        });
    }
    function answerReaction(intent, manual)
    {
        if (!combatEl.isConnected || combat.pendingReaction?.id !== intent.offerId)
        {
            return;
        }
        // Only a deliberate pick teaches the auto choice; its own picks never feed it.
        const chosen = manual && intent.optionId
            ? combat.pendingReaction.options.find(option => option.id === intent.optionId)
            : null;
        const kind = chosen ? reactionKind(chosen) : null;
        const owner = combat.pendingReaction.ownerId;
        disp = takeSnapshot();
        // A reaction offered during the enemy's turn resumes that turn: the dispatch may finish it (the engine is already in
        // the player's phase) while its remaining beats (hit, reaction, damage) still have to play as the enemy's, so the
        // ribbon and the input locks must keep saying Enemy Turn until that playback ends.
        const enemyTurnReaction = combat.phase === 'enemy' || !!combat.reactionCursor;
        try
        {
            const out = dispatch(combat, { type: 'chooseReaction', ...intent });
            if (kind)
            {
                recordManualReaction(run, owner || ownSeat(), kind);
            }
            enemyPlayback = enemyTurnReaction || combat.phase === 'enemy'
                || !!combat.reactionCursor;
            setBusy(true);
            afterDispatch(out.events);
        }
        catch (error)
        {
            disp = null;
            console.warn('[combat] reaction refused:', error.message);
            render();
            showPendingReaction();
        }
    }
    function showPendingDiscard()
    {
        if (!hasCardChoice(combat))
        {
            showPendingReaction();
            return;
        }
        const pending = combat.pendingAbilityDiscard || combat.pendingCardChoice;
        if (!pending || discardShell)
        {
            return;
        }
        discardShell = openDiscardChoiceModal({
            ...(combat.pendingCardChoice
                ? {
                    title: t('combat.cards.choose.title', { count: pending.count }),
                    prompt: t('combat.cards.choose.prompt', {
                        from: pending.effect.from,
                        to: pending.effect.to,
                    }),
                    confirmLabel: t('combat.cards.choose.confirm'),
                    ordered: pending.effect.from === pending.effect.to,
                }
                : {}),
            count: pending.count,
            cardName: registries.cards.get(pending.cardId).name,
            summarize: card =>
            {
                const inst = Object.values(combat.piles).flat().find(c =>
                    c?.instanceId === card.instanceId
                );
                return summarizeCardOption(
                    registries,
                    combat,
                    { id: card.instanceId, name: card.name },
                    {
                        defOf: () => inst ? resolveCombatCard(combat, inst) : null,
                        previewOf: () => previewCard(combat, card.instanceId),
                    },
                );
            },
            cards: (combat.pendingCardChoice
                ? zoneCandidates(combat, pending.effect)
                : discardCandidates(combat)).map(card => ({
                    instanceId: card.instanceId,
                    name: resolveCard(registries, card).name,
                })),
            onClosed: () =>
            {
                discardShell = null;
            },
            onChoose: cardInstanceIds =>
            {
                disp = takeSnapshot();
                const out = dispatch(combat, {
                    type: combat.pendingCardChoice ? 'chooseCards' : 'chooseDiscard',
                    cardInstanceIds,
                });
                setBusy(true);
                afterDispatch(out.events);
            },
        });
    }

    function afterDispatch(events)
    {
        if (!isCurrentMount())
        {
            return;
        }
        // Each step before playTimeline is guarded: busy is already true and only the timeline's finish releases it.
        try
        {
            events = decorateCombatEffects(events, registries, barrierVisuals);
        }
        catch (e)
        {
            console.warn('[combat] effect decoration failed:', e && e.message);
        }
        try
        {
            events = DecorateRecipientEffects(events, {
                state: recipientVisualState,
                resolveStatus: id => registries.statuses.get(id),
                // Solo enemy action queues explicitly aim at combat.player. Co-op
                // needs a seat on the receipt; never guess a different ally's target.
                resolveTelegraphTargets: event =>
                    event.targetId
                        ? [event.targetId]
                        : combat.players instanceof Map
                        ? []
                        : [combat.player.id],
                resolveCard: event =>
                {
                    const instance = event.cardInstance
                        || disp?.hand.find(card => card.instanceId === event.cardInstanceId)
                        || findInst(event.cardInstanceId) || { cardId: event.cardId };
                    return resolvePlayedCombatCard(combat, event, instance);
                },
                resolveEnemyMove: event =>
                    EnemyEventMoveOf(registries, {
                        enemies: combat.enemies,
                        instanceId: event.sourceId,
                        enemyId: event.enemyId,
                        moveId: event.moveId,
                    }),
            });
        }
        catch (e)
        {
            console.warn('[combat] recipient effect decoration failed:', e && e.message);
        }
        playbackEvents = events;
        try
        {
            playbackCounterOrigins = selectedCounterOrigins(events);
        }
        catch (e)
        {
            playbackCounterOrigins = new Set();
            console.warn('[combat] counter origins failed:', e && e.message);
        }
        // Capture definitions while disp still holds consumed Powers and equipment
        // profile instances. Reduce the SAME events on paced and skipped paths.
        appliedVisualEvents = new Set();
        try
        {
            visualPlans = new Map(
                events.filter(e => e.type === 'cardPlayed').map(event =>
                {
                    const instance =
                        disp?.hand.find(card => card.instanceId === event.cardInstanceId)
                        || findInst(event.cardInstanceId) || { cardId: event.cardId };
                    const definition = resolvePlayedCombatCard(combat, event, instance);
                    const tags = definition.cardTags?.length
                        ? definition.cardTags
                        : tagService(registries).tagsOf('card', definition);
                    const hpSpent = events.filter(e =>
                        e.type === 'hpLost' && e.targetId === combat.player.id
                        && e.cause !== 'attack' && !String(e.cause).startsWith('proc:')
                    ).reduce((n, e) => n + (e.amount || 0), 0);
                    const action = resolveActionAnimation({
                        actorId: run.class,
                        actionId: event.cardId,
                        tags,
                        type: event.cardType,
                    });
                    const animation = combatEquipmentAnimationForLoadout(
                        registries,
                        run.loadout,
                        run.class,
                    );
                    return [event.cardInstanceId, {
                        stanceCard: CardAsEnteredStance(
                            { ...definition, cardTags: tags },
                            events,
                            event,
                        ),
                        aura: resourceAura(definition, { ...event, hpSpent }),
                        ...resolveCombatAnimation(
                            {
                                ...definition,
                                cardTags: tags,
                                animationTags: combatEffectTags(registries, definition),
                                sourceArmamentId: definition.sourceArmamentId
                                    || instance.sourceArmamentId,
                            },
                            equippedPieces(registries, run.loadout, run.class),
                            {
                                animation,
                                classId: run.class,
                                combatExpansionVersion: combat.combatExpansionVersion,
                                action,
                            },
                        ),
                    }];
                }),
            );
        }
        catch (e)
        {
            visualPlans = new Map();
            console.warn('[combat] visual plan failed:', e && e.message);
        }
        // The fight is final until the next dispatch: quote the finish render's hand and intents in idle time.
        try
        {
            previewMemo.prewarm(
                fightPrewarmJobs({
                    combat,
                    previewCard,
                    projectIntent: projectCombatIntent,
                    upcastRanks: id => upcastRanksByCard.get(id),
                }),
            );
        }
        catch (e)
        {
            /* the finish render quotes as before */
        }
        // Nothing between here and playTimeline may prevent the timeline from
        // starting: busy is already true, and only the timeline's finish releases
        // it (and fires onEnd on victory/defeat). A render throw here once froze
        // the game permanently on the killing blow.
        try
        {
            recentArcaneEvents = events.filter((event) => (
                event.type === 'arcaneExposureChanged' || event.type === 'arcaneExposureRefused'
                || event.type === 'arcaneBreak'
            ));
            trackStats(events);
            // The displayed hand and fighters still belong to the pre-play snapshot.
            // Freeze their input now, then repaint them at their own receipt beat.
            // Rebuilding the unchanged board here put layout and card previews ahead
            // of the first impact; the actual click handler took over 240 ms before
            // the capped wind-up could even start in the compiled game.
            combatEl.dataset.turn = enemyPlayback ? 'enemy' : 'player';
            $('.turn-ribbon').textContent = enemyPlayback ? 'Enemy Turn' : 'Player Turn';
            decorateRoundsScreen();
            const queueing = canQueue();
            $('.hand').inert = !queueing;
            $('.hand').setAttribute('aria-disabled', String(!queueing));
            $('.end-turn').disabled = !queueing;
            $('.combat-expansion-controls').querySelectorAll('button').forEach(button =>
            {
                button.disabled = true;
            });
            renderCombatTools();
            syncCardSelection();
            formationMovement?.refresh();
        }
        catch (e)
        {
            console.warn('[combat] post-dispatch render failed:', e && e.message);
        }
        const finishPlayback = () =>
        {
            try
            {
                applyVisualEvents(events);
            }
            catch (e)
            {
                console.warn('[combat] final visual apply failed:', e && e.message);
            }
            playback.DiscardBeatRender(); // the render below paints what a coalesced beat still owed
            disp = null;
            heldTurnHand = null;
            enemyPlayback = false;
            setBusy(false);
            finishRender();
            showPendingDiscard();
            if (combat.result)
            {
                // Close the menu before handoff so a decided fight cannot be saved or interrupted.
                // Keep the battlefield layout stable until the result screen mounts.
                playQueue.length = 0;
                endTurnAfterQueue = false;
                renderPlayQueue(); // a decided fight plays nothing more
                const hudMode = combatEl.dataset.targetHud;
                fightOver = true;
                targetHud.release();
                closeQuickNav();
                if (hudMode != null)
                {
                    combatEl.dataset.targetHud = hudMode;
                }
                if (menuBtn)
                {
                    menuBtn.disabled = true;
                    menuBtn.setAttribute('aria-disabled', 'true');
                }
                removeEventListener('keydown', keyHandler);
                releaseRangeAction();
                handStrip.teardown();
                playback.ScheduleHandoff(
                    () => onEnd(combat.result, combat),
                    COMBAT_TIMING.fightEndDelayMs,
                );
            }
            else
            {
                focusHandDefault(); // land on the leftmost playable card for kb/pad
                drainPlayQueue();
            }
        };
        playback.Start(
            events,
            {
                ...fxCtx,
                onIntent: beat =>
                {
                    // The head shows a move's real intent when that move starts (its intent / action-word stage), not when the beat is
                    // applied after the animation: an enemy's non-reaction announcing receipts are applied early too. Applying them
                    // again in onBeatApplied is harmless (the follow-up reducer dedupes per event; the intent receipt and the
                    // stance write set the same values).
                    const events = beat.events.filter(event =>
                        event.type === 'enemyActorTurnStarted'
                        || ['enemyMoveStarted', 'combatContactPrepared', 'combatHitStarted']
                            .includes(event.type)
                            && !event.reaction && event.intentPreview
                            && disp?.ents?.[event.sourceId]?.kind === 'enemy'
                    );
                    if (events.length)
                    {
                        applyBeatToDisp({ ...beat, events });
                        renderCombatantStage({ fit: false });
                    }
                },
                onResolution: () =>
                {
                    // A move that resolved with another announced for its actor promotes the next planned move into the head slot.
                    if (
                        disp
                        && flushDeferredIntentClears(
                            disp.ents,
                            disp.intentClears,
                            id =>
                                PromoteFollowUpRow({
                                    disp,
                                    followMemo,
                                    followTrace: combat.followTrace,
                                }, id),
                        )
                    )
                    {
                        renderCombatantStage({ fit: false });
                    }
                },
                actionWordForBeat: beat =>
                    combatActionIdentity(
                        beat,
                        registries,
                        id => combat.enemies.find(row => row.id === id),
                    ),
                // Owner 2026-11-05: the stance a card enters is drawn before the card's action animation starts. Core 2 plays
                // report it as combatStanceChanged, the legacy enterStance effect as stanceEntered. appliedVisualEvents makes
                // onBeatApplied's applyVisualEvents skip what this already led, and setStance repeats the same pose, so no flicker.
                onStanceLead: beat =>
                {
                    if (beat.actorId !== 'player')
                    {
                        return;
                    }
                    applyVisualEvents(beat.events.filter(event => event.type === 'cardPlayed'));
                    stageFor($('.combatant.player .sprite'))?.setStance?.(playerStance(null));
                },
                // A committed engagement step changes the strips on its own beat, inside the group's timeline (see fx.js onEngagement).
                onEngagementMoved: (events) =>
                {
                    if (!disp?.rangeRanks)
                    {
                        return;
                    }
                    for (const e of events)
                    {
                        applyRangeRankEvent(disp.rangeRanks, e);
                    }
                    renderCombatantStage({ fit: true, refreshTargets: false });
                },
                // Owner 2026-11-06: the cost a card paid reaches the resource read-outs first (fx.js onIntent), ahead of the action word.
                onLeadApplied: (beat) =>
                {
                    applyBeatToDisp(beat);
                    renderTopbar();
                    renderCombatantStage({ fit: false, refreshTargets: false });
                },
                onBeatApplied: (beat) =>
                {
                    applyVisualEvents(beat.events);
                    applyBeatToDisp(beat);
                    // Repaint once per frame, and fit the battlefield only when a figure
                    // can have moved or resized. The flush and the terminal callback
                    // still render the whole board.
                    playback.QueueBeatRender({
                        geometry: beat.events.some(event => GEOMETRY_BEAT_EVENT.test(event.type)),
                        hand: beat.events.some(event => HAND_BEAT_EVENTS.has(event.type)),
                    });
                    for (const event of beat.events)
                    {
                        const reaction = bloodRiteReaction(dv(combat.player), event, 'player');
                        if (reaction)
                        {
                            stageFor($('.combatant.player'))?.react?.(reaction);
                        }
                    }
                    showPileFeedback(beat.events);
                },
                onFlush: () =>
                {
                    playback.DiscardBeatRender(); // the full render below paints what a coalesced beat still owed
                    applyVisualEvents(events);
                    // A skipped playback never applied the remaining beats: reduce their receipts into the row memo first.
                    reduceFollowRows(events, disp, combat.followTrace);
                    disp = null;
                    render();
                    clearCardFeedback();
                    showPileFeedback(events, false);
                },
            },
            finishPlayback,
        );
    }

    function renderBeat({ geometry, hand })
    {
        globalThis.__perfCount?.('beatFlush');
        renderTopbar();
        renderCombatantStage({ fit: geometry });
        // The displayed hand (disp.hand) moves only on the four card events
        // applyBeatToDisp handles; every other beat — a hit, a heal, a
        // status — re-rendered every card in the hand for no change.
        if (hand)
        {
            renderHand();
        }
        renderControls();
        renderCombatTools();
    }

    // Cosmetic animations never own combat timing or retain interactive clones.
    const cardFlights = new Set();
    function clearCardFeedback()
    {
        if (pileReceivedFrame)
        {
            cancelAnimationFrame(pileReceivedFrame);
        }
        pileReceivedFrame = 0;
        for (const animation of cardFlights)
        {
            animation.cancel();
        }
        cardFlights.clear();
        combatEl.querySelectorAll('.hand .card.card-drawn').forEach(el =>
            el.classList.remove('card-drawn')
        );
        combatEl.querySelector('.pile.spent')?.classList.remove('pile-received');
    }
    function showPileFeedback(events, animate = true)
    {
        // Ordinary plays enter discard without a separate cardDiscarded receipt.
        // Read their actual destination; Powers and victory plays must not be counted.
        const discardIds = new Set(
            events.filter(event => event.type === 'cardDiscarded').map(event =>
                event.cardInstanceId
            ),
        );
        for (const event of events)
        {
            if (
                event.type === 'cardPlayed'
                && combat.piles.discard.some(card => card.instanceId === event.cardInstanceId)
            )
            {
                discardIds.add(event.cardInstanceId);
            }
        }
        const discarded = discardIds.size;
        const exhausted = events.filter(event => event.type === 'cardExhausted').length;
        if (!discarded && !exhausted)
        {
            return;
        }
        const pile = $('.pile.spent');
        pile.dataset.cardOutcome = exhausted ? 'exhaust' : 'discard';
        pile.setAttribute(
            'aria-description',
            [discarded && (discarded + ' discarded'), exhausted && (exhausted + ' exhausted')]
                .filter(Boolean).join('; '),
        );
        if (animate && !reducedMotionRequested())
        {
            // Restart the CSS animation without a forced reflow: drop the class now
            // and re-add it on the next frame (a synchronous offsetWidth read cost
            // 69-79 ms per play at 4x CPU).
            pile.classList.remove('pile-received');
            const restart = () =>
            {
                pileReceivedFrame = 0;
                if (pile.isConnected)
                {
                    pile.classList.add('pile-received');
                }
            };
            if (typeof requestAnimationFrame !== 'function')
            {
                restart();
            }
            else
            {
                cancelAnimationFrame(pileReceivedFrame);
                pileReceivedFrame = requestAnimationFrame(restart);
            }
        }
    }
    $('.pile.spent').addEventListener('animationend', event =>
    {
        if (event.target === event.currentTarget)
        {
            event.currentTarget.classList.remove('pile-received');
        }
    });

    // Fly only accepted plays, with one cancellable browser-owned animation.
    function flyCard(instanceId, targetId, events)
    {
        if (readSettings().showPlayedCard !== true || reducedMotionRequested() || effectsOff())
        {
            return; // Effects off: the played card does not fly
        }
        const cardEl = app.querySelector(`.hand .card[data-instance-id="${instanceId}"]`);
        if (!cardEl || typeof cardEl.animate !== 'function')
        {
            return;
        }
        const dest = (targetId && fxCtx.anchorFor(targetId)) || fxCtx.anchorFor('player');
        const b = anchorLocalBox(VIEWPORT_ORIGIN, cardEl);
        const t = anchorLocalBox(VIEWPORT_ORIGIN, dest || cardEl);
        const at = clampBox(b, viewportLocalBox(), { keep: 40 });
        const ghost = cardEl.cloneNode(true);
        ghost.classList.add('card-ghost');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.setAttribute('inert', '');
        ghost.removeAttribute('id');
        ghost.removeAttribute('tabindex');
        ghost.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
        const flight = document.createElement('div');
        flight.className = 'card-flight';
        flight.setAttribute('aria-hidden', 'true');
        flight.setAttribute('inert', '');
        Object.assign(flight.style, {
            position: 'fixed',
            left: at.left + 'px',
            top: at.top + 'px',
            width: b.width + 'px',
            height: b.height + 'px',
            zIndex: '700',
            isolation: 'isolate',
            pointerEvents: 'none',
        });
        Object.assign(ghost.style, {
            position: 'relative',
            left: '0',
            top: '0',
            width: '100%',
            height: '100%',
            zIndex: '1',
            margin: '0',
            animation: 'none',
            transition: 'none',
            transform: 'none',
        });
        flight.append(ghost);
        document.body.appendChild(flight);
        const receipt = events?.find(e =>
            e.type === 'cardPlayed' && e.cardInstanceId === instanceId
        );
        const instance = disp?.hand.find(c => c.instanceId === instanceId);
        const definition = instance && resolveCard(registries, instance);
        const effect = receipt && definition
            && combatEffectPlan({
                ...definition,
                cardTags: combatEffectTags(registries, definition),
            }, receipt);
        const stopLayers = playCardEffectLayers(flight, effect?.kind, { duration: 150 });
        const dx = t.left + t.width / 2 - (at.left + b.width / 2);
        const dy = t.top + t.height / 2 - (at.top + b.height / 2);
        const animation = flight.animate([
            { transform: 'translate(0,0)', opacity: 0.85 },
            { transform: `translate(${dx}px, ${dy}px) scale(0.35) rotate(6deg)`, opacity: 0 },
        ], { duration: 150, easing: 'ease-out', fill: 'forwards' });
        cardFlights.add(animation);
        const remove = () =>
        {
            stopLayers();
            flight.remove();
            cardFlights.delete(animation);
        };
        animation.onfinish = remove;
        animation.oncancel = remove;
    }

    // ---- The play queue (owner, 2026-11-02: "allow players to queue their card plays") ----
    const queueToast = createToast();
    const queueEl = document.createElement('div');
    queueEl.className = 'play-queue';
    queueEl.hidden = true;
    queueEl.setAttribute('role', 'status');
    queueEl.setAttribute('aria-live', 'polite');
    combatEl.append(queueEl);
    function renderPlayQueue()
    {
        const chips = playQueue.map((entry, i) =>
        {
            let name = entry.instanceId;
            try
            {
                name = resolveCard(
                    registries,
                    findInst(entry.instanceId) || { cardId: entry.instanceId },
                ).name;
            }
            catch
            {
            }
            return `<button type="button" class="play-queue-chip" data-queued-id="${
                esc(entry.instanceId)
            }" title="Take back"><b>${i + 1}</b> ${esc(name)}</button>`;
        });
        if (endTurnAfterQueue)
        {
            chips.push(
                '<button type="button" class="play-queue-chip play-queue-end" data-cancel-end-turn title="Cancel End Turn">then End Turn</button>',
            );
        }
        queueEl.hidden = !chips.length;
        queueEl.innerHTML = chips.join('');
    }
    queueEl.addEventListener('click', event =>
    {
        if (event.target.closest?.('[data-cancel-end-turn]'))
        {
            endTurnAfterQueue = false;
            renderPlayQueue();
            return;
        }
        const id = event.target.closest?.('[data-queued-id]')?.dataset.queuedId;
        const i = playQueue.findIndex(entry => entry.instanceId === id);
        if (i < 0)
        {
            return;
        }
        playQueue.splice(i, 1); // nothing was spent: the card is simply back in the hand
        renderPlayQueue();
        renderHand({ refreshHitChances: false });
    });
    function enqueuePlay(entry)
    {
        if (playQueue.some(queued => queued.instanceId === entry.instanceId))
        {
            return;
        }
        playQueue.push(entry);
        selected = null;
        selectedFlask = null;
        selfArm = null;
        clearAim();
        upcastRanksByCard.delete(entry.instanceId);
        hideTooltip();
        dlog('queued', `playCard ${entry.instanceId}`, { position: playQueue.length });
        sfx.play('cardPlay');
        renderPlayQueue();
        renderHand({ refreshHitChances: false });
    }
    // Why a queued play can no longer go ahead (checked when its turn comes), or null.
    function queuedPlayProblem({ instanceId, targetId, rank, choice })
    {
        const inst = combat.piles.hand.find(card => card.instanceId === instanceId);
        if (!inst)
        {
            return 'This card is no longer in your hand.';
        }
        const blocked = unplayableReason(inst);
        if (blocked)
        {
            return blocked;
        }
        if (
            targetId
            && (!getEntity(combat, targetId)?.alive
                || !cardTargets(instanceId).legalIds.includes(targetId))
        )
        {
            return 'Its target is gone.';
        }
        let pv;
        try
        {
            pv = previewCard(combat, instanceId, targetId, rank, { choice });
        }
        catch
        {
            return 'This card cannot be played now.';
        }
        const needEnergy = pv.costIsX ? 0 : pv.cost;
        if (combat.player.energy < needEnergy)
        {
            return `Not enough ${
                t('combat.actions')
            } (needs ${needEnergy}, have ${combat.player.energy}).`;
        }
        if (combat.player.mana < pv.manaCost)
        {
            return `Not enough mana (needs ${pv.manaCost}, have ${combat.player.mana}).`;
        }
        if (combat.player.stamina < (pv.staminaCost || 0))
        {
            return `Not enough stamina (needs ${pv.staminaCost}, have ${combat.player.stamina}).`;
        }
        return null;
    }
    // Called whenever a playback ends. Plays the queue in order; a play that no longer works returns to the hand, unspent.
    function drainPlayQueue()
    {
        if (busy)
        {
            return;
        }
        if (combat.result || combat.phase !== 'player')
        {
            playQueue.length = 0;
            endTurnAfterQueue = false;
            renderPlayQueue();
            return;
        }
        if (combat.pendingReaction || hasCardChoice(combat))
        {
            return; // the answer's own playback ends here again
        }
        while (playQueue.length)
        {
            const entry = playQueue.shift();
            const problem = queuedPlayProblem(entry);
            if (problem)
            {
                renderPlayQueue();
                renderHand({ refreshHitChances: false });
                refusePlay(entry.instanceId, `queued play returned: ${problem}`);
                queueToast.show(problem + ' The card is back in your hand.', combatEl);
                continue;
            }
            renderPlayQueue();
            commitPlay(entry.instanceId, entry.targetId, entry.choice, entry.rank);
            if (busy)
            {
                return; // its playback ends here again, with the rest of the queue
            }
        }
        renderPlayQueue();
        if (endTurnAfterQueue)
        {
            endTurnAfterQueue = false;
            renderPlayQueue();
            commitEndTurn();
        }
    }

    // One line in the Command log for a tap that reached playCard and went no further;
    // `tip` (plain player words) also shows on the card when it is given.
    function refusePlay(instanceId, line, tip)
    {
        logIgnored(`playCard ${instanceId}`, line);
        if (!tip)
        {
            return;
        }
        const cardEl = combatEl.querySelector(
            `.hand .card[data-instance-id="${CSS.escape(instanceId)}"]`,
        );
        if (cardEl)
        {
            showTooltipFor(cardEl, '<p>' + esc(tip) + '</p>');
        }
    }

    function playCard(instanceId, targetId, choice, chosenUpcastRanks = null)
    {
        if (hasCardChoice(combat))
        {
            refusePlay(instanceId, 'pending card choice');
            showPendingDiscard();
            return;
        }
        if (targetId && !getEntity(combat, targetId)?.alive)
        {
            refusePlay(instanceId, `dead target ${targetId}`);
            return;
        }
        if (targetId)
        {
            const legalIds = cardTargets(instanceId).legalIds;
            if (!legalIds.includes(targetId))
            {
                refusePlay(
                    instanceId,
                    `illegal target ${targetId}, legal [${legalIds.join(',')}]`,
                    "That target can't be reached by this card.",
                );
                return;
            }
        }
        if (inputBusy() || combat.result)
        {
            const why = lockReport();
            console.debug('[combat] playCard ignored:', JSON.stringify(why));
            logIgnored(`playCard ${instanceId}`, why);
            return;
        }
        const inst = combat.piles.hand.find(card => card.instanceId === instanceId);
        if (!inst)
        {
            refusePlay(instanceId, 'card not in hand');
            return;
        }
        const blocked = unplayableReason(inst);
        if (blocked)
        {
            refusePlay(instanceId, `unplayable: ${blocked}`, blocked);
            return;
        }
        const definition = resolveCombatCard(combat, inst);
        // With upcasting off no rank is sent: the engine plays the printed card.
        const rank = UPCASTING_ENABLED
            ? chosenUpcastRanks ?? upcastRanksByCard.get(instanceId) ?? definition.upcast?.baseTier
                ?? 0
            : undefined;
        if (
            chosenUpcastRanks === null && ASK_TO_UPCAST_AFTER_TARGET
            && UpcastingOffered(definition)
        )
        {
            if (expansionChoiceShell)
            {
                refusePlay(instanceId, 'upcast choice already open');
                return;
            }
            if (targetId)
            {
                lastTargetId = targetId;
            }
            expansionChoiceShell = openUpcastChoice({
                definition,
                opener: combatEl.querySelector(
                    `.hand .card[data-instance-id="${CSS.escape(instanceId)}"]`,
                ),
                onClosed: () =>
                {
                    expansionChoiceShell = null;
                },
                onChoose: selectedRank =>
                {
                    upcastRanksByCard.set(instanceId, Number(selectedRank));
                    const plan = cardTargets(instanceId);
                    const previousTarget = targetId
                        ?? (plan.mode === 'friendly' ? combat.player.id : null);
                    // An area card (allEnemies) has no single destination: play it now.
                    const step = upcastNextStep(
                        plan,
                        previewCard(combat, instanceId, undefined, Number(selectedRank), { choice })
                            .needsTarget,
                        previousTarget,
                    );
                    if (step === 'retarget')
                    {
                        selected = plan.mode === 'enemy' ? instanceId : null;
                        selfArm = plan.mode === 'friendly' ? instanceId : null;
                        handRenderKey = null;
                        renderHand();
                        syncCardSelection();
                        return;
                    }
                    playCard(
                        instanceId,
                        step === 'play' ? targetId : null,
                        choice,
                        Number(selectedRank),
                    );
                },
            });
            return;
        }
        // A card that offers a choice (Warrior's Vow's stance, SPEC §5.2) asks it
        // first; the pick rides the same intent, and Cancel plays nothing.
        if (choice == null)
        {
            const plan = combat.piles.hand.some((c) => c.instanceId === instanceId)
                ? cardChoicePlan(combat, instanceId)
                : null;
            if (plan)
            {
                const inst = combat.piles.hand.find((c) => c.instanceId === instanceId);
                hideTooltip();
                openCardChoiceModal({
                    plan,
                    cardName: resolveCard(registries, inst).name,
                    onChoose: (id) => playCard(instanceId, targetId, id, rank),
                });
                return;
            }
        }
        const finalPreview = previewCard(combat, instanceId, targetId, rank, { choice });
        const needEnergy = finalPreview.costIsX ? 0 : finalPreview.cost;
        const needStamina = finalPreview.staminaCost || 0;
        if (combat.player.energy < needEnergy)
        {
            refusePlay(
                instanceId,
                `cost ${needEnergy} > energy ${combat.player.energy}`,
                `Not enough ${
                    t('combat.actions')
                } (needs ${needEnergy}, have ${combat.player.energy}).`,
            );
            return;
        }
        if (combat.player.mana < finalPreview.manaCost)
        {
            refusePlay(
                instanceId,
                `cost ${finalPreview.manaCost} > mana ${combat.player.mana}`,
                `Not enough mana (needs ${finalPreview.manaCost}, have ${combat.player.mana}).`,
            );
            return;
        }
        if (combat.player.stamina < needStamina)
        {
            refusePlay(
                instanceId,
                `cost ${needStamina} > stamina ${combat.player.stamina}`,
                `Not enough stamina (needs ${needStamina}, have ${combat.player.stamina}).`,
            );
            return;
        }
        if (targetId)
        {
            lastTargetId = targetId;
        }
        if (busy)
        {
            enqueuePlay({ instanceId, targetId, choice, rank });
            return;
        }
        commitPlay(instanceId, targetId, choice, rank);
    }

    // The accepted play: snapshot, dispatch, take the card out of the hand, then the animations.
    function commitPlay(instanceId, targetId, choice, rank)
    {
        hideTooltip();
        disp = takeSnapshot();
        let out;
        try
        {
            out = dispatch(combat, {
                type: 'playCard',
                cardInstanceId: instanceId,
                targetId: targetId || undefined,
                upcastTier: rank,
                rangeRoute: rangeRoutesByCard.get(instanceId) ?? 'advance',
                ...(choice != null ? { choice } : {}),
            });
        }
        catch (err)
        {
            console.warn('[combat] dispatch rejected:', err && err.message);
            dlog('rejected', `playCard ${instanceId}`, err && err.message);
            disp = null;
            render(); // illegal input: show nothing, just resync (ENGINE-API §12)
            return;
        }
        sfx.play('cardPlay');
        haptic.play('cardPlay'); // the card-play buzz is THIS site's, not the shared sound id's
        // A card the player picked while earlier plays resolved keeps its selection; only the played card's own aim clears.
        if ((selected && selected !== instanceId) || (selfArm && selfArm !== instanceId))
        {
            if (selected === instanceId)
            {
                selected = null;
            }
            if (selfArm === instanceId)
            {
                selfArm = null;
            }
            selectedFlask = null;
        }
        else
        {
            selected = null;
            selectedFlask = null;
            selfArm = null;
            clearAim();
        }
        upcastRanksByCard.delete(instanceId);
        rangeRoutesByCard.delete(instanceId);
        dlog('dispatch', `playCard ${instanceId}${targetId ? ' -> ' + targetId : ''}`, {
            events: out.events.length,
            result: combat.result,
        });
        flyCard(instanceId, targetId, out.events);
        // The played card leaves the hand NOW, before the first animation beat, and the rest close the gap: the
        // player sees the play was accepted instead of a card that hangs there while the timeline runs.
        disp.leftHand = new Set([instanceId]);
        // The cost is paid and every card still held is re-priced from the post-play fight, in this same frame.
        try
        {
            payPlayAtCommit(out.events);
        }
        catch (e)
        {
            console.warn('[combat] commit-time payment failed:', e && e.message);
        }
        try
        {
            renderHand({ refreshHitChances: false });
        }
        catch (e)
        {
            console.warn('[combat] hand repaint on play failed:', e && e.message);
        }
        setBusy(true);
        afterDispatch(out.events);
    }

    // "SAME WITH ENDING TURN." — Constantine, in the sentence that also asked for
    // the hold, and the half of it that was dropped. It is not wired here by
    // hand: `endTurn` is a row in model/secondbeat.js, and the ruling is that it
    // always takes the configured second beat.
    // Nothing on this line says "hold", and adding a third action to this screen
    // would say even less.
    function commitEndTurn()
    {
        if (hasCardChoice(combat))
        {
            showPendingDiscard();
            return;
        }
        // Pressed while a play (and any queue behind it) is still resolving: end the turn once it has drained.
        if (busy && canQueue())
        {
            endTurnAfterQueue = true;
            renderPlayQueue();
            return;
        }
        if (busy || combat.result || combat.phase !== 'player')
        {
            const why = lockReport();
            console.debug('[combat] endTurn ignored:', JSON.stringify(why));
            logIgnored('endTurn', why);
            return;
        }
        const finish = (discardIds = []) =>
        {
            if (busy || combat.result || combat.phase !== 'player')
            {
                return;
            }
            selected = null;
            selectedFlask = null;
            hideTooltip();
            disp = takeSnapshot({ enemyPhase: true });
            let out;
            try
            {
                heldTurnHand = [...disp.hand];
                enemyPlayback = true;
                out = dispatch(combat, { type: 'endTurn', discardIds });
            }
            catch (err)
            {
                console.warn('[combat] dispatch rejected:', err && err.message);
                dlog('rejected', 'endTurn', err && err.message);
                heldTurnHand = null;
                enemyPlayback = false;
                disp = null;
                return;
            }
            dlog('dispatch', 'endTurn', { events: out.events.length });
            setBusy(true);
            afterDispatch(out.events);
        };
        const plan = discardChoicePlan(combat);
        if (plan.prompt)
        {
            openHandDiscard(registries, plan, finish, $('.end-turn'));
        }
        else
        {
            finish();
        }
    }
    // One activation ends the turn, with or without a card left (the endTurn row
    // in model/secondbeat.js says `tap: true`); renderControls dresses the
    // button with `end-turn--cards-left` instead of asking. Autoplay uses the
    // same guarded commitEndTurn command directly.
    endTurnBeat = arm($('.end-turn'), 'endTurn', {
        ctx: () => ({ playable: endTurnHasPlayableCard() }),
        onConfirm: commitEndTurn,
    });
    endTurnBeat.refresh();

    const showDraw = () =>
        openPileModal(
            registries,
            'Draw pile',
            combat.piles.draw,
            {
                kind: DRAW_PILE_MODAL_KIND,
                rules: combat,
            },
        );
    const showSpent = () =>
        openSpentPileModal(registries, combat.piles, $('.pile.spent'), { rules: combat });

    $('.pile.draw').addEventListener('click', showDraw);
    $('.pile.spent').addEventListener('click', showSpent);
    $('.combat-potions').addEventListener('click', () => openPotions());

    // THE BOTTOM ROW SAYS WHAT IT IS (Constantine, 2026-09-04: "no tool tips on
    // bottom row for end turn, draw, end turn, discard and exhaust"). Every
    // other control on this screen carries a tooltip; the five that decide a
    // turn carried none. Counts are read at open time, so the panel is never a
    // stale copy of a number the row already shows.
    for (const { selector, title, message } of tooltipHelp.combatTargets)
    {
        const node = $(selector);
        if (!node)
        {
            continue;
        }
        node.tabIndex = 0;
        attachTooltip(
            node,
            () =>
                `<div class="tt-title">${esc(title)}</div>${
                    esc(helpText(message, {
                        className: runClassIdentity(registries, run).name,
                        classDescription: registries.classes.get(run.class).description || '',
                        cinders: run.cinders,
                        act: run.actNumber,
                        floor: run.floor,
                        turn: $('.turn-ribbon').textContent,
                        instruction: helpText(
                            combatEl.dataset.turn === 'player' ? 'playerTurn' : 'enemyTurn',
                        ),
                    }))
                }`,
        );
    }

    // The tag sets of the player's attack cards (draw, hand, discard, exhaust), as the engine reads them for a crit.
    const ownedAttackTagSets = () => Object.values(combat.piles).flat().flatMap((inst) =>
    {
        // The effective card: an equipment-bound attack's profile replaces the registry's damage tags.
        let def = null;
        try
        {
            def = resolveCard(registries, inst);
        }
        catch
        {
            return [];
        }
        const tags = Array.isArray(def?.cardTags) && def.cardTags.length ? def.cardTags : def?.tags;
        return def?.type === 'attack' && Array.isArray(tags) && tags.length ? [tags] : [];
    });
    const combatStatRows = (v, entity, kind) =>
        statRows({
            statuses: v.statuses,
            critRules: entity.critRules,
            evade: entity.evade,
            attributes: combat.attributes,
            kind,
            attackTagSets: kind === 'player' ? ownedAttackTagSets() : null,
        }, t);

    function inspectorResources(rows, kind, entity)
    {
        return rows.map(({ tipId, ...row }) => ({
            ...row,
            tooltipHtml: poiseTip(kind, entity)({
                id: tipId || ({ MP: 'mana', SP: 'stamina' })[row.label] || row.label.toLowerCase(),
            }),
        }));
    }
    attachTooltip(
        $('.energy-orb'),
        () =>
            actionsTipHtml(
                dv(combat.player).energy ?? combat.player.energy,
                combat.player.energyMax,
            ),
    );
    attachTooltip($('.pile.draw'), () => drawTipHtml(combat.piles.draw.length));
    attachTooltip($('.pile.spent'), () => SPENT_TIP_HTML);
    attachTooltip($('.combat-potions'), () => POTIONS_TIP_HTML);
    attachTooltip($('.end-turn'), () =>
        `<div class="tt-title">${esc(t('combat.endTurn'))}</div>`
        + (combat.handRules?.retain
            ? 'Enemies act, then draw while keeping unplayed cards.'
            : 'Enemies act, then draw a fresh hand.')
        + `<div class="ti-detail">Block expires at the start of your next turn. `
        + `Press <b>${
            esc(hasGamepad() ? padLabel('endTurn') || keyLabel('endTurn') : keyLabel('endTurn'))
        }</b> or tap this.`
        + `${
            $('.end-turn').classList.contains('end-turn--cards-left')
                ? `<br>${esc(t('combat.endTurn.cardsLeft'))}.`
                : ''
        }</div>`);
    $('.hand-prev').addEventListener('click', () => stepHand(-1));
    $('.hand-next').addEventListener('click', () => stepHand(1));
    // Settings lives inside the Menu overlay (Settings tab) — one button, one home.
    //
    // Under the quick-nav experiment the menu button opens the list instead. Combat is the
    // screen that MAKES "context-specific" mean something: the draw and discard
    // piles are real destinations that exist nowhere else, and today the only way
    // to them is two small corner targets a thumb has to find.
    // Absent when the WGH0 menu layer is off (models/RunHudLayerModel.js).
    const menuBtn = $('#combat-menu');
    if (onMenu && menuBtn)
    {
        menuBtn.addEventListener('click', (e) =>
        {
            // A won or lost fight has no menu: see the `combat.result` branch above.
            if (fightOver)
            {
                return;
            }
            if (quickNavMode() === 'off')
            {
                return onMenu('settings');
            }
            e.stopPropagation();
            const panel = openQuickNav(menuBtn, 'combat', {
                counts: {
                    deck: run.deck.length,
                    draw: combat.piles.draw.length,
                    discard: combat.piles.discard.length,
                },
                hasSave: !!(onSave || onQuit),
                controls: quickControls,
                actions: {
                    tab: (id) => onMenu(id),
                    inventory: () => openCombatArmoury('rack'),
                    character: () => openCombatArmoury('grid'),
                    ...(onLoad ? { load: () => onLoad({ returnFocusElement: menuBtn }) } : {}),
                    console: () =>
                    {
                        openConsoleLog({ opener: menuBtn });
                    },
                    ...(onSave ? { save: saveAction(onSave) } : {}),
                    ...(onQuit ? { saveQuit: () => onQuit() } : {}),
                    ...(onQuitWithoutSave
                        ? { quit: () => onQuitWithoutSave({ returnFocusElement: menuBtn }) }
                        : {}),
                },
            });
            // D15: the equipment rows read as disabled, and are not actionable, until the fight resolves.
            if (editLocked())
            {
                lockEquipmentRows(panel);
            }
        });
    }

    // Law 3 clause 4 — real tooltips on the two topbar buttons, text from the same
    // MENU table. Armoury is the canonical equipment name in every context.
    {
        const row = (MENU.combat || []).find((r) => r.act === 'armoury');
        if ($('#combat-armoury'))
        {
            attachTooltip(
                $('#combat-armoury'),
                () =>
                    `<div class="tt-title">${esc(row?.label || helpText('armouryTitle'))}</div>${
                        esc(onArmoury ? helpText('armouryTest') : row?.tip || helpText('armoury'))
                    }`,
            );
        }
        if (menuBtn)
        {
            attachTooltip(
                menuBtn,
                () =>
                    `<div class="tt-title">${esc(t('common.menu'))}</div>${
                        esc(
                            onArmoury
                                ? 'Test build details and return to build selection.'
                                : quickNavMode() === 'off'
                                ? 'Armoury, settings, controls and saving.'
                                : 'Everywhere you can go from here.',
                        )
                    }`,
            );
        }
    }

    // The Armoury mid-fight is the SAME panel, told it is in combat. Both active
    // set switches and item replacement route through engine intents so Energy,
    // live card piles, resources, Poise, and the combat snapshot stay atomic.
    // D15: Core changes equipment and the deck outside combat only. Every door (button, D/R/T keys, quick-nav rows) lands here
    // or on the deck button, so the lock is one predicate and a pending reaction or choice counts as still in the fight.
    const editLocked = () => editingLocked(run, combat);
    function syncEditLock()
    {
        const locked = editLocked();
        syncArmouryNew($('#combat-armoury'), run);
        for (const node of combatEl.querySelectorAll('#combat-armoury, .combat-deck-edit'))
        {
            node.setAttribute('aria-disabled', String(locked));
            node.classList.toggle('edit-locked', locked);
            node.title = locked ? UiFullText('combat.editLocked') : '';
            if (locked)
            {
                node.dataset.editLocked = 'true';
            }
            else
            {
                delete node.dataset.editLocked;
            }
        }
    }
    function openCombatArmoury(request = '')
    {
        if (editLocked())
        {
            return;
        }
        // YOU LEFT THE BATTLEFIELD, SO THE AIM GOES DOWN — all of it, and here
        // rather than in a store watcher, because only ONE of the ways to arm goes
        // through the shared selection store. The positional card key and the
        // drag/flick `select()` write `selected` (or `selfArm`) directly and light
        // nothing, so `clearSelection()` inside the panel finds an empty store,
        // returns without notifying, and no watcher fires. The overlay covers the
        // battlefield either way; on the way back out the enemies were still
        // answering to a tap.
        // BEFORE the `onArmoury` delegation, so the host-routed Armoury (main.js)
        // disarms exactly as the panel mounted from here does — but AFTER the gate
        // below, because a click that opens nothing must take nothing.
        //
        // THE GATE IS NOT JUST `enabled`. It reads `!onArmoury && !enabled` because
        // the two routes answer to different rules: the host's `showArmoury`
        // (main.js) does not consult `balance.equipment.enabled` at all, so with a
        // host handler the Armoury OPENS whatever that flag says, and the aim must
        // go down. Only the locally mounted panel is gated — and when it is shut,
        // this button is inert, so the first version of this disarm silently threw
        // away an armed card, a self-target or a raised flask for a click that did
        // nothing at all. That is strictly worse than the bug it was fixing.
        //
        // This subsumes the old `if (!registries.balance.equipment.enabled) return;`
        // that stood after the delegation: that line was only ever reachable with no
        // `onArmoury`, which is exactly the case this guard now catches earlier.
        if (!onArmoury && !registries.balance.equipment.enabled)
        {
            return;
        }
        if (selected || selfArm || selectedFlask != null)
        {
            selected = null;
            selfArm = null;
            selectedFlask = null;
            // Update the combatant stage and its targeting presentation before opening the Armoury.
            renderCombatantStage();
            syncCardSelection();
        }
        markArmourySeen(run);
        syncArmouryNew($('#combat-armoury'), run);
        if (onArmoury)
        {
            return onArmoury();
        }
        const equipView = typeof request === 'string' ? request : '';
        const destination = request && typeof request === 'object' ? request.destination || '' : '';
        const panel = mountEquipment(document.body, {
            registries,
            run,
            meta: {
                settings: { customization: run.customization, ...(equipView ? { equipView } : {}) },
            },
            // The attribute cards state THIS fight's hand: its snapshot, which the
            // synthetic `meta` above cannot resolve (Codex, #1294). A fight from
            // before hand rules has no `combat.handRules` and deals from the legacy
            // Draw / handMax; this fallback shows the run's own rows under the
            // current settings — an approximation for an old save, not a regression.
            handRules: combat.handRules || runHandRules(registries, run, readSettings()),
            destination,
            inCombat: true,
            onEditDeck: onEditDeck
                ? () =>
                {
                    if (
                        !busy && !enemyPlayback && !combat.pendingReaction
                        && !hasCardChoice(combat)
                    )
                    {
                        onEditDeck({
                            inCombat: true,
                            note: UiFullText('combat.deckEdit.deferred'),
                        });
                    }
                }
                : null,
            onSwap: (slotId, setIndex) =>
            {
                let out;
                try
                {
                    out = dispatch(combat, { type: 'swapArmament', slotId, setIndex });
                }
                catch (e)
                {
                    dlog('equip', e.message);
                    return e.message; // the panel shows the refusal in place
                }
                sfx.play('cardPlay');
                panel.redraw();
                render();
                afterDispatch(out.events);
            },
            onEquip: (slotId, setIndex, pieceId) =>
            {
                let out;
                try
                {
                    out = dispatch(combat, { type: 'changeEquipment', slotId, setIndex, pieceId });
                }
                catch (e)
                {
                    dlog('equip', e.message);
                    return e.message;
                }
                render();
                afterDispatch(out.events);
                return '';
            },
        });
    }
    // Owner 2026-10-18: Core has no combat Deck button (deck editing is outside combat only); the D key and quick-nav stay inert.
    if (onEditDeck && !noncombatEditing(run))
    {
        const deck = document.createElement('button');
        deck.className = 'subtle combat-deck-edit';
        deck.textContent = t('deckEditor.open');
        deck.setAttribute('aria-description', UiFullText('combat.deckEdit.deferred'));
        deck.addEventListener('click', () =>
        {
            if (
                editLocked() || busy || enemyPlayback || combat.pendingReaction
                || hasCardChoice(combat)
            )
            {
                return;
            }
            selected = selfArm = null;
            selectedFlask = null;
            clearSelection();
            syncCardSelection();
            onEditDeck({ inCombat: true, note: UiFullText('combat.deckEdit.deferred') });
        });
        combatEl.querySelector('.combat-tools')?.append(deck);
    }
    $('#combat-armoury')?.addEventListener(
        'click',
        (event) => openCombatArmoury(event.currentTarget.dataset.equipView || ''),
    );

    syncEditLock();
    render();
    showPendingDiscard();

    formationMovement = wireFormationMovement($('.field'), {
        readSettings,
        holdConfig: registries.balance.ui.holdConfirm,
        available: () => !busy && !selected && !selfArm && selectedFlask == null,
        plan: cell => formationMovePlan(combat, cell, readSettings()),
        move: cell =>
        {
            if (busy)
            {
                return;
            }
            try
            {
                disp = takeSnapshot();
                const out = dispatch(combat, {
                    type: 'moveCharacter',
                    cell,
                    settings: readSettings(),
                });
                dlog('dispatch', `moveCharacter ${cell}`, { events: out.events.length });
                setBusy(true);
                afterDispatch(out.events);
            }
            catch (error)
            {
                disp = null;
                setBusy(false);
                dlog('rejected', 'moveCharacter', error.message);
                render();
            }
        },
    });

    function releaseCombatMount()
    {
        ReleaseFaceCostCombat(combat);
        if (autoCombatTimer !== null)
        {
            clearTimeout(autoCombatTimer);
        }
        autoCombatTimer = null;
        document.removeEventListener('pointerdown', pauseAutoCombat, true);
        document.removeEventListener('keydown', pauseAutoCombat, true);
        playback.Dispose();
        ClearRecipientEffects(fxCtx.layer);
        reactionShell?.dismiss();
        releaseRangeAction();
        handStrip.teardown();
        endTurnBeat?.();
        endTurnBeat = null; // its window keydown door would otherwise outlive the detached button
        stageFor(combatEl.querySelector('.player-zone'))?.dispose?.();
        for (const record of enemyFrames.values())
        {
            stageFor(record.box)?.dispose?.();
        }
        enemyFrames.clear();
        removeEventListener('keydown', keyHandler);
        targetHud.release();
        battlefieldStage.release();
        formationMovement?.release();
        combatLayout.release();
        closeCombatFullLog(combatToolsState);
        combatTools.release();
        debugButton.release();
        releaseConsoleSnapshot();
        reactionNote.clear();
        aimObserver?.disconnect();
        releaseSelectionWatch();
        expansionChoiceShell?.close?.();
        expansionChoiceShell = null;
        clearCardFeedback();
        window.removeEventListener(OVERLAY_CLOSED_EVENT, repaintAutoSwitch);
        window.removeEventListener(SETTINGS_SETTLED_EVENT, repaintAutoSwitch);
        document.removeEventListener(ART_REDRAW_EVENT, redrawArt);
    }
    ObserveCombatMount(app, combatEl, {
        onVeilChange: () => syncHandPager([...combatEl.querySelectorAll('.hand .card')]),
        onDetach: releaseCombatMount,
    });

    // THE ART ARRIVED AFTER A FAILED LOAD (step 5, ART_REDRAW_EVENT): a sprite
    // whose image failed was replaced by its placeholder (enemySprite), which
    // nothing can re-point. Forget the cached figures and draw the board again
    // from this combat's own state: no roll, no turn change, only the art.
    const ART_REDRAW_RETRY_MS = 250;
    function redrawArt()
    {
        if (!isCurrentMount())
        {
            document.removeEventListener(ART_REDRAW_EVENT, redrawArt);
            return;
        }
        // Never mid-animation: an enemy turn or a resolving card owns the boxes
        // until it ends (review of #1471).
        if (busy)
        {
            setTimeout(redrawArt, ART_REDRAW_RETRY_MS);
            return;
        }
        // The focus a keyboard or controller player had on a combatant (its frame,
        // or an enemy's name) is put back on the same combatant once it is redrawn.
        const active = document.activeElement;
        const holder = combatEl.contains(active) ? active.closest?.('[data-eid]') : null;
        const kept = holder
            ? { eid: holder.dataset.eid, name: !!active.closest('.nm-inspect') }
            : null;
        for (const record of enemyFrames.values())
        {
            stageFor(record.box)?.dispose?.();
            record.box.remove();
        }
        enemyFrames.clear();
        playerArtKey = null;
        render();
        if (kept)
        {
            const frame = combatEl.querySelector(`[data-eid="${CSS.escape(kept.eid)}"]`);
            const target = (kept.name && frame?.querySelector('.nm-inspect')) || frame;
            target?.focus?.({ preventScroll: true });
        }
        combatEl.dataset.artRedrawn = String(Number(combatEl.dataset.artRedrawn || 0) + 1);
    }
    document.addEventListener(ART_REDRAW_EVENT, redrawArt);

    // Keep the target glow in sync with focus/hover: the field's class attributes
    // change as the cursor (gp-focus) or pointer (hover-target) moves; a full
    // render() also re-applies it. Observing attributes only (childList untouched)
    // avoids feedback from our own inserted silhouette node.
    const field = $('.field');
    let aimObserver = null;
    if (field && typeof MutationObserver !== 'undefined')
    {
        const aimObs = new MutationObserver(() =>
        {
            if (aimScheduled)
            {
                return;
            }
            aimScheduled = true;
            setTimeout(() =>
            {
                aimScheduled = false;
                if (combatEl.isConnected)
                {
                    syncArmedTarget();
                    refreshAim();
                }
            }, 0);
        });
        aimObs.observe(field, { attributes: true, attributeFilter: ['class'], subtree: true });
        aimObserver = aimObs;
    }
    focusHandDefault();

    // Combat-start events (relic triggers, opening draw) get a quick pass too.
    // The visual pass is relic triggers only. A FRESH fight (`opening`, set by
    // the caller that created it) also sounds its setup — the opening draw,
    // any shuffle and the first turn's stinger — once, beat by beat. A restored
    // fight carries its whole saved history in eventLog, so it plays none of it.
    if (opening)
    {
        playEventCues(combat.eventLog);
    }
    animateEvents(combat.eventLog.filter((e) => e.type === 'relicTriggered'), fxCtx, () =>
    {});

    // First-run guided callouts (SPEC §9 M4) — once per player, over a live board.
    if (showTutorial)
    {
        mountTutorial(app, {
            onDone: () => onTutorialDone && onTutorialDone(),
            oneTapPlay: (readSettings ? readSettings() : meta.settings || {}).oneTapPlay === true,
        });
    }
    showPendingDiscard();
}
import {
    equipmentAnimationForLoadout,
    combatEquipmentAnimationForLoadout,
    animationTiming,
} from '../../model/equipmentAnimation.js';
