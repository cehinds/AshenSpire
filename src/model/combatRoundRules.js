// src/model/combatRoundRules.js — round Accuracy and armour Evasion, read from the round tables.

// Pure: no DOM, no randomness. src/engine/combatRounds/resolver.js re-exports them.

// floor(1*STR + 1*DEX + 0.5*WIS + 0.5*INT)
function attributeBonus(attrs = {}) {
  const v = (k) => {
    const n = Number(attrs[k] ?? 0);
    return Number.isFinite(n) ? n : 0;
  };
  return Math.floor(1 * v('STR') + 1 * v('DEX') + 0.5 * v('WIS') + 0.5 * v('INT'));
}

// Attack tags that change accuracy (DESIGN.md, Hit roll). Other tags add nothing.
const ATTACK_TAG_ACCURACY = Object.freeze({ quick: 1, telegraphed: -2 });

// Accuracy = floor(STR + DEX + WIS/2 + INT/2) + floor(level / 5) + attack tag
// (DESIGN.md, Hit roll). `accuracy` is any extra flat bonus, and a plain numeric
// accuracy works on its own. The attribute term is attributeBonus().
function accuracyFor({ attrs = {}, level = 0, tags = [], accuracy = 0 } = {}) {
  const lvl = Number(level ?? 0);
  let tagMod = 0;
  for (const t of Array.isArray(tags) ? tags : []) {
    if (Object.hasOwn(ATTACK_TAG_ACCURACY, t)) tagMod += ATTACK_TAG_ACCURACY[t];
  }
  const flat = Number(accuracy ?? 0);
  return attributeBonus(attrs)
    + (Number.isFinite(lvl) ? Math.floor(lvl / 5) : 0)
    + tagMod
    + (Number.isFinite(flat) ? flat : 0);
}

// A numeric CSV cell. A blank or missing cell is NaN, not 0, so it is rejected.
function evasionCell(cell) {
  return cell == null || cell.trim() === '' ? NaN : Number(cell);
}

// Parses evasion-armor.csv (armor,base,dexCap) into a Map from armor name to
// { base, dexCap } (DESIGN.md, Hit roll). A blank base or dexCap cell throws.
function parseEvasionArmor(text) {
  const lines = String(text).split('\n').map((l) => l.trim()).filter(Boolean);
  const header = (lines.shift() ?? '').split(',').slice(0, 3).join(',');
  if (header !== 'armor,base,dexCap') throw new TypeError('evasion-armor.csv: unexpected header');
  const table = new Map();
  for (const line of lines) {
    const [armor, baseCell, capCell] = line.split(',');
    const base = evasionCell(baseCell);
    const dexCap = evasionCell(capCell);
    if (!Number.isFinite(base) || !Number.isFinite(dexCap)) {
      throw new TypeError(`evasion-armor.csv: bad row "${line}"`);
    }
    table.set(armor, { base, dexCap });
  }
  return table;
}

// Evasion (DESIGN.md, Hit roll): armor base + min(DEX - 1, armor DEX cap) + shield
// + card bonus + `evasion` (any extra flat bonus). `tables` is { armor, cards }
// from parseEvasionArmor and parseEvasionCards. The inputs are evasionArmor,
// dex, shield and evasionCard. They are not the action's `armor` and `card`,
// which are speed-table ids. A missing evasionArmor counts as Cloth. A missing
// dex takes attrs.DEX, and a missing DEX adds nothing. The DEX term is never negative. A buckler adds
// 1 and any other shield adds 0. An evasionCard not in the table throws, like an
// unknown armor.
// Owner rule (2026-10-11): the armor formula also runs when attrs.DEX is present,
// so a side with attrs.DEX and no armor, shield, card or dex counts as Cloth.
// Cloth works with no tables: a missing Cloth row falls back to the built-in
// { base: 0, dexCap: 4 }. Any other unknown armor name still throws.
// With none of evasionArmor, dex, shield, evasionCard or attrs.DEX given, the
// result is the plain `evasion` number, so existing callers are unchanged.
const SHIELD_EVASION = Object.freeze({ buckler: 1 });
const BUILTIN_CLOTH = Object.freeze({ base: 0, dexCap: 4 });

function evasionFor({ evasionArmor, dex, shield, evasionCard, attrs, evasion = 0 } = {}, tables = {}) {
  const flat = Number(evasion ?? 0);
  const extra = Number.isFinite(flat) ? flat : 0;
  if (evasionArmor == null && dex == null && shield == null && evasionCard == null && attrs?.DEX == null) return extra;
  const armorName = evasionArmor ?? 'Cloth';
  const row = tables?.armor?.get(armorName) ?? (armorName === 'Cloth' ? BUILTIN_CLOTH : undefined);
  if (!row) throw new RangeError(`unknown armor "${armorName}"`);
  // A missing dex takes attrs.DEX, and a missing attrs.DEX counts as 1 (adds 0).
  const dexNum = Number(dex ?? attrs?.DEX ?? 1);
  const dexTerm = Math.max(0, Math.min(dexNum - 1, row.dexCap)) || 0;
  const shieldBonus = shield != null && Object.hasOwn(SHIELD_EVASION, shield) ? SHIELD_EVASION[shield] : 0;
  let cardBonus = 0;
  if (evasionCard != null) {
    // Card names are case-sensitive, as in evasion-cards.csv. An unknown card throws.
    if (!tables?.cards?.has(evasionCard)) throw new RangeError(`unknown evasion card "${evasionCard}"`);
    cardBonus = tables.cards.get(evasionCard);
  }
  return row.base + dexTerm + shieldBonus + cardBonus + extra;
}

export const AttributeBonus = attributeBonus;
export { ATTACK_TAG_ACCURACY };
export const AccuracyFor = accuracyFor;
export const ParseEvasionArmor = parseEvasionArmor;
export { SHIELD_EVASION };
export const EvasionFor = evasionFor;
