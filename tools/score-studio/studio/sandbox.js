// The live combat sandbox: one real fight with the edited card first in the opening hand.
import sandboxConfig from './sandbox.json' with { type: 'json' };
import logKeys from './sandboxLog.json' with { type: 'json' };
import { createRunState } from '../../../src/model/state.js';
import { createRng } from '../../../src/engine/rng.js';
import { createRunCombat } from '../../../src/engine/runCombat.js';
import {
    cardPlayCosts,
    dispatch,
    previewCard,
} from '../../../src/engine/combat.js';
import { FixCoreStackPoolPoints, WARD_STATUS_ID } from '../../../src/model/fixCoreMechanics.js';
import { state } from './studioState.js';
import {
    Clone,
    EscapeHtml,
    registries,
    studioRegistries,
    UNLOCK_META,
} from './studioCore.js';
import { GetCardTarget, LiveCardIdFor } from './cardModel.js';
import { RenderCardWithLayers } from './cardFace.js';
import { StudioText } from '../studioText.js';
import { StatusDisplayName } from './statusLabels.js';
import { ReferenceFight } from './chargedCosts.js';
import { resolveStudioDeck } from '../deckCatalog.js';
import { DomEvent } from './kit/dom.js';
import { StudioSettings } from './kit/studioConfig.js';
import {
    Notify,
    TextGroup,
} from './kit/text.js';
import { FillSelect } from './kit/optionList.js';

const DEFAULT_CLASS_ID = ReferenceFight.defaultClassId;
const DEFAULT_ENEMY_ID = ReferenceFight.enemyId;
const SANDBOX_SEED = StudioSettings.sandbox.seed;
const TEST_CARD_INSTANCE_ID = sandboxConfig.testCardInstanceId;
const DECK_INSTANCE_PREFIX = sandboxConfig.deckInstancePrefix;
const LOG_LIMIT = StudioSettings.limits.sandboxLogLines;
const NUMBER_TYPE = sandboxConfig.numberType;
const SELF_TARGETS = new Set(sandboxConfig.selfTargets);
const SandboxId = Object.freeze(sandboxConfig.ids);
const SandboxClass = Object.freeze(sandboxConfig.classes);
const IntentType = Object.freeze(sandboxConfig.intents);
const DIV_TAG = sandboxConfig.tags.div;
const CLICK_EVENT = DomEvent.Click;
const panelText = TextGroup(sandboxConfig.textGroups.panels);
const handText = TextGroup(sandboxConfig.textGroups.hand);
const logText = TextGroup(sandboxConfig.textGroups.log);

export function InitSandboxEnemies()
{
    const select = document.getElementById(SandboxId.enemyPicker);
    const options = registries.enemies.all().map((enemy) => [
        enemy.id,
        enemy.name || enemy.id,
    ]);
    FillSelect(
        select,
        options,
        {
            selected: registries.enemies.has(DEFAULT_ENEMY_ID)
                ? DEFAULT_ENEMY_ID
                : undefined,
        },
    );
}

// The deck a Test deck run keeps for Reset and Apply, until another is chosen.
let pinnedDeckId = null;

// The deck's cards the Studio holds; unknown ids drop out.
function deckCardsOf(deck)
{
    return (deck?.cardIds || [])
        .map((id) => state.cards.find((card) => card.id === id))
        .filter(Boolean);
}

// The run's deck: the chosen deck, else the active deck list, else the class's deck,
// when it holds known cards. Unsaved edits count: the decks are read from the Studio state.
function applySandboxDeck(run, classId)
{
    const decks = state.customDecks || [];
    const pinned = pinnedDeckId
        ? resolveStudioDeck(state, pinnedDeckId)
        : null;
    const activeDeck = pinned
        || decks.find((deck) => deck.isActiveDeckList)
        || decks.find((deck) => deck.assignedClassId === classId);
    const deckCards = deckCardsOf(activeDeck);
    if (deckCards.length)
    {
        run.deck = deckCards.map((card, idx) => ({
            instanceId: `${DECK_INSTANCE_PREFIX}${idx}`,
            cardId: LiveCardIdFor(card),
            upgraded: false,
        }));
    }
}

// A Test deck run needs playable cards; an empty deck would quietly test the starter deck.
function refuseEmptyPinnedDeck(deckId)
{
    const deck = resolveStudioDeck(state, deckId);
    if (deckCardsOf(deck).length)
    {
        return false;
    }
    Notify(logKeys.emptyDeck, { deck: deck?.name || deckId });
    return true;
}

// The player can play the edited card on Turn 1, at its real resolved play costs.
function topUpForTestCard(combat, activeCard)
{
    let costs = {
        stamina: activeCard.staminaCost || 0,
        mana: activeCard.manaCost || 0,
        energy: activeCard.cost || 0,
    };
    try
    {
        costs = cardPlayCosts(combat, TEST_CARD_INSTANCE_ID);
    }
    catch
    {
        // Fall back to the authored costs.
    }
    const player = combat.player;
    if ((costs.stamina || 0) > (player.stamina ?? 0))
    {
        player.stamina = costs.stamina;
    }
    if ((costs.mana || 0) > (player.mana ?? 0))
    {
        player.mana = costs.mana;
    }
    if ((costs.energy || 0) > (player.energy ?? 0))
    {
        player.energy = costs.energy;
    }
}

// The picker follows the deck's class, when it offers that class.
function pickDeckClass(deckId)
{
    const classId = resolveStudioDeck(state, deckId)?.assignedClassId;
    const picker = document.getElementById(SandboxId.classPicker);
    const offered = [...picker.options].some(option => option.value === classId);
    if (offered)
    {
        picker.value = classId;
    }
}

function createSandboxCombat(classId, enemyId)
{
    const run = createRunState({
        registries: studioRegistries,
        classId,
        seed: SANDBOX_SEED,
        profileMeta: UNLOCK_META,
    });
    applySandboxDeck(run, classId);
    const combat = createRunCombat({
        registries: studioRegistries,
        run,
        rng: createRng(SANDBOX_SEED),
        enemyIds: [enemyId],
    });
    dispatch(combat, {
        type: IntentType.setReactions,
        enabled: false,
    });
    return combat;
}

/** Forgets a Test deck, so the next fight tests the edited card again. */
export function ClearSandboxDeck()
{
    pinnedDeckId = null;
}

/**
 * Starts the sandbox fight. With options.deckId the player's deck is that Studio deck (and its
 * class, when the picker offers it) and the edited card is not added to the hand.
 */
export function StartSandboxCombat(options = {})
{
    if (options.deckId && refuseEmptyPinnedDeck(options.deckId))
    {
        return;
    }
    if (options.deckId)
    {
        pinnedDeckId = options.deckId;
        pickDeckClass(options.deckId);
    }
    const classId = document.getElementById(SandboxId.classPicker).value || DEFAULT_CLASS_ID;
    const enemyId = document.getElementById(SandboxId.enemyPicker).value || DEFAULT_ENEMY_ID;
    const activeCard = state.cards.find((card) => card.id === state.selectedCardId)
        || state.cards[0];
    const testsCard = Boolean(activeCard) && !pinnedDeckId;
    const liveId = testsCard
        ? LiveCardIdFor(activeCard)
        : null;
    const combat = createSandboxCombat(classId, enemyId);
    if (activeCard && liveId)
    {
        combat.piles.hand.unshift({
            instanceId: TEST_CARD_INSTANCE_ID,
            cardId: liveId,
            upgraded: false,
        });
        topUpForTestCard(combat, activeCard);
    }
    const enemyName = registries.enemies.get(enemyId)?.name || enemyId;
    state.sandbox = {
        combat,
        classId,
        enemyId,
        appliedScoring: Clone(state.scoring),
        customCardId: liveId,
        log: [startLogLine(classId, enemyName, activeCard)],
    };
    RenderSandbox();
}

function startLogLine(classId, enemyName, activeCard)
{
    if (pinnedDeckId)
    {
        return StudioText(logKeys.startedDeck, {
            classId,
            enemy: enemyName,
            deck: resolveStudioDeck(state, pinnedDeckId)?.name,
        });
    }
    return StudioText(logKeys.started, {
        classId,
        enemy: enemyName,
        card: activeCard?.name || StudioText(logKeys.noCard),
    });
}

function statusStacks(value)
{
    return typeof value === NUMBER_TYPE
        ? value
        : (value?.stacks ?? 0);
}

function statusName(key)
{
    return StatusDisplayName(key);
}

function formatStatuses(actor)
{
    const shown = Object.entries(actor?.statuses || {})
        .map(([key, value]) => [key, statusStacks(value)])
        .filter(([, stacks]) => stacks > 0)
        .map(([key, stacks]) => panelText.statusEntry({
            name: statusName(key),
            stacks,
        }))
        .join(panelText.statusSeparator());
    return shown || panelText.noStatuses();
}

function wardHtml(wardHp)
{
    const ward = panelText.ward({ ward: wardHp });
    return wardHp > 0
        ? ` <span class="${SandboxClass.wardHp}">${ward}</span>`
        : '';
}

function poiseBonusHtml(bonus)
{
    const bonusText = panelText.poiseBonus({ bonus });
    return bonus > 0
        ? ` <span class="${SandboxClass.poiseBonus}">${bonusText}</span>`
        : '';
}

// One stat of a panel: its label, the value in bold and any tag after it.
function statHtml(
    labelEntry,
    value,
    tagHtml = '',
)
{
    return `<span>${labelEntry()} <strong>${value}</strong>${tagHtml}</span>`;
}

function statusesHtml(actor)
{
    const list = EscapeHtml(formatStatuses(actor));
    return `<div class="${SandboxClass.muted}">${panelText.statuses({ list })}</div>`;
}

function playerPanelHtml(combat, player)
{
    const wardHp = FixCoreStackPoolPoints(
        combat,
        player,
        WARD_STATUS_ID,
    );
    const poise = player.persistentPoise;
    const bonus = poise?.barrierBonus || 0;
    const poiseText = `${poise?.value ?? 0}/${poise?.max ?? 0}`;
    const heading = panelText.player({
        classId: EscapeHtml(state.sandbox.classId),
    });
    const hp = statHtml(
        panelText.hp,
        `${player.hp}/${player.maxHp}`,
        wardHtml(wardHp),
    );
    const poiseStat = statHtml(
        panelText.poise,
        poiseText,
        poiseBonusHtml(bonus),
    );
    const stamina = player.stamina ?? player.energy ?? 0;
    return `
    <h4>${heading}</h4>
    <div class="${SandboxClass.statLine}">
      ${hp}
      ${statHtml(panelText.block, player.block || 0)}
      ${poiseStat}
      ${statHtml(panelText.stamina, stamina)}
      ${statHtml(panelText.mana, player.mana ?? 0)}
    </div>
    ${statusesHtml(player)}
  `;
}

function enemyPoiseText(enemy)
{
    const persistent = enemy.persistentPoise;
    const meter = enemy.poiseMeter;
    const current = persistent?.value ?? meter?.current ?? 0;
    const max = persistent?.max ?? meter?.max ?? 0;
    return `${current}/${max}`;
}

function enemyPanelHtml(combat, enemy)
{
    if (!enemy)
    {
        return `<div class="${SandboxClass.muted}">${panelText.noEnemies()}</div>`;
    }
    const wardHp = FixCoreStackPoolPoints(
        combat,
        enemy,
        WARD_STATUS_ID,
    );
    const bonus = enemy.persistentPoise?.barrierBonus || 0;
    const defeated = enemy.hp <= 0
        ? panelText.defeated()
        : '';
    const hp = statHtml(
        panelText.hp,
        `${enemy.hp}/${enemy.maxHp}`,
        wardHtml(wardHp),
    );
    const poiseStat = statHtml(
        panelText.poise,
        enemyPoiseText(enemy),
        poiseBonusHtml(bonus),
    );
    return `
    <h4>${EscapeHtml(enemy.name || enemy.enemyId)} ${defeated}</h4>
    <div class="${SandboxClass.statLine}">
      ${hp}
      ${statHtml(panelText.block, enemy.block || 0)}
      ${poiseStat}
    </div>
    ${statusesHtml(enemy)}
  `;
}

function costLabelFor(combat, instanceId)
{
    let costLabel = handText.play();
    try
    {
        const costs = cardPlayCosts(combat, instanceId);
        const parts = [];
        if (costs.stamina)
        {
            parts.push(handText.staminaCost({ cost: costs.stamina }));
        }
        if (costs.mana)
        {
            parts.push(handText.manaCost({ cost: costs.mana }));
        }
        const separator = handText.costSeparator();
        costLabel = parts.length
            ? handText.playCosts({ costs: parts.join(separator) })
            : handText.playFree();
    }
    catch
    {
        // Keep the plain label.
    }
    return costLabel;
}

function needsTargetFor(combat, instanceId)
{
    try
    {
        return Boolean(previewCard(combat, instanceId)?.needsTarget);
    }
    catch
    {
        return false;
    }
}

function targetIdFor(combat, def)
{
    return SELF_TARGETS.has(GetCardTarget(def))
        ? combat.player.id
        : (combat.enemies.find((enemy) => enemy.hp > 0)?.id || null);
}

function playedText(
    combat,
    def,
    enemy,
    targetId,
)
{
    if (!targetId)
    {
        return logText.played({ card: def.name });
    }
    const targetName = targetId === combat.player.id
        ? logText.playerTarget()
        : (enemy?.name || targetId);
    return logText.playedAt({
        card: def.name,
        target: targetName,
    });
}

// The log line for one play: what was played and at whom, or why it could not be.
function playLogLine(
    combat,
    instance,
    def,
    enemy,
)
{
    const needsTarget = needsTargetFor(combat, instance.instanceId);
    const targetId = needsTarget
        ? targetIdFor(combat, def)
        : null;
    const aimed = needsTarget && targetId;
    const intent = {
        type: IntentType.playCard,
        cardInstanceId: instance.instanceId,
        ...(aimed
            ? { targetId }
            : {}),
    };
    const result = dispatch(combat, intent);
    if (result && result.error)
    {
        return logText.cannotPlay({
            card: def.name,
            error: result.error,
        });
    }
    return playedText(
        combat,
        def,
        enemy,
        aimed
            ? targetId
            : null,
    );
}

function playHandCard(
    combat,
    instance,
    def,
    enemy,
)
{
    let line;
    try
    {
        line = playLogLine(
            combat,
            instance,
            def,
            enemy,
        );
    }
    catch (error)
    {
        line = logText.playError({
            message: error.message,
        });
    }
    state.sandbox.log.unshift(line);
    RenderSandbox();
}

function handCardFoot(
    instance,
    def,
    costLabel,
)
{
    const foot = document.createElement(DIV_TAG);
    foot.className = SandboxClass.cardMeta;
    const name = instance.instanceId === TEST_CARD_INSTANCE_ID
        ? handText.editedCard()
        : EscapeHtml(def.name);
    foot.innerHTML = `<div class="${SandboxClass.cardMetaRow}"><span>${name}</span>`
        + `<span class="${SandboxClass.cpChip}">${EscapeHtml(costLabel)}</span></div>`;
    return foot;
}

function handCard(
    combat,
    instance,
    def,
    enemy,
)
{
    const wrap = document.createElement(DIV_TAG);
    const custom = instance.instanceId === TEST_CARD_INSTANCE_ID
        ? SandboxClass.customCard
        : '';
    wrap.className = SandboxClass.handCard + custom;
    const stage = document.createElement(DIV_TAG);
    stage.className = SandboxClass.cardStage;
    RenderCardWithLayers(def, stage);
    wrap.appendChild(stage);
    wrap.appendChild(handCardFoot(
        instance,
        def,
        costLabelFor(combat, instance.instanceId),
    ));
    wrap.addEventListener(CLICK_EVENT, () =>
        playHandCard(
            combat,
            instance,
            def,
            enemy,
        ));
    return wrap;
}

function renderHand(combat, enemy)
{
    const handElement = document.getElementById(SandboxId.hand);
    handElement.innerHTML = '';
    for (const instance of combat.piles.hand)
    {
        const def = studioRegistries.cards.get(instance.cardId);
        if (def)
        {
            handElement.appendChild(handCard(
                combat,
                instance,
                def,
                enemy,
            ));
        }
    }
}

export function RenderSandbox()
{
    const { combat, log } = state.sandbox;
    if (!combat)
    {
        return;
    }
    const player = combat.player;
    const enemy = combat.enemies[0];
    const turnInfo = logText.turnInfo({
        turn: combat.turn,
        phase: combat.phase,
        config: state.abSlots.activeLabel,
    });
    document.getElementById(SandboxId.turnInfo).textContent = turnInfo;
    document.getElementById(SandboxId.playerPanel).innerHTML = playerPanelHtml(combat, player);
    document.getElementById(SandboxId.enemyPanel).innerHTML = enemyPanelHtml(combat, enemy);
    renderHand(combat, enemy);
    document.getElementById(SandboxId.log).innerHTML = log
        .slice(0, LOG_LIMIT)
        .map((line) => `<div>${EscapeHtml(line)}</div>`)
        .join('');
}
