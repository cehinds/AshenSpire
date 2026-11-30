// The live combat sandbox: a real combat against one enemy with the edited card in the opening
// hand, its player and enemy panels, the playable hand and the log.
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
// Status names the panels show in place of their ids.
const STATUS_NAMES = Object.freeze({
    barrier: 'Bonus Poise',
    ward: 'Ward',
});

export function InitSandboxEnemies()
{
    const select = document.getElementById('sandbox-enemy');
    select.innerHTML = '';
    for (const enemy of registries.enemies.all())
    {
        const option = document.createElement('option');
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
        type: 'setReactions',
        enabled: false,
    });
    return combat;
}

export function StartSandboxCombat()
{
    const classId = document.getElementById('sandbox-class').value || DEFAULT_CLASS_ID;
    const enemyId = document.getElementById('sandbox-enemy').value || DEFAULT_ENEMY_ID;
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
            `Combat started: ${classId} vs ${enemyName}. `
            + `Injected "${activeCard?.name || 'none'}" into opening hand.`,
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
    return Object.hasOwn(STATUS_NAMES, key)
        ? STATUS_NAMES[key]
        : key;
}

function formatStatuses(actor)
{
    const shown = Object.entries(actor?.statuses || {})
        .map(([key, value]) => [key, statusStacks(value)])
        .filter(([, stacks]) => stacks > 0)
        .map(([key, stacks]) => `${statusName(key)} ${stacks}`)
        .join(', ');
    return shown || 'None';
}

function wardHtml(wardHp)
{
    return wardHp > 0
        ? ` <span class="sandbox-ward-hp">+${wardHp} Ward</span>`
        : '';
}

function poiseBonusHtml(bonus)
{
    return bonus > 0
        ? ` <span class="sandbox-poise-bonus">(+${bonus} Bonus)</span>`
        : '';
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
    return `
    <h4>Player (${EscapeHtml(state.sandbox.classId)})</h4>
    <div class="stat-line">
      <span>HP: <strong>${player.hp}/${player.maxHp}</strong>${wardHtml(wardHp)}</span>
      <span>Block: <strong>${player.block || 0}</strong></span>
      <span>Poise: <strong>${poiseText}</strong>${poiseBonusHtml(bonus)}</span>
      <span>SP: <strong>${player.stamina ?? player.energy ?? 0}</strong></span>
      <span>MP: <strong>${player.mana ?? 0}</strong></span>
    </div>
    <div class="studio-muted">Statuses: ${EscapeHtml(formatStatuses(player))}</div>
  `;
}

function enemyPoiseText(enemy)
{
    const current = enemy.persistentPoise?.value ?? enemy.poiseMeter?.current ?? 0;
    const max = enemy.persistentPoise?.max ?? enemy.poiseMeter?.max ?? 0;
    return `${current}/${max}`;
}

function enemyPanelHtml(combat, enemy)
{
    if (!enemy)
    {
        return '<div class="studio-muted">No enemies remaining.</div>';
    }
    const wardHp = FixCoreStackPoolPoints(
        combat,
        enemy,
        WARD_STATUS_ID,
    );
    const bonus = enemy.persistentPoise?.barrierBonus || 0;
    const defeated = enemy.hp <= 0
        ? '(DEFEATED)'
        : '';
    return `
    <h4>${EscapeHtml(enemy.name || enemy.enemyId)} ${defeated}</h4>
    <div class="stat-line">
      <span>HP: <strong>${enemy.hp}/${enemy.maxHp}</strong>${wardHtml(wardHp)}</span>
      <span>Block: <strong>${enemy.block || 0}</strong></span>
      <span>Poise: <strong>${enemyPoiseText(enemy)}</strong>${poiseBonusHtml(bonus)}</span>
    </div>
    <div class="studio-muted">Statuses: ${EscapeHtml(formatStatuses(enemy))}</div>
  `;
}

function costLabelFor(combat, instanceId)
{
    let costLabel = 'Play';
    try
    {
        const costs = cardPlayCosts(combat, instanceId);
        const parts = [];
        if (costs.stamina)
        {
            parts.push(`${costs.stamina} SP`);
        }
        if (costs.mana)
        {
            parts.push(`${costs.mana} MP`);
        }
        costLabel = parts.length
            ? `Play (${parts.join(' · ')})`
            : 'Play (Free)';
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

function playedText(combat, def, enemy, targetId)
{
    if (!targetId)
    {
        return `Played ${def.name}`;
    }
    const targetName = targetId === combat.player.id
        ? 'Player'
        : (enemy?.name || targetId);
    return `Played ${def.name} → ${targetName}`;
}

function playHandCard(combat, instance, def, enemy)
{
    try
    {
        const needsTarget = needsTargetFor(combat, instance.instanceId);
        const targetId = needsTarget
            ? targetIdFor(combat, def)
            : null;
        const aimed = needsTarget && targetId;
        const intent = {
            type: 'playCard',
            cardInstanceId: instance.instanceId,
            ...(aimed
                ? { targetId }
                : {}),
        };
        const result = dispatch(combat, intent);
        if (result && result.error)
        {
            state.sandbox.log.unshift(`Cannot play ${def.name}: ${result.error}`);
        }
        else
        {
            state.sandbox.log.unshift(playedText(
                combat,
                def,
                enemy,
                aimed
                    ? targetId
                    : null,
            ));
        }
    }
    catch (error)
    {
        state.sandbox.log.unshift(`Play error: ${error.message}`);
    }
    RenderSandbox();
}

function handCardFoot(instance, def, costLabel)
{
    const foot = document.createElement('div');
    foot.className = 'studio-card-meta';
    const name = instance.instanceId === TEST_CARD_INSTANCE_ID
        ? '★ Edited Card'
        : EscapeHtml(def.name);
    foot.innerHTML = `<div class="studio-card-meta-row"><span>${name}</span>`
        + `<span class="cp-chip">${EscapeHtml(costLabel)}</span></div>`;
    return foot;
}

function handCard(combat, instance, def, enemy)
{
    const wrap = document.createElement('div');
    const custom = instance.instanceId === TEST_CARD_INSTANCE_ID
        ? ' is-custom'
        : '';
    wrap.className = 'sandbox-hand-card' + custom;
    const stage = document.createElement('div');
    stage.className = 'studio-card-stage';
    RenderCardWithLayers(def, stage);
    wrap.appendChild(stage);
    wrap.appendChild(handCardFoot(instance, def, costLabelFor(combat, instance.instanceId)));
    wrap.addEventListener('click', () => playHandCard(combat, instance, def, enemy));
    return wrap;
}

function renderHand(combat, enemy)
{
    const handElement = document.getElementById('sandbox-hand');
    handElement.innerHTML = '';
    for (const instance of combat.piles.hand)
    {
        const def = studioRegistries.cards.get(instance.cardId);
        if (def)
        {
            handElement.appendChild(handCard(combat, instance, def, enemy));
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
    const turnInfo =
        `Turn ${combat.turn} · Phase: ${combat.phase} · Config: ${state.abSlots.activeLabel}`;
    document.getElementById('sandbox-turn-info').textContent = turnInfo;
    document.getElementById('sandbox-player-panel').innerHTML = playerPanelHtml(combat, player);
    document.getElementById('sandbox-enemy-panel').innerHTML = enemyPanelHtml(combat, enemy);
    renderHand(combat, enemy);
    document.getElementById('sandbox-log').innerHTML = log
        .slice(0, LOG_LIMIT)
        .map((line) => `<div>${EscapeHtml(line)}</div>`)
        .join('');
}
