import { gameModule, gameContent } from './gameProfile.js';
import { resolveGearItem, upgradeTierBonus } from '../../engine/kernel/gameConfig.js';
import { parseMod } from './loadout.js';
import { GearIdOf } from './gearIds.js';
import { GearTypeEffectsEnabled, GearTypeDefaultsEnabled, GearVocabularyEnabled, GearPieceMods, GearModText, GearTypeRow } from './gearEffects.js';
import { pieceWeight } from './statProjection.js';
import { balance } from '../content/balance.js';
import { ItemRankOf, ItemRankBadge } from './itemRank.js';
import { breakPropertyText } from './breakMeter.js';
import { AffinityTags as affinityTags } from './elementAffinity.js';
import { AttributeIdsOf } from './attributeIds.js';
import { NamedTriggerLines } from './equipmentTriggerLines.js';

/**
 * What a resolved armour or shield piece provides, as a short sentence: its rating values first ("3 Poise."), then
 * its attribute grants spelled out ("Gain 1 Dexterity and 1 Constitution."). A piece with nothing concrete to state
 * shows its authored flavour line instead; the rank / points receipt is never the body (owner, 2026-11-18).
 * One formatter for every face that draws this card (reward door, shop, Armoury, inspection).
 */
export function GearEffectText(registries, values, labels, flavor) {
  const attributeIds = AttributeIdsOf(registries);
  const entries = Object.entries(values || {}).filter(([, n]) => Number.isFinite(n) && n !== 0);
  const ratings = entries.filter(([id]) => !attributeIds.includes(id)).map(([id, n]) => `${n} ${labels[id] || id}`);
  const grants = entries.filter(([id]) => attributeIds.includes(id) && values[id] > 0)
    .map(([id, n]) => `${n} ${registries.attributes?.get?.(id)?.label || id[0].toUpperCase() + id.slice(1)}`);
  const sentences = [];
  if (ratings.length) sentences.push(`${ratings.join(', ')}.`);
  if (grants.length) sentences.push(`Gain ${grants.length > 1 ? `${grants.slice(0, -1).join(', ')} and ${grants[grants.length - 1]}` : grants[0]}.`);
  if (!sentences.length) {
    const text = flavor || 'No flavor text authored.';
    return { text, explanation: text };
  }
  const text = sentences.join(' ');
  return { text, explanation: `Granted while equipped. ${text}` };
}

/** Authored facts only; live comparison and smithing receipts stay beside this card. */
export function equipmentCardModel(registries, piece) {
  const armor = piece.kind === 'armor';
  const tags = [...new Set([...(piece.tags || []), ...(gameModule(registries, 'effects')?.fixCoreVersion === 1 ? piece.propertyTags || [] : [])])];
  // Elemental affinity (SPEC 4.7): N element tags, one per count, so they are added after the de-duplication.
  tags.push(...affinityTags(piece));
  const tag = id => (registries.tags || []).find(row => row.id === id);
  const className = armor ? (piece.sharedSet ? 'All classes' : registries.classes.get(piece.classId)?.name || piece.classId) : '';
  const types = (piece.itemTypes || []).map(t => t.label).join(' / ');
  const type = armor ? `Armour · ${className}` : piece.kind === 'weapon' ? `Weapon · ${types}` : piece.kind === 'staff' ? `Staff · ${types}` : types || piece.kind;
  const field = (label, value, explanation) => ({ label, value, explanation });
  let facts = armor
    ? [field('Block', (piece.mods || []).map(parseMod).filter(m => m.prefix === 'defend' && m.field === 'block' && m.mode !== 'set').reduce((n, m) => n + m.value, 0), 'Armour bonus to Defense cards: adds this much Block. This is not damage reduction.'), field('Poise', piece.poiseThreshold, 'Authored player Poise threshold contribution. Currently displayed only: players do not receive Poise damage. This is separate from enemy Stagger.')]
    : [field('Weight', pieceWeight(piece), 'Weight contributed by this equipped item to equip load. Total load and capacity determine your Weight Class.')];
  let bonuses = (piece.mods || []).filter(raw => { const m = parseMod(raw); return GearVocabularyEnabled(registries, registries.equipment.modFields[m.field]) && !(armor && m.prefix === 'defend' && m.field === 'block' && m.mode !== 'set'); }).map(raw => {
    const mod = parseMod(raw);
    const spec = registries.equipment.modFields[mod.field];
    const target = mod.prefix === 'self' ? '' : mod.prefix === 'power' ? 'Class power: ' : `${mod.prefix[0].toUpperCase()}${mod.prefix.slice(1)}: `;
    const value = mod.mode === 'set' ? `Set to ${mod.value}` : `${mod.value >= 0 ? '+' : ''}${mod.value}`;
    const label = spec.apply === 'startStatus' ? `starting ${spec.label}` : mod.field === 'poise' ? 'poise damage' : spec.label;
    return field(`${target}${value} ${label}`, raw, `${mod.mode === 'set' ? 'Replaces the value' : 'Adjusts the value'} ${mod.prefix === 'self' ? 'on the wearer' : `on ${mod.prefix === 'power' ? 'the class power card' : mod.prefix}`}. ${spec.blurb}`);
  });
  const configuredGear = gameModule(registries,'gear');
  let resolvedValues = null;
  const item = configuredGear?.armorBudget && (gameContent(registries,'gear') || []).find(row =>
    (row.source?.id || row.id) === (GearTypeEffectsEnabled(registries) ? GearIdOf(piece) : piece.id) && (row.kind === 'armor') === armor && (!row.classes || row.classes.includes(piece.classId)));
  if (item) {
    const receipt = resolveGearItem(item,configuredGear,{rank:(item.rank ?? 1)+upgradeTierBonus(gameModule(registries,'equipment'),piece.upgradeLevel || 0)});
    resolvedValues = receipt.values;
    const labels = {hp:'HP',mp:'Mana',sp:'Stamina',ar:'STR',dr:'DEX',poise:'Poise',ward:'Ward',evasion:'Evasion',precision:'Precision'};
    // A weapon's tier adds weaponARPerTier AR on top of its pool (the rating receipt's rule), except under `statPoints`,
    // where the tier is attribute points already in the receipt (owner, 2026-11-17).
    const tierAR = !armor && piece.kind !== 'shield' && !configuredGear.statPoints ? upgradeTierBonus(gameModule(registries,'equipment'),piece.upgradeLevel || 0) * (gameModule(registries,'equipment')?.upgradeBonuses?.weaponARPerTier || 0) : 0;
    facts = Object.entries(receipt.values).map(([id,value])=>[id,id === 'ar' ? value + tierAR : value]).filter(([,value])=>value !== 0).map(([id,value])=>field(labels[id] || id,value,
      id === 'ar' && tierAR ? `${receipt.points[id]} stat-budget point(s) × ${configuredGear.pointValues[id]} + ${tierAR} from Smith tier ${piece.upgradeLevel} = ${value} equipped STR.`
        : `${receipt.points[id]} stat-budget point(s) × ${configuredGear.pointValues[id]} = ${value} equipped ${labels[id] || id}.`));
    const effect = GearEffectText(registries, receipt.values, labels, piece.blurb);
    bonuses = armor || piece.kind === 'shield' ? [field(effect.text, effect.text, effect.explanation)] : [];
  }
  const typeEffects = GearTypeEffectsEnabled(registries), typeRow = GearTypeDefaultsEnabled(registries) ? GearTypeRow(piece) : null;
  if (typeEffects) {
    // Keep resolved item stats, then show the same type/group and signature rules the runtime reads.
    // A pool mod replaced by a nonzero configured pool is already represented by that receipt.
    const rules = GearPieceMods(piece, GearTypeDefaultsEnabled(registries)).flatMap((raw, index) => {
      const mod = parseMod(raw), spec = mod && registries.equipment.modFields[mod.field];
      if (!spec) return [];
      const pool = {maxHp:'hp',maxMana:'mp',maxStamina:'sp'}[spec.apply];
      if (pool && (resolvedValues?.[pool] || 0) > 0) return [];
      const text = GearModText(registries, raw);
      const source = index < (piece.marchTypeCount ?? typeRow?.mods.length ?? 0) ? `${typeRow.label} ${typeRow.group ? 'group' : 'type'}` : 'Item signature';
      return [field(text, text, `${source}. ${spec.blurb}`)];
    });
    bonuses = [...(item ? bonuses : []), ...rules];
  }
  // A piece that names its triggers prints those lines, as the Armoury does, and no type defaults.
  const namedLines = NamedTriggerLines(piece);
  if (namedLines.length) bonuses = namedLines.map(line => field(line, line, line));
  const requirements = Object.entries(piece.requirements?.attributes || {}).map(([id, value]) => `${registries.attributes.get(id)?.shortLabel || id} ${value}`).join(' · ');
  const itemKind = armor ? 'armour' : 'weapon';
  const rank = ItemRankOf(itemKind, piece, piece.classId);
  const rankBadge = ItemRankBadge(itemKind, piece, piece.classId);
  return { id: piece.id, name: piece.name, armor, type, facts, bonuses, rank, rankBadge,
    tags: tags.map(id => field(tag(id)?.label || id, id, registries.breakMeterVersion === 1 ? breakPropertyText(registries, id) || tag(id)?.blurb || 'Authored equipment classification.' : tag(id)?.blurb || 'Authored equipment classification.')),
    typeExplanation: typeEffects ? `${typeRow?.label || type}. Compatibility is determined by the equipment position.`
      : (piece.itemTypes || []).map(t => tag(t.tag)?.blurb).filter(Boolean).join(' ') || `${type}. Compatibility is determined by the equipment position.`,
    flavor: piece.blurb || 'No flavor text authored.',
    requirement: requirements ? `Requires ${requirements}` : armor ? `${className} outfit` : 'Either hand',
    requirementExplanation: requirements ? `Minimum attributes to use this item: ${requirements}. The live equip action checks current requirements.` : armor ? `An armour set for ${className}.` : 'No minimum attributes authored. Hand placement still follows slot compatibility and two-handed restrictions.',
    rarity: piece.rarity || 'Armour set',
    accent: piece.kind === 'staff' ? '#87b5d0' : piece.kind === 'shield' && types.includes('Blade') ? '#aebdc6' : '#d0ac5d',
  };
}


/**
 * The face's geometry and type scale, derived from balance.ui.equipmentCard.
 *
 * ROWS ARE SOLVED, NOT WRITTEN DOWN. The old face carried seven pixel values in
 * the stylesheet; whatever overflowed was cut wherever the row ended, which is
 * how a player came to read the flavour line in full while the class-power
 * bonus was sliced through the middle. Here each region declares a floor and a
 * priority, the floors are laid down first, and only what is genuinely spare is
 * shared out by `grow`. If the floors alone do not fit, the region with the
 * LOWEST priority gives up its slack first — so flavour shrinks before the
 * bonuses do, which is the ordering the config states out loud.
 *
 * Type sizes are emitted as clamps rather than fixed pixels so a long line
 * shrinks to stay whole instead of being cut. `idealCh` is expressed against
 * the card's own width, so the face scales with the card and not the viewport.
 */
export function equipmentCardTokens(config = balance.ui.equipmentCard, { collapse = [], omit = [], regionMinPx = null } = {}) {
  const { text, frameWidthPx, frameHeightPx, paddingPx, gapPx } = config;
  // COLLAPSE AND OMIT ARE NOT THE SAME THING, and the difference is the whole
  // value of the presentation levels (src/model/cardFields.js).
  //
  //   COLLAPSE — the card HAS this region and has nothing to put in it (a
  //   relic or potion has no tag badges). The row still exists, because the
  //   face still has that many landmarks; it just takes no floor, so its
  //   height is spare for the regions that grow.
  //
  //   OMIT — this level does not say this at all. The row is GONE: no floor,
  //   no growth, no gap on either side of it, and no element in the DOM. That
  //   last part is not an optimisation. A region hidden with `display:none`
  //   still costs a row in this budget, so a glance card would be the same
  //   card with holes in it rather than a genuinely larger-typed one; and a
  //   screen reader must not announce a field the player cannot see.
  //
  // So `omit` leaves `order` before anything is measured, which is what
  // returns its pixels — and its gaps — to the regions that remain.
  const regions = Object.fromEntries(Object.entries(config.regions)
    .filter(([key]) => !omit.includes(key))
    .map(([key, spec]) => {
      if (collapse.includes(key)) return [key, { ...spec, minPx: 0, grow: 0 }];
      const overrideMin = regionMinPx && Number.isFinite(regionMinPx[key]) ? regionMinPx[key] : null;
      return [key, overrideMin != null ? { ...spec, minPx: overrideMin } : spec];
    }));
  const order = Object.keys(regions);
  const gaps = gapPx * Math.max(0, order.length - 1);
  const budget = frameHeightPx - paddingPx * 2 - gaps;
  const floors = order.reduce((sum, key) => sum + regions[key].minPx, 0);

  const height = {};
  if (floors <= budget) {
    // Room to spare: hand it out by `grow`, leaving anything unclaimed unspent
    // rather than stretching a region that did not ask to be stretched.
    const growth = order.reduce((sum, key) => sum + (regions[key].grow || 0), 0);
    const spare = budget - floors;
    for (const key of order) {
      const share = growth ? (spare * (regions[key].grow || 0)) / growth : 0;
      height[key] = regions[key].minPx + share;
    }
  } else {
    // Over budget: take the shortfall from the least important regions first,
    // and never take a region below its own floor's half — a row that has
    // collapsed to nothing is not a smaller row, it is a missing one.
    let debt = floors - budget;
    for (const key of order) height[key] = regions[key].minPx;
    for (const key of [...order].sort((a, b) => regions[a].priority - regions[b].priority)) {
      if (debt <= 0) break;
      const give = Math.min(debt, regions[key].minPx / 2);
      height[key] -= give;
      debt -= give;
    }
  }

  const rows = order.map(key => `${+height[key].toFixed(2)}px`).join(' ');
  // The authored clamp scales with the card; the floor keeps it readable on the
  // glass after the frame's own transform has shrunk it.
  const clamp = spec => {
    const scaled = `clamp(${spec.minPx}px, ${spec.idealCh}cqw, ${spec.maxPx}px)`;
    return spec.floorPx ? `max(${scaled}, calc(${spec.floorPx}px / var(--card-scale, 1)))` : scaled;
  };
  const type = Object.fromEntries(Object.entries(text).map(([key, spec]) => [key, clamp(spec)]));
  return { rows, type, frameWidthPx, frameHeightPx, paddingPx, gapPx,
    bonusMaxLines: config.bonusMaxLines, info: config.info,
    /** The regions that got a row, in order — what the renderer must emit. */
    regions: order,
    /** Exposed so a gate can assert the solver honoured the declared floors. */
    heights: height, budget };
}
