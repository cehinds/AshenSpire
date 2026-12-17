import { gameProfileEquipmentReceipt, gameProfileEffectiveAttributes } from './gameProfileGear.js';
export { gameProfileEquipmentReceipt, gameProfileEffectiveAttributes };
import { PoiseEnabled } from './simpleCombatFlags.js';
export { PoiseEnabled };
import { DYNAMIC_ATTRIBUTE_RULESET_VERSION, deriveStat } from './derivedStats.js';
// Profile-selected run policies. Legacy profiles never enter these branches.
import { gameModule, gameContent } from './gameProfile.js';
import { PrAttributeView } from './fixCoreMechanics.js';
import { upgradeTierBonus } from '../../engine/kernel/gameConfig.js';
import { ItemFamily } from './itemPicks.js';
import { CLASS_LEVEL_BONUS_VERSION } from './classLevelBonus.js';
import { AttributeIdsOf } from './attributeIds.js';
import { MigrateRetiredAllocation, MigrateRetiredRuleRows } from './attributes.js';
import { attributeRules } from '../content/generated/attributeRules.js';
import {
  CombatRatingsEnabled,
  CONTENT_KEYS,
  PerLevelGrowthEnabled,
  POISE_RATING_ID,
} from './simpleCombatFlags.js';
import { CardEntersPlace, CardPlaces } from './cardPlaces.js';
export const isConfiguredRun =(subject) => (subject?.gameProfile || subject)?.foundation?.mode === 'configured';
// A profile pinned before the four-attribute change carries its class allocations on retired seats.
export function gameProfileAttributes(subject, classId)
{
  const authored = gameContent(subject, 'classAttributes')?.[classId];
  return MigrateRetiredAllocation(authored, { attributeRules });
}

function isExplicitlyDisabled(flag) {
  return flag !== undefined && !flag;
}

export function IsClassDisabled(subject, classId) {
  const rules = gameContent(subject, CONTENT_KEYS.classUnlocks);
  if (Array.isArray(rules?.disabled) && rules.disabled.includes(classId)) return true;
  const cls = (gameContent(subject, CONTENT_KEYS.classes) || []).find(row => row?.id === classId);
  if (isExplicitlyDisabled(cls?.enabled)) return true;
  const ch = (gameContent(subject, CONTENT_KEYS.characters) || []).find(row => row?.id === classId);
  return isExplicitlyDisabled(ch?.player?.enabled);
}

export function gameProfileClassAvailable(subject, meta = {}, classId) {
  if (IsClassDisabled(subject, classId)) return false;
  const rules = gameContent(subject, 'classUnlocks');
  if (gameModule(subject, 'class-selection')?.mode !== 'configured' || !rules) return true;
  const state = meta.gameProfileUnlocks?.[unlockKey(subject)];
  const activeSequence = (rules.sequence || []).filter(id => !IsClassDisabled(subject, id));
  return [...rules.initial, ...activeSequence.slice(0, state?.completedRunIds?.length || 0)].includes(classId);
}
const unlockKey = (subject) => (subject.gameProfile || subject).id;

// The class a new run opens with: the profile's first unlocked class, as New Game picks it
// (the authored starting classes first, then the class list's order), or null when none is open.
export function StartingClassId(subject, classIds, meta = {}) {
  const initial = gameContent(subject, CONTENT_KEYS.classUnlocks)?.initial ?? [];
  return [...initial, ...classIds].find(id => classIds.includes(id) && gameProfileClassAvailable(subject, meta, id)) ?? null;
}

export function gameProfileCompletedRunMeta(subject, meta, result) {
  const rules = gameContent(subject, 'classUnlocks');
  if (!isConfiguredRun(subject) || !rules) return { meta, unlocked: [] };
  if (!result.finishId) throw new Error('Configured completion requires a durable finishId');
  if (typeof result.victory !== 'boolean') throw new Error('Configured completion requires a terminal victory or defeat fact');
  const key = unlockKey(subject);
  const next = structuredClone(meta);
  next.gameProfileUnlocks ||= {};
  const ledger = next.gameProfileUnlocks[key] ||= { completedRunIds: [] };
  if (ledger.completedRunIds.includes(result.finishId)) return { meta, unlocked: [] };
  const outcome = result.victory ? 'victory' : 'defeat';
  if (!rules.qualifyingOutcomes.includes(outcome)) return { meta, unlocked: [] };
  const count = ledger.completedRunIds.length;
  ledger.completedRunIds.push(result.finishId);
  const activeSequence = (rules.sequence || []).filter(id => !IsClassDisabled(subject, id));
  return { meta: next, unlocked: activeSequence[count] ? [activeSequence[count]] : [] };
}

export function gameProfileStarterDeck(subject, classId) {
  const deck = gameContent(subject, 'starterDeck');
  if (gameModule(subject, 'cards')?.mode !== 'configured' || !deck) return null;
  // A class may author its whole opening list (classDecks, specials included); otherwise the shared list plus the class special applies.
  const own = deck.classDecks?.[classId];
  if (own) return own.flatMap(row => Array(row.copies).fill(row.card));
  const ids = deck.shared.flatMap(row => Array(row.copies).fill(row.card));
  const special = deck.classSpecials[classId];
  if (!special) throw new Error(`starterDeck.classSpecials.${classId}: missing card`);
  return [...ids, ...Array(deck.classSpecificCopies).fill(special)];
}

// Replace primary weights, retaining secondary terms and authored bounds/bases.
// Under DYNAMIC_ATTRIBUTE_RULESET_VERSION, derivedStatRules.json is authoritative unless
// packs/core/stats.json explicitly opts into overrideDerivedStatRules.
export function gameProfileStatOptions(subject, options = {}, classId = subject?.class) {
  if (gameModule(subject, 'stats')?.mode !== 'configured') return options;
  const stats = gameContent(subject, 'stats');
  const rulesetVersion = subject?.derivedStatRuleSnapshot?.rulesetVersion
    ?? options?.derivedStatRuleSnapshot?.rulesetVersion
    ?? 0;
  const preferDerivedRules = rulesetVersion >= DYNAMIC_ATTRIBUTE_RULESET_VERSION
    && stats?.overrideDerivedStatRules !== true;
  if (preferDerivedRules) {
    const rows = {};
    for (const [id, base] of Object.entries(stats.poolBasesByClass?.[classId] || {})) {
      rows[id] = { ...(rows[id] || {}), base };
    }
    if (stats.handAttribute === null && Number.isFinite(stats.handBase)) {
      const handStep = Math.max(1, stats.handPointsPerIncrease || 1);
      for (const id of ['openingHand', 'draw']) {
        rows[id] = {
          ...(rows[id] || {}),
          base: stats.handBase,
          attributeBaseline: 0,
          pointsPerIncrease: handStep,
          byClass: {},
        };
      }
    }
    if (!Object.keys(rows).length) return options;
    return {
      ...options,
      explicitOverride: {
        ...(options.explicitOverride || {}),
        rules: {
          ...(options.explicitOverride?.rules || {}),
          ...rows,
        },
      },
    };
  }
  const rows = {};
  const aliases = { mp: 'mana', sp: 'stamina' };
  for (const [attribute, benefits] of Object.entries(stats.levelGains)) {
    for (const [name, amount] of Object.entries(benefits)) rows[aliases[name] || name] = {
      ...(rows[aliases[name] || name] || {}), [attribute]: amount,
    };
  }
  // A profile pinned before the four-attribute change names retired seats: carry them to heirs.
  MigrateRetiredRuleRows(rows, { attributeRules });
  // Select only this run's authored class base. A base-only byClass row
  // would replace (not merge) all attribute weights and erase WIS growth.
  for (const [id, base] of Object.entries(stats.poolBasesByClass?.[classId] || {})) rows[id] = {
    ...(rows[id] || {}), base,
  };
  // Owner, 2026-11-17: under `secondaryPolicy: "primaryOnly"` a row levelGains names reads only the attributes it lists
  // (Stamina from DEX, HP from CON, Mana from WIS); every other attribute weight of that row is zeroed.
  if (stats.secondaryPolicy === 'primaryOnly') {
    const statAttributes = AttributeIdsOf(options.attributeIds ? options : subject);
    for (const row of Object.values(rows)) for (const attribute of statAttributes) if (!Object.hasOwn(row, attribute)) row[attribute] = 0;
  }
  // How many attribute points one +1 of a pool costs, the points it counts from, and the attributes it reads the highest of
  // (owner, 2026-11-17: SP = 3 + floor((DEX - 1) / 3), MP = 1 + floor((max(INT, WIS) - 1) / 3)).
  for (const [name, points] of Object.entries(stats.pointsPerIncrease || {})) {
    const id = aliases[name] || name;
    rows[id] = { ...(rows[id] || {}), pointsPerIncrease: points };
  }
  for (const [name, baseline] of Object.entries(stats.attributeBaseline || {})) {
    const id = aliases[name] || name;
    rows[id] = { ...(rows[id] || {}), attributeBaseline: baseline };
  }
  for (const [name, ids] of Object.entries(stats.maxOf || {})) {
    const id = aliases[name] || name;
    rows[id] = { ...(rows[id] || {}), maxOf: [...ids] };
  }
  const handAttr = stats.handAttribute;
  for (const id of ['openingHand', 'draw']) rows[id] = {
    ...(rows[id] || {}), base: stats.handBase, ...(handAttr ? { [handAttr]: 1 } : {}), attributeBaseline: 0, pointsPerIncrease: Math.max(1, stats.handPointsPerIncrease || 1),
    byClass: {},
  };
  // The hand attribute a pinned profile names may be retired too.
  MigrateRetiredRuleRows(rows, { attributeRules });
  // Every class's pool base and per-level growth (owner, 2026-11-17: HP = 30 + 5 x (CON + level) is base 35, CON 5 and 5 per level
  // after the first). A run layer, not the explicit override, so a relic's flat bonus still adds to the base.
  const pools = {};
  for (const [id, base] of Object.entries(stats.poolBases || {})) pools[id] = { ...(pools[id] || {}), base };
  for (const [id, perLevel] of Object.entries(PerLevelGrowthEnabled(subject) ? stats.levelGrowth || {} : {})) pools[id] = { ...(pools[id] || {}), perLevel };
  const runModifiers = Array.isArray(options.runModifiers) ? options.runModifiers : options.runModifiers ? [options.runModifiers] : [];
  return { ...options,
    ...(Object.keys(pools).length ? { runModifiers: [...runModifiers, { rules: pools }] } : {}),
    explicitOverride: {
      ...(options.explicitOverride || {}), rules: {
        ...(options.explicitOverride?.rules || {}), ...rows,
      },
    } };
}

export function initializeGameProfileRun(registries, run, { profileMeta = {} } = {}) {
  const ids = gameProfileStarterDeck(run, run.class);
  if (!ids) {
    const profile = run.gameProfile;
    if (profile && profile.foundation.mode !== 'legacy' && !gameModule(run, 'cards')) {
      run.deck = []; run.sideboard = []; run.equipmentAttackSlotCount = 0;
    }
    return;
  }
  for (const id of ids) if (!registries.cards.has(id)) throw new Error(`starterDeck: unknown card '${id}'`);
  const dealt = ids.filter(id => CardEntersPlace(registries, id, CardPlaces.deck));
  run.deck = dealt.map((cardId, i) => ({ instanceId: `gp${i + 1}`, cardId, upgraded: false }));
  run.sideboard = [];
  run.equipmentAttackSlotCount = 0;
  run.skills = {};
  run.coreTags = [];
}

// Synchronous internal service scope; low-level mutation doors cannot bypass rest.
const services = new WeakMap();
export function withGameProfileService(run, service, operation) {
  if (services.has(run)) throw new Error('Nested configured service transaction');
  services.set(run, service);
  try { return operation(); } finally { services.delete(run); }
}
export const gameProfileServiceActive = (run, service) => services.get(run) === service;


// One configured receipt shared by character inspection and combat creation.
// Read equipped active slots every time: a swap must never leave a cached bonus.
export function gameProfileRatingReceipt(registries, run) {
  if (!isConfiguredRun(run)) return null;
  const ids = ['ar','dr','pr','ward','poise'];
  const totals = Object.fromEntries(ids.map(id => [id,0]));
  const attributeReceipts = {};
  const gear = gameProfileEquipmentReceipt(registries,run);
  const attributes = gameProfileEffectiveAttributes(registries,run);
  const stats = gameModule(run,'stats')?.mode === 'configured';
  const ratingsOn = CombatRatingsEnabled(run);
  if (stats) for (const id of ids) {
    // Poise stays derived; the Poise switch gates where it is used, not what it reads.
    if (id !== POISE_RATING_ID && !ratingsOn) continue;
    const table = run.derivedStatRuleSnapshot?.rules || registries.derivedStatRules;
    const receipt = deriveStat(table,id,{attributes: id === 'pr' ? PrAttributeView(run,attributes) : attributes,classDef:registries.classes.get(run.class),level:run.level?.level || 1});
    attributeReceipts[id] = receipt; totals[id] = receipt.value;
  }
  const sources = [{name:'Attributes',kind:'attribute',...totals}];
  for (const source of gear.sources) {
    const ratingSource = {...source,pr:0};
    for (const id of ids) { ratingSource[id] = source[id] || 0; totals[id] += ratingSource[id]; }
    sources.push(ratingSource);
  }
  const policy = gameModule(run,'equipment')?.upgradeBonuses;
  if (stats && policy && run.loadout) {
    let weaponTier = 0, armorTier = 0;
    const tier = ref => Number.isSafeInteger(run.itemUpgradeLevels?.[ref]) && run.itemUpgradeLevels[ref] > 0 ? run.itemUpgradeLevels[ref] : 0;
    for (const [slot,sets] of Object.entries(run.loadout.sets || {})) {
      const id = sets[run.loadout.active?.[slot] || 0];
      if (!id) continue;
      if (slot === 'armor') armorTier = Math.max(armorTier,tier(`armor/${run.class}/${id}`));
      else {
        const piece = registries.equipment.armaments.find(row => row.id === id);
        if (!piece) continue;
        if (piece.kind === 'shield') armorTier = Math.max(armorTier,tier(`armament/${id}`));
        else {
          const itemTier = tier(`armament/${id}`);
          weaponTier = Math.max(weaponTier,itemTier);
          // Under the gear module's `statPoints` (Core, owner 2026-11-17) a tier adds attribute points to the item instead (gameProfileGear.js).
          if (gameModule(run,'gear')?.armorBudget && !gameModule(run,'gear')?.statPoints && itemTier) {
            const ar = upgradeTierBonus(gameModule(run,'equipment'),itemTier) * policy.weaponARPerTier;
            // A magic weapon's tier also raises its spells: the same bonus lands in PR (W25 upgrades, step 1).
            const pr = ItemFamily(run,`armament/${id}`) === 'magic' ? ar : 0; // a category change can make a staff martial, a sword magic
            totals.ar += ar; totals.pr += pr;
            sources.push({name:piece.name || id,kind:'equipment',sourceId:`armament/${id}`,itemId:id,slot,ar,dr:0,pr,ward:0,poise:0,weaponTier:itemTier});
          }
        }
      }
    }
    const ar = gameModule(run,'gear')?.armorBudget ? 0 : weaponTier * policy.weaponARPerTier, dr = gameModule(run,'gear')?.armorBudget ? 0 : armorTier * policy.armorDRPerTier;
    totals.ar += ar; totals.dr += dr;
    if (ar || dr) sources.push({name:'Equipped upgrade tiers',kind:'equipment',sourceId:'configured-upgrades',ar,dr,pr:0,ward:0,poise:0,weaponTier,armorTier});
  }
  return {totals,sources,attributeReceipts,baseEvasionBonus:gear.totals.evasion,basePrecisionBonus:gear.totals.precision};
}
