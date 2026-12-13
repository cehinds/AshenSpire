// Pure data helpers and mutations for the Game Rules Enemies editor: tier tags, art paths,
// Challenge Rating (CR), Act/map-node encounters, per-enemy drop rates, deck/AI sync, and features.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { ComputeEnemyCR } from '../../../src/model/enemyCR.js';
import { BOSS_LOCATIONS } from '../../../src/content/bossDestinations.js';
import { ActiveAttributes } from '../../../src/model/attributeCatalog.js';
import { ProjectAttributeSense } from '../studio/projectAttributeSense.js';
import { ActiveCatalog } from '../../../src/model/activeCatalog.js';
import { EnemyIdleArt } from '../studio/workspace/character/characterSprites.js';
import { studioRegistries } from '../studio/studioCore.js';
import ENEMIES_CFG from './enemiesSection.json' with { type: 'json' };

const {
    defaults: DEFAULTS,
    flags: FLAGS,
    keys: KEYS,
    meta: META,
    numbers: NUMS,
    ops: OPS,
    poolsById: POOLS,
    strings: STR,
} = ENEMIES_CFG;
const NON_WORD = new RegExp(STR.nonWordPattern, STR.regexGlobal);

function ensureArray(target, key)
{
    if (!Array.isArray(target[key]))
    {
        target[key] = [];
    }
    return target[key];
}

function ensureObject(target, key)
{
    const candidate = target[key];
    if (!candidate || typeof candidate !== KEYS.objectType || Array.isArray(candidate))
    {
        target[key] = {};
    }
    return target[key];
}

function safeRoot(store, path)
{
    try
    {
        return store.Root(path);
    }
    catch
    {
        return null;
    }
}

function capitalizeWord(value)
{
    const text = String(value || STR.empty);
    return text
        ? text.charAt(NUMS.zero).toUpperCase() + text.slice(NUMS.one)
        : STR.empty;
}

function stripPrefix(ref, prefix)
{
    const text = String(ref || STR.empty);
    return text.startsWith(prefix)
        ? text.slice(prefix.length)
        : text;
}

function withPrefix(id, prefix)
{
    const text = String(id || STR.empty).trim();
    if (!text)
    {
        return STR.empty;
    }
    return text.startsWith(prefix)
        ? text
        : `${prefix}${text}`;
}

/** Reads an enemy's tier id (`minion`, `elite`, or `boss`) from its `tags` array. */
export function EnemyTierId(sheet, config = ENEMIES_CFG)
{
    const prefix = config.coreTags.tierPrefix;
    const tag = (sheet?.tags || []).find((item) => String(item).startsWith(prefix));
    const found = tag
        ? tag.slice(prefix.length)
        : config.tiers[NUMS.zero].id;
    return config.tiers.some((tier) => tier.id === found)
        ? found
        : config.tiers[NUMS.zero].id;
}

/** Sets an enemy's tier tag (`tier.minion` / `tier.elite` / `tier.boss`) and syncs `derived.tier`. */
export function SetEnemyTier(sheet, tierId, config = ENEMIES_CFG)
{
    const tier = config.tiers.find((item) => item.id === tierId) || config.tiers[NUMS.zero];
    const { enemy, tierPrefix } = config.coreTags;
    const kept = (sheet.tags || []).filter(
        (tag) => tag !== enemy && !String(tag).startsWith(tierPrefix),
    );
    sheet.tags = [enemy, tier.tag, ...kept];
    if (sheet.derived && typeof sheet.derived === KEYS.objectType)
    {
        sheet.derived.tier = tier.id;
    }
}

/** Resolves candidate art URLs for an enemy sheet. */
export function EnemyArtCandidates(sheet, config = ENEMIES_CFG)
{
    const art = String(sheet?.behaviour?.presentation?.art || sheet?.id || STR.empty).trim();
    if (!art)
    {
        return [];
    }
    if (art.startsWith(STR.dataUrlPrefix) || art.includes(STR.slash))
    {
        return [art];
    }
    const keys = sheet?.id && sheet.id !== art ? [art, sheet.id] : [art];
    const candidates = keys.flatMap(id =>
    {
        const idle = EnemyIdleArt(id);
        return idle
            ? [idle]
            : config.artPatterns.map(pattern => FillTemplate(pattern, { art: id }));
    });
    return [...new Set(candidates)];
}

/** Returns active attribute metadata for the enemy stats editor. */
export function EnemyAttributeList(config = ENEMIES_CFG)
{
    const active = ActiveAttributes(studioRegistries);
    if (active.length > NUMS.zero)
    {
        return active.map((attr) => ({
            id: attr.id,
            label: attr.label || attr.shortLabel || capitalizeWord(attr.id),
            sense: ProjectAttributeSense(attr) || STR.empty,
        }));
    }
    const catalogAttrs = ActiveCatalog().attributes || [];
    if (catalogAttrs.length > NUMS.zero)
    {
        return catalogAttrs.map((attr) => ({
            id: attr.id,
            label: attr.label || attr.shortLabel || capitalizeWord(attr.id),
            sense: STR.empty,
        }));
    }
    return config.defaultAttributes.map((id) => ({
        id,
        label: capitalizeWord(id),
        sense: STR.empty,
    }));
}

function summarizeCardMoves(sheet, cardById, config)
{
    const prefix = config.refPrefixes.card;
    const moves = {};
    const allRefs = [...new Set([...(sheet?.deck || []), ...(sheet?.reserve || [])])];
    for (const ref of allRefs)
    {
        const cardId = stripPrefix(ref, prefix);
        const card = cardById.get(cardId);
        const ai = sheet?.ai?.[ref] || {};
        const effects = card?.effects || [];
        let damage = NUMS.zero;
        let block = NUMS.zero;
        let hits = NUMS.one;
        for (const effect of effects)
        {
            if (effect.op === OPS.damage)
            {
                damage += Number(effect.amount) || NUMS.zero;
                hits = Math.max(hits, Number(effect.hits) || NUMS.one);
            }
            else if (effect.op === OPS.block || effect.op === OPS.gainBarrier)
            {
                block += Number(effect.amount) || NUMS.zero;
            }
        }
        moves[cardId] = {
            damage,
            block,
            hits,
            weight: Number(ai.aiWeight) || config.defaults.aiWeight,
        };
    }
    return moves;
}

/** Computes live CR & effective HP for an enemy sheet using `balanceLevels`. */
export function ComputeEnemySheetCR(sheet, balanceLevels, cardById, config = ENEMIES_CFG)
{
    const minLv = Number(sheet?.stats?.levelProfile?.min) || config.defaults.levelMin;
    const maxLv = Number(sheet?.stats?.levelProfile?.max) || minLv;
    const midLv = Math.round((minLv + maxLv) / NUMS.two);
    const enemyDef = {
        id: sheet?.id || DEFAULTS.enemyFallbackId,
        hp: Number.isFinite(sheet?.stats?.hp)
            ? sheet.stats.hp
            : undefined,
        poiseMax: Number(sheet?.stats?.poiseMax) || config.defaults.poiseMax,
        attributes: sheet?.stats?.attributes || {},
        size: sheet?.behaviour?.presentation?.size,
        phases: sheet?.behaviour?.phases || [],
        relics: sheet?.relics || [],
        moves: summarizeCardMoves(sheet, cardById, config),
    };
    return ComputeEnemyCR(enemyDef, {
        level: midLv,
        crConfig: balanceLevels || {},
    });
}

/** Sets or clears a manual CR override in `balanceLevels`. */
export function SetEnemyCrOverride(balanceLevels, enemyId, value)
{
    if (!balanceLevels || !enemyId)
    {
        return;
    }
    const overrides = ensureObject(balanceLevels, KEYS.overrides);
    const isBlank = value === null || value === undefined || value === STR.empty;
    if (isBlank || !Number.isFinite(Number(value)))
    {
        delete overrides[enemyId];
        return;
    }
    overrides[enemyId] = Number(value);
}

/** Lists every Act encounter record that includes `enemyId`. */
export function FindEnemyEncounters(store, enemyId, config = ENEMIES_CFG)
{
    const matches = [];
    for (const act of config.acts)
    {
        const list = safeRoot(store, act.file);
        if (!Array.isArray(list))
        {
            continue;
        }
        list.forEach((encounter, index) =>
        {
            const enemies = Array.isArray(encounter?.enemies)
                ? encounter.enemies
                : [];
            if (enemies.includes(enemyId))
            {
                matches.push({
                    act,
                    encounter,
                    index,
                });
            }
        });
    }
    return matches;
}

/** Moves an encounter record from one Act file to another and updates its `seat`. */
export function MoveEncounterToAct(store, fromAct, encounter, targetActNumber, config = ENEMIES_CFG)
{
    const targetAct = config.acts.find((item) => item.act === Number(targetActNumber));
    if (!targetAct || targetAct.file === fromAct.file)
    {
        return FLAGS.no;
    }
    const sourceList = safeRoot(store, fromAct.file);
    const targetList = safeRoot(store, targetAct.file);
    if (!Array.isArray(sourceList) || !Array.isArray(targetList))
    {
        return FLAGS.no;
    }
    const index = sourceList.indexOf(encounter);
    if (index < NUMS.zero)
    {
        return FLAGS.no;
    }
    sourceList.splice(index, NUMS.one);
    encounter.seat = targetAct.seat;
    targetList.push(encounter);
    store.MarkChanged(fromAct.file);
    store.MarkChanged(targetAct.file);
    return FLAGS.yes;
}

/** Creates a new encounter containing `enemyId` in the requested Act and pool. */
export function AddEnemyEncounter(store, sheet, actNumber, config = ENEMIES_CFG)
{
    const targetAct = config.acts.find((item) => item.act === Number(actNumber))
        || config.acts[NUMS.zero];
    const list = safeRoot(store, targetAct.file);
    if (!Array.isArray(list))
    {
        return null;
    }
    const tierId = EnemyTierId(sheet, config);
    const tier = config.tiers.find((item) => item.id === tierId) || config.tiers[NUMS.zero];
    const pool = tier.pool;
    const floor = pool === POOLS.boss
        ? config.defaults.bossFloor
        : (pool === POOLS.elite
            ? config.defaults.eliteFloor
            : config.defaults.floorMin);
    const floorMax = pool === POOLS.normal
        ? config.defaults.floorMax
        : floor;
    const baseId = `${pool}${capitalizeWord(sheet.id).replace(NON_WORD, STR.empty)}`;
    let id = baseId;
    let suffix = NUMS.two;
    while (list.some((item) => item.id === id))
    {
        id = `${baseId}${suffix}`;
        suffix += NUMS.one;
    }
    const encounter = {
        id,
        enemies: [sheet.id],
        weight: pool === POOLS.normal
            ? config.defaults.encounterWeight
            : NUMS.one,
        pool,
        seat: targetAct.seat,
        floorBand: {
            min: floor,
            max: floorMax,
        },
        targetBand: {
            min: config.defaults.targetMin,
            max: config.defaults.targetMax,
        },
    };
    list.push(encounter);
    store.MarkChanged(targetAct.file);
    return encounter;
}

/** Removes an encounter from its Act file, or removes just `enemyId` if other enemies remain. */
export function RemoveEnemyFromEncounter(store, act, encounter, enemyId)
{
    const list = safeRoot(store, act.file);
    if (!Array.isArray(list))
    {
        return;
    }
    const remaining = (encounter.enemies || []).filter((id) => id !== enemyId);
    if (remaining.length > NUMS.zero)
    {
        encounter.enemies = remaining;
    }
    else
    {
        const index = list.indexOf(encounter);
        if (index >= NUMS.zero)
        {
            list.splice(index, NUMS.one);
        }
    }
    store.MarkChanged(act.file);
}

/** Finds a boss destination arena label if this enemy matches `BOSS_LOCATIONS`. */
export function BossLocationFor(enemyId, encounters)
{
    for (const item of encounters)
    {
        if (BOSS_LOCATIONS[item.encounter?.id])
        {
            return BOSS_LOCATIONS[item.encounter.id];
        }
    }
    const lowered = String(enemyId || STR.empty).toLowerCase();
    for (const [key, label] of Object.entries(BOSS_LOCATIONS))
    {
        if (key.toLowerCase().includes(lowered) && lowered.length > NUMS.minBossMatchLen)
        {
            return label;
        }
    }
    return STR.empty;
}

/** Reads or initializes `balanceRewards.enemyDrops[enemyId]`. */
export function EnsureEnemyDrops(balanceRewards, enemyId, tierPool, config = ENEMIES_CFG)
{
    const dropsMap = ensureObject(balanceRewards, KEYS.enemyDrops);
    if (!dropsMap[enemyId])
    {
        const defaultCinders = balanceRewards?.cinders?.[tierPool] || [
            config.defaults.cindersMin,
            config.defaults.cindersMax,
        ];
        dropsMap[enemyId] = {
            enabled: FLAGS.yes,
            cinders: [
                Number(defaultCinders[NUMS.zero]) || NUMS.zero,
                Number(defaultCinders[NUMS.one]) || NUMS.zero,
            ],
            xpBonus: NUMS.zero,
            bonusDropChancePct: config.defaults.bonusDropChancePct,
            guaranteedDrops: [],
            bonusDrops: [],
        };
    }
    return dropsMap[enemyId];
}

/** Groups deck refs into `[{ ref, cardId, copies }]` preserving order of first appearance. */
export function GroupedDeck(deckRefs, config = ENEMIES_CFG)
{
    const prefix = config.refPrefixes.card;
    const byRef = new Map();
    for (const ref of deckRefs || [])
    {
        const normalized = withPrefix(ref, prefix);
        if (!normalized)
        {
            continue;
        }
        const existing = byRef.get(normalized);
        if (existing)
        {
            existing.copies += NUMS.one;
            continue;
        }
        byRef.set(normalized, {
            ref: normalized,
            cardId: stripPrefix(normalized, prefix),
            copies: NUMS.one,
        });
    }
    return [...byRef.values()];
}

/** Keeps `sheet.ai` and `behaviour.firstCard` valid whenever `deck` or `reserve` changes. */
export function CleanupCardReferences(sheet)
{
    const present = new Set([...(sheet.deck || []), ...(sheet.reserve || [])]);
    if (sheet.ai && typeof sheet.ai === KEYS.objectType)
    {
        for (const key of Object.keys(sheet.ai))
        {
            if (!present.has(key))
            {
                delete sheet.ai[key];
            }
        }
    }
    if (sheet.behaviour?.firstCard && !present.has(sheet.behaviour.firstCard))
    {
        delete sheet.behaviour.firstCard;
    }
}

/** Sets exact copy count for one `card:<id>` ref in `sheet.deck`, ensuring an `ai` entry exists. */
export function SetDeckCardCopies(sheet, cardRef, copies, config = ENEMIES_CFG)
{
    const ref = withPrefix(cardRef, config.refPrefixes.card);
    const nextCount = Math.max(NUMS.zero, Math.round(Number(copies) || NUMS.zero));
    const current = ensureArray(sheet, KEYS.deck);
    const firstIndex = current.indexOf(ref);
    const without = current.filter((item) => item !== ref);
    if (nextCount > NUMS.zero)
    {
        const insertAt = firstIndex >= NUMS.zero
            ? Math.min(firstIndex, without.length)
            : without.length;
        const added = Array(nextCount).fill(ref);
        without.splice(insertAt, NUMS.zero, ...added);
        const ai = ensureObject(sheet, KEYS.ai);
        if (!ai[ref])
        {
            ai[ref] = {
                aiWeight: config.defaults.aiWeight,
                maxConsecutive: config.defaults.maxConsecutive,
                costSource: DEFAULTS.costSource,
            };
        }
    }
    sheet.deck = without;
    CleanupCardReferences(sheet);
}

/** Synchronizes `sheet.reserve` with `behaviour.phases[].unlockCards` per character-sheets rules. */
export function SyncReserveAndPhases(sheet, cardRef, inReserve, config = ENEMIES_CFG)
{
    const ref = withPrefix(cardRef, config.refPrefixes.card);
    const reserve = ensureArray(sheet, KEYS.reserve);
    const behaviour = ensureObject(sheet, KEYS.behaviour);
    const phases = ensureArray(behaviour, KEYS.phases);
    if (inReserve)
    {
        if (!reserve.includes(ref))
        {
            reserve.push(ref);
        }
        const ai = ensureObject(sheet, KEYS.ai);
        if (!ai[ref])
        {
            ai[ref] = {
                aiWeight: config.defaults.aiWeight,
                maxConsecutive: config.defaults.maxConsecutive,
                costSource: DEFAULTS.costSource,
            };
        }
        if (phases.length === NUMS.zero)
        {
            phases.push({
                on: DEFAULTS.phaseTrigger,
                pct: config.defaults.phasePct,
                do: [],
                unlockCards: [ref],
            });
        }
        else if (!phases.some((phase) => (phase.unlockCards || []).includes(ref)))
        {
            ensureArray(phases[NUMS.zero], KEYS.unlockCards).push(ref);
        }
    }
    else
    {
        sheet.reserve = reserve.filter((item) => item !== ref);
        for (const phase of phases)
        {
            if (Array.isArray(phase.unlockCards))
            {
                phase.unlockCards = phase.unlockCards.filter((item) => item !== ref);
            }
        }
    }
    CleanupCardReferences(sheet);
}

/** Sets or clears `stats.hp`, enforcing integer >= minimum when set. */
export function SetHpOverride(sheet, rawValue)
{
    const stats = ensureObject(sheet, KEYS.stats);
    if (rawValue === STR.empty || rawValue === null || rawValue === undefined)
    {
        delete stats.hp;
        return;
    }
    const parsed = Math.round(Number(rawValue));
    if (Number.isFinite(parsed) && parsed >= DEFAULTS.minHpOverride)
    {
        stats.hp = parsed;
    }
}

/** Rebuilds `sheet.reserve` to exactly match the union of all `behaviour.phases[].unlockCards`. */
export function ReconcileReserveFromPhases(sheet)
{
    const unlocked = [];
    for (const phase of sheet?.behaviour?.phases || [])
    {
        for (const ref of phase?.unlockCards || [])
        {
            if (ref && !unlocked.includes(ref))
            {
                unlocked.push(ref);
            }
        }
    }
    sheet.reserve = unlocked;
    CleanupCardReferences(sheet);
}

function summarizeOneEffect(effect)
{
    if (effect.op === OPS.damage)
    {
        const amount = effect.amount ?? NUMS.zero;
        const hits = Number(effect.hits) || NUMS.one;
        return hits > NUMS.one
            ? FillTemplate(META.damageMultiSummary, { amount, hits })
            : FillTemplate(META.damageSummary, { amount });
    }
    if (effect.op === OPS.block)
    {
        return FillTemplate(META.blockSummary, { amount: effect.amount ?? NUMS.zero });
    }
    if (effect.op === OPS.applyStatus)
    {
        return FillTemplate(META.statusSummary, {
            status: effect.status || DEFAULTS.statusFallback,
            stacks: effect.stacks ?? effect.amount ?? NUMS.one,
        });
    }
    if (effect.op === OPS.heal)
    {
        return FillTemplate(META.healSummary, { amount: effect.amount ?? NUMS.zero });
    }
    return effect.op;
}

/** Summarizes an enemy card's type, costs, and primary effect numbers for pickers and rows. */
export function EnemyCardSummary(card)
{
    if (!card)
    {
        return STR.empty;
    }
    const sp = card.staminaCost ?? card.cost ?? NUMS.zero;
    const mp = card.manaCost ?? NUMS.zero;
    const costs = mp > NUMS.zero
        ? FillTemplate(META.spMpCost, { sp, mp })
        : FillTemplate(META.spOnlyCost, { sp });
    const effects = (card.effects || []).map(summarizeOneEffect).join(STR.commaSpace);
    return [card.type || DEFAULTS.cardTypeFallback, costs, effects]
        .filter(Boolean)
        .join(STR.middleDot);
}
