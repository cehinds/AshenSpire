// Pure state and inline fightSetup builder for Playtest's merged Sandbox scenario customizer.
// Kept DOM-free so headless tests importing playFightView/playView never pull UI/tooltip modules.
import config from './playSandboxScenario.json' with { type: 'json' };
import playActions from './playActions.json' with { type: 'json' };
import setupConfig from '../playSetup.json' with { type: 'json' };
import { ReadStoredJson, WriteStoredJson } from '../studioEnv.js';
import { state } from '../studioState.js';
import { registries, studioRegistries } from '../studioCore.js';
import { createRng } from '../../../../src/engine/rng.js';
import { rollDynamicCombatRewards } from '../../../../src/engine/encounters.js';
import { ReferenceFight } from '../chargedCosts.js';
import { resolveStudioDeck } from '../../deckCatalog.js';
import { ChooseSetup } from '../playSetup.js';
import { ScopedKey } from './playWatchScope.js';
import { ComputeCharacterDerivedStats } from '../workspace/character/characterDerivedStats.js';

const { numbers, emptyText, pools, spoilsEvent } = config;
const STORAGE_KEY = ScopedKey(config.storageKey);
const BAR_STORAGE_KEY = ScopedKey(playActions.sandbox.storageKey);
let scenarioState = null;

function defaultScenario()
{
    return {
        classId: state.sandbox?.classId || ReferenceFight.defaultClassId,
        enemyId: state.sandbox?.enemyId || ReferenceFight.enemyId,
        encounterId: emptyText,
        act: numbers.defaultAct,
        floor: numbers.defaultFloor,
        includeEditedCard: false,
        pinnedDeckId: null,
        customActive: false,
    };
}

function loadScenario()
{
    if (scenarioState)
    {
        return scenarioState;
    }
    const base = defaultScenario();
    const stored = ReadStoredJson(STORAGE_KEY, null);
    scenarioState = {
        ...base,
        ...(stored && typeof stored === typeof base ? stored : {}),
        pinnedDeckId: null,
    };
    return scenarioState;
}

function dispatchEvent(name)
{
    globalThis.document?.dispatchEvent?.(new CustomEvent(name));
}

function saveScenario()
{
    const current = loadScenario();
    if (state.sandbox)
    {
        state.sandbox.classId = current.classId;
        state.sandbox.enemyId = current.enemyId;
    }
    WriteStoredJson(STORAGE_KEY, {
        classId: current.classId,
        enemyId: current.enemyId,
        encounterId: current.encounterId || emptyText,
        act: Number(current.act) || numbers.defaultAct,
        floor: Number(current.floor) || numbers.defaultFloor,
        includeEditedCard: Boolean(current.includeEditedCard),
        customActive: Boolean(current.customActive),
    });
    dispatchEvent(config.eventName);
}

/** Reads the current Sandbox scenario customization state. */
export function SandboxScenarioState()
{
    return loadScenario();
}

/** Updates one or more Sandbox scenario customization fields and persists them. */
export function UpdateSandboxScenario(patch)
{
    const current = loadScenario();
    Object.assign(current, patch);
    saveScenario();
    return current;
}

/** Resets cached scenario state (intended for unit tests). */
export function ResetSandboxScenarioCache()
{
    scenarioState = null;
}

/** The currently selected/edited card in Studio, or the first card when none is selected. */
export function ActiveEditedCard()
{
    return state.cards.find((card) => card.id === state.selectedCardId)
        ?? state.cards[numbers.zero]
        ?? null;
}

function liveCardsFromDeck(deck)
{
    return (deck?.cardIds || [])
        .map((id) => state.cards.find((card) => card.id === id))
        .filter(Boolean)
        .map((card) => card.id)
        .filter((id) => registries.cards.has(id));
}

function classDefaultDeckCardIds(classId)
{
    const classDef = registries.classes?.get?.(classId);
    const list = classDef?.startingDeck || classDef?.defaultDeck || [];
    return list.flatMap((entry) =>
    {
        if (typeof entry === typeof emptyText)
        {
            return registries.cards.has(entry) ? [entry] : [];
        }
        const id = entry?.card || entry?.id;
        if (!id || !registries.cards.has(id))
        {
            return [];
        }
        const count = entry.copies || entry.count || numbers.one;
        return Array.from({ length: count }, () => id);
    });
}

function matchingPlayerOverride(classId)
{
    return (state.characterOverrides || []).find(
        (row) => !row.enemy && (row.id === classId || row.classId === classId),
    ) ?? null;
}

function matchingEnemyOverride(enemyId)
{
    return (state.characterOverrides || []).find(
        (row) => row.enemy && row.id === enemyId,
    ) ?? null;
}

function characterOverrideDeckCardIds(classId)
{
    const override = matchingPlayerOverride(classId);
    const entries = override?.deck?.entries;
    if (!Array.isArray(entries) || entries.length === numbers.zero)
    {
        return [];
    }
    return entries.flatMap((row) =>
    {
        const id = row?.cardId;
        if (!id || !registries.cards.has(id))
        {
            return [];
        }
        const count = Math.max(numbers.one, Number(row.copies) || numbers.one);
        return Array.from({ length: count }, () => id);
    });
}

function derivedPlayerOverrides(classId)
{
    const override = matchingPlayerOverride(classId);
    if (!override)
    {
        return null;
    }
    const { byId } = ComputeCharacterDerivedStats(override, registries);
    const maxHp = Math.max(numbers.one, Math.round(byId.hp.total));
    const maxStamina = Math.max(numbers.one, Math.round(byId.sp.total));
    const maxMana = Math.max(numbers.one, Math.round(byId.mp.total));
    const hand = Math.min(
        numbers.maxHandSize,
        Math.max(numbers.one, Math.round(byId.handSize.total)),
    );
    return {
        maxHp,
        hp: maxHp,
        maxStamina,
        stamina: maxStamina,
        maxMana,
        mana: maxMana,
        handSize: hand,
    };
}

function derivedEnemyOverrides(enemyId)
{
    const override = matchingEnemyOverride(enemyId);
    if (!override)
    {
        return null;
    }
    const { byId } = ComputeCharacterDerivedStats(override, registries);
    const maxHp = Math.max(numbers.one, Math.round(byId.hp.total));
    return {
        maxHp,
        hp: maxHp,
    };
}

function resolveDeckCards(classId, pinnedDeckId)
{
    if (pinnedDeckId)
    {
        const pinned = resolveStudioDeck(state, pinnedDeckId);
        return liveCardsFromDeck(pinned);
    }
    const charCards = characterOverrideDeckCardIds(classId);
    if (charCards.length > numbers.zero)
    {
        return charCards;
    }
    const decks = state.customDecks || [];
    const active = decks.find((deck) => deck.isActiveDeckList)
        || decks.find((deck) => deck.assignedClassId === classId);
    return liveCardsFromDeck(active);
}

/**
 * Pure builder for the inline Playtest fightSetup object from sandbox customization choices.
 * Guarantees the edited card sits first in a full opening hand when `includeEditedCard` is on.
 */
export function BuildPlaySandboxSetup(options)
{
    const {
        classId,
        enemyId,
        enemyIds,
        includeEditedCard,
        editedCardId,
        deckCardIds,
        classDefaultDeckIds,
        handSize = numbers.defaultHandSize,
        playerStats = null,
        enemyStats = null,
    } = options;
    const player = {
        ...(playerStats || {}),
    };
    if (classId)
    {
        player.class = classId;
    }
    if (deckCardIds?.length > numbers.zero)
    {
        player.deck = deckCardIds.map((card) => ({
            card,
            count: numbers.one,
        }));
    }
    if (includeEditedCard && editedCardId)
    {
        const pool = [...(deckCardIds?.length > numbers.zero
            ? deckCardIds
            : (classDefaultDeckIds || []))];
        const existingIndex = pool.indexOf(editedCardId);
        if (existingIndex !== numbers.notFound)
        {
            pool.splice(existingIndex, numbers.one);
        }
        const fillerCount = Math.max(numbers.zero, handSize - numbers.one);
        player.startingHand = [editedCardId, ...pool.slice(numbers.zero, fillerCount)];
    }
    const hasList = Array.isArray(enemyIds) && enemyIds.length > numbers.zero;
    const resolvedEnemies = hasList
        ? enemyIds.map((enemy) => ({
            enemy,
            count: numbers.one,
        }))
        : [{
            enemy: enemyId,
            count: numbers.one,
            ...(enemyStats || {}),
        }];
    return {
        enemies: resolvedEnemies,
        player,
    };
}

/** Resolves the active encounter enemy list and pool for the current Sandbox scenario. */
export function ResolveSandboxScenarioEnemies(scenario = loadScenario())
{
    const encounter = scenario.encounterId && registries.encounters?.has?.(scenario.encounterId)
        ? registries.encounters.get(scenario.encounterId)
        : null;
    if (encounter && Array.isArray(encounter.enemies) && encounter.enemies.length > numbers.zero)
    {
        return {
            enemyIds: [...encounter.enemies],
            pool: encounter.pool || pools.normal,
            encounter,
        };
    }
    const fallbackEnemy = registries.enemies.has(scenario.enemyId)
        ? scenario.enemyId
        : (registries.enemies.ids()[numbers.zero] || ReferenceFight.enemyId);
    const enemyDef = fallbackEnemy
        ? registries.enemies.get(fallbackEnemy)
        : null;
    const inferredPool = enemyDef?.tier === pools.boss
        ? pools.boss
        : enemyDef?.tier === pools.elite
            ? pools.elite
            : pools.normal;
    const resolvedIds = fallbackEnemy
        ? [fallbackEnemy]
        : [];
    return {
        enemyIds: resolvedIds,
        pool: inferredPool,
        encounter: null,
    };
}

/** Dry-runs Rewards Designer rules + per-enemy drops for the current Sandbox scenario. */
export function RollSandboxScenarioSpoils(seed = Date.now())
{
    const current = loadScenario();
    const { enemyIds, pool } = ResolveSandboxScenarioEnemies(current);
    const rawAct = Number(current.act) || numbers.defaultAct;
    const rawFloor = Number(current.floor) || numbers.defaultFloor;
    const act = Math.max(numbers.minAct, Math.min(numbers.maxAct, rawAct));
    const floor = Math.max(numbers.minFloor, Math.min(numbers.maxFloor, rawFloor));
    const syntheticRun = {
        actNumber: act,
        floor,
        class: current.classId || ReferenceFight.defaultClassId,
        rewardRuleState: {},
    };
    const spoils = rollDynamicCombatRewards(
        studioRegistries,
        createRng(seed),
        syntheticRun,
        {
            event: spoilsEvent,
            pool,
            enemyIds,
            includeBaseRewards: true,
        },
    );
    return { act, floor, pool, enemyIds, spoils };
}

/**
 * Returns the active inline FightSetup when the user customized Playtest's Sandbox scenario,
 * else null so Playtest keeps its default fight behavior.
 */
export function ActiveSandboxFightSetup()
{
    const current = loadScenario();
    if (!current.customActive)
    {
        return null;
    }
    const { enemyIds } = ResolveSandboxScenarioEnemies(current);
    if (enemyIds.length === numbers.zero)
    {
        return null;
    }
    const edited = current.includeEditedCard ? ActiveEditedCard() : null;
    const editedCardId = edited && registries.cards.has(edited.id)
        ? edited.id
        : null;
    const deckCardIds = resolveDeckCards(current.classId, current.pinnedDeckId);
    const primaryEnemyId = enemyIds[numbers.zero];
    return BuildPlaySandboxSetup({
        classId: current.classId,
        enemyId: primaryEnemyId,
        enemyIds,
        includeEditedCard: Boolean(current.includeEditedCard),
        editedCardId,
        deckCardIds,
        classDefaultDeckIds: classDefaultDeckCardIds(current.classId),
        playerStats: derivedPlayerOverrides(current.classId),
        enemyStats: derivedEnemyOverrides(primaryEnemyId),
    });
}

/** Persists the open state and signals the Playtest Sandbox bar to expand itself. */
export function RequestOpenSandboxBar()
{
    WriteStoredJson(BAR_STORAGE_KEY, playActions.sandbox.storedOpen);
    dispatchEvent(config.openEventName);
}

/**
 * Configures the custom scenario (optional edited card or pinned deck) and requests expanding the
 * Playtest Sandbox bar. Returns `{ ok, emptyDeckName }` so UI callers can notify if a deck is empty.
 */
export function PrepareSandboxLaunch(options = {})
{
    const {
        deckId = null,
        includeEditedCard,
        clearDeck = false,
    } = options;
    const patch = { customActive: true };
    if (deckId)
    {
        const deck = resolveStudioDeck(state, deckId);
        if (liveCardsFromDeck(deck).length === numbers.zero)
        {
            return {
                ok: false,
                emptyDeckName: deck?.name || deckId,
            };
        }
        patch.pinnedDeckId = deckId;
    }
    else if (clearDeck)
    {
        patch.pinnedDeckId = null;
    }
    if (includeEditedCard !== undefined)
    {
        patch.includeEditedCard = Boolean(includeEditedCard);
    }
    ChooseSetup(setupConfig.defaultValue);
    UpdateSandboxScenario(patch);
    RequestOpenSandboxBar();
    return { ok: true };
}
