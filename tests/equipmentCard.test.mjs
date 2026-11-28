import { GearVocabularyEnabled } from '../src/model/gearEffects.js';
import { parseMod } from '../src/model/loadout.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { manifestIds } from '../tools/art-source.mjs';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { equipmentCardModel, equipmentCardTokens } from '../src/model/equipmentCard.js';
import { armourMenuAsset } from '../src/model/paintedOutfitArt.js';
import { armamentIconAsset } from '../src/model/equipmentArt.js';
import { core2Registries } from './helpers/core2.mjs';
import { legacyGearRegistries } from './helpers/legacy-gear.mjs';
const r = createRegistries(contentBundle);

test('current Staff inspector shows configured stats and no Prepared Mana cut (Initiate tags own it)', () => {
  const current = core2Registries(), piece = current.equipment.armaments.find(p => p.id === 'wyrmhornStaff');
  const m = equipmentCardModel(current, piece), labels = m.bonuses.map(b => b.label);
  assert.ok(!labels.some(label => /Prepared stance: -1 MP/.test(label)), 'staffs carry no type-level Prepared cut');
  assert.ok(m.facts.some(f => f.label === 'intelligence' && f.value === 1), 'rare staff configured attribute receipt remains');
  assert.ok(!m.typeExplanation.includes('every spell'), 'classification copy must not claim unconditional Focus');
  assert.ok(m.bonuses.every(b => !b.value.includes('=') && !b.label.includes('@')), 'no raw modifier strings');
});

test('current Hammer inspector shows Smash Poise damage with its signature Vulnerable trait', () => {
  const current = core2Registries(), piece = current.equipment.armaments.find(p => p.id === 'warhammer');
  const labels = equipmentCardModel(current, piece).bonuses.map(b => b.label);
  assert.ok(labels.includes('Smashes: +1 Poise damage'));
  assert.ok(labels.includes('Smashes: apply 1 Vulnerable'));
});

test('current Heavy inspector keeps configured stats and adds group Poise bonus once', () => {
  const current = core2Registries(), piece = current.equipment.armour.find(p => p.id === 'wayfarerPlate' && p.classId === 'reaver');
  const m = equipmentCardModel(current, piece), labels = m.bonuses.map(b => b.label);
  assert.ok(labels.includes('6 Poise.'));
  assert.equal(labels.filter(label => label === '+2 Poise').length, 1);
  assert.equal(m.facts.find(f => f.label === 'Poise').value, 6, 'group bonus is additional to the configured item receipt');
});

test('Light and Medium signature conditions name the stance', () => {
  const current = core2Registries();
  for (const [id, stance, status] of [['nightveil', 'Defend', 'Evade'], ['duelist', 'Counter', 'Counter']]) {
    const piece = current.equipment.armour.find(p => p.id === id);
    assert.ok(equipmentCardModel(current, piece).bonuses.some(b => b.label === `End of turn in ${stance} stance: +1 ${status}`));
  }
});

test('an absent-version inspector preserves its legacy configured output without type or signature leakage', () => {
  const old = legacyGearRegistries(core2Registries());
  const staffPiece = old.equipment.armaments.find(p => p.id === 'ashStaff');
  const staff = equipmentCardModel(old, staffPiece);
  assert.deepEqual(staff.bonuses, []);
  assert.equal(staff.typeExplanation, staffPiece.itemTypes.map(type => old.tags.find(tag => tag.id === type.tag)?.blurb).filter(Boolean).join(' '), 'legacy classification still reads its authored tag blurbs');
  const plate = equipmentCardModel(old, old.equipment.armour.find(p => p.id === 'wayfarerPlate' && p.classId === 'reaver'));
  assert.deepEqual(plate.bonuses.map(b => b.label), ['6 Poise.']);
  assert.ok(!JSON.stringify(plate.bonuses).includes('Thorns'));
});
test('every canonical equipment item has complete card facts, bonuses and available painted identity', () => {
  for (const p of [...r.equipment.armaments, ...r.equipment.armour]) {
    const m = equipmentCardModel(r, p);
    assert.equal(m.name, p.name);
    assert.equal(m.bonuses.length, p.mods.filter(raw => GearVocabularyEnabled(r, r.equipment.modFields[parseMod(raw).field]) && !(p.kind === 'armor' && /^defend\.block=[+-]/.test(raw))).length);
    assert.equal(m.tags.length, p.tags.length);
    assert.ok(m.facts.every(f => Number.isFinite(f.value) && f.explanation));
    assert.ok(m.bonuses.every(b => b.explanation && !b.label.includes('undefined')));
    assert.ok(manifestIds().has(p.kind === 'armor' ? armourMenuAsset(p.classId,p.id) : armamentIconAsset(p)), p.id);
  }
});
test('modifier copy preserves assignment versus signed changes and authored mechanics', () => {
  const p = r.equipment.armaments[0];
  const m = equipmentCardModel(r, {...p, mods:['strike.hits=3','strike.damage=-2','self.strength=+1','power.potency=+2']});
  assert.match(m.bonuses[0].label,/Set to 3 Hits/);
  assert.match(m.bonuses[1].label,/-2 Damage/);
  assert.match(m.bonuses[2].label,/\+1 starting Strength/);
  assert.match(m.bonuses[3].explanation,/Every number on the card/);
  assert.match(equipmentCardModel(r,r.equipment.armour[0]).facts.find(f => f.label === 'Poise').explanation,/displayed only/);
});
test('requirements and hybrid item types retain authored identity', () => {
  const greatsword=r.equipment.armaments.find(p=>p.id==='greatsword');
  const m=equipmentCardModel(r,greatsword);
  // The card prints the authored minimum (equipmentRequirements.csv), whatever it is.
  assert.match(m.requirement,new RegExp(String.raw`STR ${greatsword.requirements.attributes.strength}(?!\d)`));
  const hybrid=equipmentCardModel(r,r.equipment.armaments.find(p=>p.id==='parryDagger'));
  assert.match(hybrid.type,/Blade \/ Shield/);
  assert.match(hybrid.typeExplanation,/Blade/);
});

test("default card layout preserves artwork and keeps all regions within the frame", () => {
  const tokens = equipmentCardTokens();
  assert.equal(tokens.heights.art, 270);
  assert.ok(tokens.heights.effects >= 54);
  assert.ok(Object.values(tokens.heights).every(height => height > 0));
  assert.ok(Object.values(tokens.heights).reduce((sum, height) => sum + height, 0) <= tokens.budget);
});

test('a card with no tag badges gives the tag row to the effect row, never to the artwork', () => {
  const full = equipmentCardTokens();
  const bare = equipmentCardTokens(undefined, { collapse: ['tags'] });
  assert.equal(bare.heights.tags, 0);
  assert.equal(bare.heights.art, full.heights.art);
  assert.ok(bare.heights.effects > full.heights.effects);
  assert.ok(Object.values(bare.heights).reduce((sum, height) => sum + height, 0) <= bare.budget + 1e-9);
});

test('compact horizontal fact lines and omitted empty regions return vertical room to effects', () => {
  const full = equipmentCardTokens();
  const compact = equipmentCardTokens(undefined, { omit: ['tags'], regionMinPx: { facts: 20 } });
  const noFacts = equipmentCardTokens(undefined, { omit: ['facts', 'tags'] });
  assert.equal(compact.heights.facts, 20);
  assert.equal(compact.heights.tags, undefined);
  assert.ok(compact.heights.effects > full.heights.effects + 30);
  assert.equal(noFacts.heights.facts, undefined);
  assert.ok(noFacts.heights.effects > compact.heights.effects + 20);
});

// THE READING DOOR'S LEVEL IS NOT THE CALLER'S TO SET (Copilot review, #1127).
// `renderEquipmentInspection` spread `options` AFTER its own `level: 'inspect'`,
// so a caller handing a level down overrode it — and `collectibleCard.js`
// forwards `{ ...options }` verbatim, which is a live path for it. The result
// was a card inspected at browsing size with its text cut: the exact defect the
// sizing work closes. Asserted on the source rather than through a DOM, because
// the fault was the ORDER of two keys in one object literal and that is what has
// to stay put.
test('the inspect door pins its own level, whatever a caller forwards through options', () => {
  const source = readFileSync(new URL('../src/ui/components/equipmentCard.js', import.meta.url), 'utf8');
  const call = source.match(/export function renderEquipmentInspection[\s\S]*?renderEquipmentCard\([^;]*?\);/);
  assert.ok(call, 'renderEquipmentInspection still calls renderEquipmentCard');
  const spreadAt = call[0].indexOf('...options');
  const levelAt = call[0].indexOf("level: 'inspect'");
  assert.ok(spreadAt >= 0 && levelAt >= 0, 'the door still spreads options and sets its own level');
  assert.ok(levelAt > spreadAt,
    "level: 'inspect' must come AFTER ...options so a forwarded level cannot override the reading door");
});

test('armor defend.block shows additive defense bonuses once and preserves other effects', () => {
 const m = equipmentCardModel(r, {...r.equipment.armour[0], mods:['defend.block=+2','self.maxHp=+4']});
 // Owner 2026-11-18 (§8): DR is gone, so the additive defend.block bonus reads as Block.
 assert.equal(m.facts[0].label, 'Block');
 assert.equal(m.facts[0].value, 2);
 assert.equal(m.bonuses.length, 1);
 assert.match(m.bonuses[0].label, /4/);
});

test('an armament card shows the weight it adds to equip load, itemWeightScale applied', async () => {
  const { pieceWeight } = await import('../src/model/statProjection.js');
  const piece = r.equipment.armaments.find(p => p.id === 'straightSword');
  const weight = equipmentCardModel(r, piece).facts.find(f => f.label === 'Weight');
  assert.equal(weight.value, pieceWeight(piece));
  assert.notEqual(weight.value, piece.weight, 'the authored weight is on the pre-lean scale; the card shows the load');
});
