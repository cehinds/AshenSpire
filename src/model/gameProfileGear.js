import { gameModule, gameContent } from './gameProfile.js';
import { DeckAttributeBonuses } from './cardUpgrade.js';
import { resolveGearItem, upgradeTierBonus } from '../../engine/kernel/gameConfig.js';
import { ItemStatBonus } from './itemPicks.js';
import { ClassLevelAttributeBonus } from './classLevelBonus.js';
import { GearIdOf } from './gearIds.js';
import { GearSummary, GearTypeEffectsEnabled } from './gearEffects.js';
import { AttributeIdsOf, DefaultAttributeIds } from './attributeIds.js';
import { ClassCardAttributeBonus } from '../../engine/kernel/classCardBonus.js';
const BASE_STATS = ['hp','mp','sp','poise','ward','evasion','precision'];
// A single resolved-value path. Points are never also granted as raw bonuses.
export function gameProfileEquipmentReceipt(registries, run) {
  const settings = gameModule(run,'gear');
  const stats = [...BASE_STATS, ...AttributeIdsOf(registries)];
  const totals = Object.fromEntries(stats.map(id=>[id,0])), sources = [];
  if (settings?.mode !== 'configured' || !settings.armorBudget || !run.loadout) return { totals, sources };
  const catalog = gameContent(run,'gear') || [];
  for (const [slot, sets] of Object.entries(run.loadout.sets || {})) {
    const id = sets[run.loadout.active?.[slot] || 0];
    if (!id) continue;
    const armor = slot === 'armor';
    // A class's starting outfit row (`default`) names its gear item in the outfit's `gearId` column (owner, 2026-11-18), so the
    // starting armour adds the Poise and attribute points the item carries.
    const gearId = armor && GearTypeEffectsEnabled(run) ? GearIdOf((registries?.equipment?.armour || []).find(row => row.classId === run.class && row.id === id)) || id : id;
    const item = catalog.find(item => (item.source?.id || item.id) === gearId && (item.kind === 'armor') === armor && (!item.classes || item.classes.includes(run.class)));
    if (!item) continue;
    const sourceId = armor ? `armor/${run.class}/${id}` : `armament/${id}`;
    const tier = run.itemUpgradeLevels?.[sourceId] || 0;
    const resolved = resolveGearItem(item, settings, {rank: (item.rank ?? 1) + upgradeTierBonus(gameModule(run,'equipment'), tier)});
    // The Blacksmith's picks and the item's properties add stat points on top (W25 step 4).
    const values = { ...resolved.values };
    for (const [key, n] of Object.entries(ItemStatBonus(run, sourceId))) values[key] = (values[key] || 0) + n;
    for (const key of stats) totals[key] += values[key] || 0;
    sources.push({ name:item.name.replace(/_/g,' '), kind:'equipment', sourceId, slot, itemId:item.id, ...values, resolved });
  }
  // Owner, 2026-11-18: a piece's type or group base (Heavy +5 Poise, robes +3 DEX ...) adds stat points on top of its item points.
  const base = GearSummary(registries, run.loadout, run.class, run).statPoints;
  for (const key of stats) if (base[key]) { totals[key] += base[key]; sources.push({ name: 'Equipment type', kind: 'equipment', sourceId: `type/${key}`, itemId: 'type', [key]: base[key] }); }
  // A held relic's properties are stat points too (a relic has no gear row, so nothing else adds them).
  for (const id of run.relics || []) {
    const bonus = ItemStatBonus(run, `relic/${id}`);
    if (!Object.keys(bonus).length) continue;
    for (const key of stats) totals[key] += bonus[key] || 0;
    sources.push({ name:id, kind:'relic', sourceId:`relic/${id}`, itemId:id, ...bonus });
  }
  return { totals, sources };
}
export function gameProfileEffectiveAttributes(registries, run, attributes = run.allocatedAttributes ?? run.player?.allocatedAttributes ?? run.attributes) {
  const gear = gameProfileEquipmentReceipt(registries,run);
  // Run-long INT / WIS upgrades on the cards in the deck (W25-L), read here so the sheet, the ratings and a fight all price the same attributes.
  const deck = DeckAttributeBonuses(run.deck);
  // The class bonus of every odd character level (model/classLevelBonus.js).
  const level = ClassLevelAttributeBonus(run);
  // The class card is a passive: it counts while the class is worn.
  const classCard = run.classUnequipped ? {} : ClassCardAttributeBonus(registries?.classes?.get?.(run.class), id => registries?.cards?.get?.(id), registries?.balance?.cardTypes);
  return Object.fromEntries(Object.entries(attributes || {}).map(([id,value])=>[id,value+(gear.totals[id] || 0)+(deck[id] || 0)+(level[id] || 0)+(classCard[id] || 0)]));
}
