// The live combat sandbox: one real fight with the edited card first in the opening hand.
import { createRunState } from '../../../src/model/state.js';
import { createRng } from '../../../src/engine/rng.js';
import { createRunCombat } from '../../../src/engine/runCombat.js';
import {
    cardPlayCosts,
    dispatch,
    previewCard,
} from '../../../src/engine/combat.js';
import { FixCoreStackPoolPoints, WARD_STATUS_ID } from '../../../src/model/fixCoreMechanics.js';
import { LookUpPath } from '../../../src/model/valuePath.js';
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
import { StudioText, StudioTextAreas } from '../studioText.js';
import { ReferenceFight } from './chargedCosts.js';

const DEFAULT_CLASS_ID = ReferenceFight.defaultClassId;
const DEFAULT_ENEMY_ID = ReferenceFight.enemyId;
const SANDBOX_SEED = ReferenceFight.seed;
const TEST_CARD_INSTANCE_ID = 'studio-test-card';
const LOG_LIMIT = 20;
const SELF_TARGETS = new Set([
    'self',
    'ally',
    'allAllies',
]);
const STATUS_NAMES_TEXT = 'sandboxTab.panels.statusNames';
const NOTE_KEY = '$note';
const SandboxId = Object.freeze({
    classPicker: 'sandbox-class',
    enemyPicker: 'sandbox-enemy',
    turnInfo: 'sandbox-turn-info',
    playerPanel: 'sandbox-player-panel',
    enemyPanel: 'sandbox-enemy-panel',
    hand: 'sandbox-hand',
    log: 'sandbox-log',
});
const SandboxClass = Object.freeze({
    handCard: 'sandbox-hand-card',
    customCard: ' is-custom',
    cardStage: 'studio-card-stage',
    cardMeta: 'studio-card-meta',
});
const IntentType = Object.freeze({
    setReactions: 'setReactions',
    playCard: 'playCard',
});
const OPTION_TAG = 'option';
const DIV_TAG = 'div';
const CLICK_EVENT = 'click';

export function InitSandboxEnemies()
{
    const select = document.getElementById(SandboxId.enemyPicker);
    select.innerHTML = '';
    for (const enemy of registries.enemies.all())
    {
        const option = document.createElement(OPTION_TAG);
        option.value = enemy.id;
        option.textContent = enemy.name || enemy.id;
        select.appendChild(option);
    }
    if (registries.enemies.has(DEFAULT_ENEMY_ID))
    {
        select.value = DEFAULT_ENEMY_ID;
    }
}

// The run's deck: the active deck list, else the class's deck, when it holds known cards.
function applySandboxDeck(run, classId)
{
    const decks = state.customDecks || [];
    const activeDeck = decks.find((deck) => deck.isActiveDeckList)
        || decks.find((deck) => deck.assignedClassId === classId);
    if (!activeDeck || !activeDeck.cardIds.length)
    {
        return;
    }
    const deckCards = activeDeck.cardIds
        .map((id) => state.cards.find((card) => card.id === id))
        .filter(Boolean);
    if (deckCards.length)
    {
        run.deck = deckCards.map((card, idx) => ({
            instanceId: `deck-${idx}`,
            cardId: LiveCardIdFor(card),
            upgraded: false,
        }));
    }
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

export function StartSandboxCombat()
{
    const classId = document.getElementById(SandboxId.classPicker).value || DEFAULT_CLASS_ID;
    const enemyId = document.getElementById(SandboxId.enemyPicker).value || DEFAULT_ENEMY_ID;
    const activeCard = state.cards.find((card) => card.id === state.selectedCardId)
        || state.cards[0];
    const liveId = activeCard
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
        log: [
            StudioText('sandboxTab.log.started', {
                classId,
                enemy: enemyName,
                card: activeCard?.name || StudioText('sandboxTab.log.noCard'),
            }),
        ],
    };
    RenderSandbox();
}

function statusStacks(value)
{
    return typeof value === 'number'
        ? value
        : (value?.stacks ?? 0);
}

function statusName(key)
{
    const names = LookUpPath(StudioTextAreas(), STATUS_NAMES_TEXT).value;
    // Only the group's own names count, never its note or anything inherited.
    if (key === NOTE_KEY || !names || !Object.hasOwn(names, key))
    {
        return key;
    }
    return typeof names[key] === 'string'
        ? names[key]
        : key;
}

function formatStatuses(actor)
{
    const shown = Object.entries(actor?.statuses || {})
        .map(([key, value]) => [key, statusStacks(value)])
        .filter(([, stacks]) => stacks > 0)
        .map(([key, stacks]) => StudioText('sandboxTab.panels.statusEntry', {
            name: statusName(key),
            stacks,
        }))
        .join(StudioText('sandboxTab.panels.statusSeparator'));
    return shown || StudioText('sandboxTab.panels.noStatuses');
}

function wardHtml(wardHp)
{
    const ward = StudioText('sandboxTab.panels.ward', { ward: wardHp });
    return wardHp > 0
        ? ` <span class="sandbox-ward-hp">${ward}</span>`
        : '';
}

function poiseBonusHtml(bonus)
{
    const bonusText = StudioText('sandboxTab.panels.poiseBonus', { bonus });
    return bonus > 0
        ? ` <span class="sandbox-poise-bonus">${bonusText}</span>`
        : '';
}

// One stat of a panel: its label, the value in bold and any tag after it.
function statHtml(
    labelKey,
    value,
    tagHtml = '',
)
{
    return `<span>${StudioText(labelKey)} <strong>${value}</strong>${tagHtml}</span>`;
}

function statusesHtml(actor)
{
    const list = EscapeHtml(formatStatuses(actor));
    return `<div class="studio-muted">${StudioText('sandboxTab.panels.statuses', { list })}</div>`;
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
    const heading = StudioText('sandboxTab.panels.player', {
        classId: EscapeHtml(state.sandbox.classId),
    });
    const hp = statHtml(
        'sandboxTab.panels.hp',
        `${player.hp}/${player.maxHp}`,
        wardHtml(wardHp),
    );
    const poiseStat = statHtml(
        'sandboxTab.panels.poise',
        poiseText,
        poiseBonusHtml(bonus),
    );
    const stamina = player.stamina ?? player.energy ?? 0;
    return `
    <h4>${heading}</h4>
    <div class="stat-line">
      ${hp}
      ${statHtml('sandboxTab.panels.block', player.block || 0)}
      ${poiseStat}
      ${statHtml('sandboxTab.panels.stamina', stamina)}
      ${statHtml('sandboxTab.panels.mana', player.mana ?? 0)}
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
        return `<div class="studio-muted">${StudioText('sandboxTab.panels.noEnemies')}</div>`;
    }
    const wardHp = FixCoreStackPoolPoints(
        combat,
        enemy,
        WARD_STATUS_ID,
    );
    const bonus = enemy.persistentPoise?.barrierBonus || 0;
    const defeated = enemy.hp <= 0
        ? StudioText('sandboxTab.panels.defeated')
        : '';
    const hp = statHtml(
        'sandboxTab.panels.hp',
        `${enemy.hp}/${enemy.maxHp}`,
        wardHtml(wardHp),
    );
    const poiseStat = statHtml(
        'sandboxTab.panels.poise',
        enemyPoiseText(enemy),
        poiseBonusHtml(bonus),
    );
    return `
    <h4>${EscapeHtml(enemy.name || enemy.enemyId)} ${defeated}</h4>
    <div class="stat-line">
      ${hp}
      ${statHtml('sandboxTab.panels.block', enemy.block || 0)}
      ${poiseStat}
    </div>
    ${statusesHtml(enemy)}
  `;
}

function costLabelFor(combat, instanceId)
{
    let costLabel = StudioText('sandboxTab.hand.play');
    try
    {
        const costs = cardPlayCosts(combat, instanceId);
        const parts = [];
        if (costs.stamina)
        {
            parts.push(StudioText('sandboxTab.hand.staminaCost', { cost: costs.stamina }));
        }
        if (costs.mana)
        {
            parts.push(StudioText('sandboxTab.hand.manaCost', { cost: costs.mana }));
        }
        const separator = StudioText('sandboxTab.hand.costSeparator');
        costLabel = parts.length
            ? StudioText('sandboxTab.hand.playCosts', { costs: parts.join(separator) })
            : StudioText('sandboxTab.hand.playFree');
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
        return StudioText('sandboxTab.log.played', { card: def.name });
    }
    const targetName = targetId === combat.player.id
        ? StudioText('sandboxTab.log.playerTarget')
        : (enemy?.name || targetId);
    return StudioText('sandboxTab.log.playedAt', {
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
        return StudioText('sandboxTab.log.cannotPlay', {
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
        line = StudioText('sandboxTab.log.playError', {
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
        ? StudioText('sandboxTab.hand.editedCard')
        : EscapeHtml(def.name);
    foot.innerHTML = `<div class="studio-card-meta-row"><span>${name}</span>`
        + `<span class="cp-chip">${EscapeHtml(costLabel)}</span></div>`;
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
    const turnInfo = StudioText('sandboxTab.log.turnInfo', {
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
