import assert from 'node:assert/strict';
import { manifestIds } from '../tools/art-source.mjs';
// Step 12: an art path ships when art-manifest.json lists it, not when a tree
// in this checkout holds the file.
const SHIPPED = manifestIds();
import { contentBundle } from '../src/content/index.js';
import { createRegistries, resolveCard } from '../src/model/registries.js';
import { createRunState } from '../src/model/state.js';
import { equipPiece, stampDeck } from '../src/model/loadout.js';
import { itemUpgradeRows, parseItemUpgradeTag, resolveUpgradedEquipment } from '../src/model/itemUpgrades.js';
import { armourMenuAsset, armourArtKey } from '../src/model/paintedOutfitArt.js';
const r = createRegistries(contentBundle);
const owns = { has: () => true };
for (const [id, art, status] of [['frostSpear', 'rimeThrust', 'frost'], ['cinderAxe', 'kilnCleave', 'burn'], ['duskChime', 'vesperWard', 'regen']]) {
  const piece = r.equipment.armaments.find(p => p.id === id);
  assert.ok(piece.dropWeight > 0 && !piece.unlock, `${id}: ordinary weighted discovery`);
  assert.ok(SHIPPED.has(`assets/equipment/icon_${piece.inventoryArtKey}.webp`));
  assert.ok(SHIPPED.has(`assets/equipment/weapon_${piece.artKey}.webp`));
  const run = createRunState({ seed: 17, classId: 'reaver', registries: r });
  assert.ok(equipPiece(r, run.loadout, 'rightHand', 0, id, owns, { inCombat: false, attributes: run.attributes }));
  stampDeck(r, run);
  const refs = run.deck.filter(c => c.grantedBy === id);
  assert.equal(refs.length, 3);
  const ref = refs.find(c => c.cardId === art);
  assert.ok(resolveCard(r, ref).effects.some(e => e.status === status));
  assert.ok(resolveCard(r, { ...ref, upgraded: true }).effects.some(e => e.status === status));
  assert.ok(itemUpgradeRows(r, `armament/${id}`, 1).length > 1);
  // Every advertised card-effect upgrade must reach a real item-lent card.
  // In particular, the signature Art is not a legacy technique-role card.
  const upgradeTargets = itemUpgradeRows(r, `armament/${id}`, 1)
    .filter(row => row.tag.startsWith('card:'))
    .map(row => {
      const descriptor = parseItemUpgradeTag(row.tag);
      assert.equal(descriptor?.kind, 'cardEffect', `${id}: supported authored card upgrade`);
      const targets = refs.filter(card => (card.kitRole || card.equipmentRole) === descriptor.role);
      assert.ok(targets.length, `${id}: ${row.tag} reaches a granted role`);
      return targets.map(card => {
        const effects = resolveCard(r, card).effects.filter(effect => effect.op === descriptor.op);
        assert.equal(effects.length, 1, `${id}: ${row.tag} reaches one effect`);
        return { instanceId: card.instanceId, op: descriptor.op, before: effects[0].amount, delta: row.value };
      });
    }).flat();
  const attack = refs.find(c => c.kitRole === 'attack');
  const before = resolveCard(r, attack).effects.find(e => e.op === 'damage').amount;
  run.itemUpgradeLevels = { [`armament/${id}`]: 1 };
  stampDeck(r, run);
  const after = resolveCard(r, run.deck.find(c => c.instanceId === attack.instanceId)).effects.find(e => e.op === 'damage').amount;
  assert.ok(after > before, `${id}: smithing reaches generated attack`);
  for (const target of upgradeTargets) {
    const card = run.deck.find(card => card.instanceId === target.instanceId);
    const effect = resolveCard(r, card).effects.find(effect => effect.op === target.op);
    assert.equal(effect.amount, target.before + target.delta, `${id}: smithing applies the exact ${target.op} delta`);
  }
}
for (const [classId, id, alias, signature] of [
  ['reaver', 'bastion', 'warden', ['blockCard.cardBlock=+2', 'self.firstTurnSp=-1']],
  ['starseer', 'rimeweave', 'starlit', ['self.resistFrost=+1', 'start.turnWard=+1']],
  ['rogue', 'waywatcher', 'nightveil', ['start.turnReach=+1']],
]) {
  const piece = r.equipment.armour.find(p => p.classId === classId && p.id === id);
  assert.ok(piece.unlock, `${id}: still earned through its unlock`);
  assert.deepEqual(piece.mods, signature, `${id}: current equipment signature`);
  const run = createRunState({ seed: 17, classId, registries: r });
  assert.ok(equipPiece(r, run.loadout, 'armor', 0, id, owns, { inCombat: false, attributes: run.attributes }));
  stampDeck(r, run);
  assert.equal(armourArtKey(classId, id), alias);
  assert.ok(SHIPPED.has(armourMenuAsset(classId, id)));
  assert.ok(SHIPPED.has(`assets/equipment/body_${classId}_${alias}.webp`));
  assert.equal(resolveUpgradedEquipment(r, `armor/${classId}/${id}`, 1).poiseThreshold, piece.poiseThreshold + 1);
}
console.log('PASS content expansion equipment: discovery weights, equip, three-card packages, status Arts, upgrades and reused art');
import { readFileSync } from 'node:fs';
import { armamentIconAsset } from '../src/model/equipmentArt.js';
import { inventoryItemCardModel } from '../src/ui/models/ArmouryModels.js';
import { mountServiceModel } from '../src/ui/models/MountServiceModel.js';
import { smithSelectionModel } from '../src/ui/models/SmithSelectionModel.js';

// Exercise the actual read models used by inventory and both smith services.
for (const id of ['frostSpear', 'cinderAxe', 'duskChime', 'straightSword', 'shortbow']) {
  const piece = r.equipment.armaments.find(p => p.id === id);
  const expected = `assets/equipment/icon_${piece.inventoryArtKey || id}.webp`;
  assert.equal(armamentIconAsset(piece), expected);
  assert.ok(SHIPPED.has(expected));
  const row = { item: piece, id, key: id, name: piece.name, category: 'Weapon', equippedLabels: [] };
  assert.equal(inventoryItemCardModel(row).properties.artAsset, expected);
  const candidate = { itemKind: 'armament', itemId: id, itemRef: `armament/${id}`, currentLevel: 0, nextLevel: 1, mounts: [], affectedCards: [], requirements: [] };
  for (const service of ['extract', 'install']) {
    assert.equal(mountServiceModel(r, { service, candidates: [candidate], stones: 1 }).properties.candidates[0].artAsset, expected);
  }
  assert.equal(smithSelectionModel(r, { candidates: [candidate], stones: 1 }).properties.candidates[0].artAsset, expected);
}
// Screens must share the same identity resolution rather than rebuilding a URL
// from reduced presentation facts (which intentionally do not contain aliases).
for (const [file, count] of [['src/ui/assets.js', 1], ['src/ui/components/armouryPicker.js', 1], ['src/ui/screens/compendium.js', 2]]) {
  const source = readFileSync(file, 'utf8');
  assert.equal(source.split('armamentIconAsset(piece)').length - 1, count, file);
  assert.ok(!source.includes('assets/equipment/icon_${'), `${file}: no bypass of authored alias`);
}
console.log('PASS inventory icon aliases: inventory, extraction, installation, smithing, equipment, compendium and shared card art');
import { skillSchools } from '../src/model/skills.js';
import { rollSkillDraftIds } from '../src/engine/encounters.js';
import { createRng } from '../src/engine/rng.js';

// A weapon's own schools must sustain progression with the other hand empty;
// the class starter must not accidentally provide its missing draft pool.
for (const [id, classId, skillId, school] of [
  ['frostSpear', 'reaver', 'item:blade', 'blade'],
  ['cinderAxe', 'reaver', 'item:blade', 'blade'],
  ['duskChime', 'herald', 'item:magic-focus', 'ritual'],
]) {
  const run = createRunState({ seed: 17, classId, registries: r });
  assert.ok(equipPiece(r, run.loadout, 'leftHand', 0, null, owns, { inCombat: false, attributes: run.attributes }));
  assert.ok(equipPiece(r, run.loadout, 'rightHand', 0, id, owns, { inCombat: false, attributes: run.attributes }));
  const schools = skillSchools(r, run.loadout, skillId);
  assert.ok(schools.includes(school), `${id}: held weapon supplies ${school} school`);
  const draft = rollSkillDraftIds(r, createRng(17), { classId, loadout: run.loadout, skillId, level: 1 });
  assert.ok(draft.length > 0, `${id}: first skill level offers a draft`);
  for (const cardId of draft) {
    const card = r.cards.get(cardId);
    assert.equal(card.class, classId);
    assert.ok(card.tags.some(tag => schools.includes(tag)), `${id}: draft respects held schools`);
  }
}
console.log('PASS new weapon skill schools and first-level drafts in intended classes');
import { applyLevelUp, awardLevelXp, xpToNext as characterXpToNext } from '../src/model/levelup.js';
import { deriveStat } from '../src/model/derivedStats.js';

// Pre-rework signatures remain supported by the pool reconciliation path.
const legacyPoolSignatures = {
  waywatcher: 'self.maxStamina=+1',
  duskChime: 'self.maxMana=+1',
  bastion: 'self.maxStamina=-1',
};
const legacyPoolPiece = piece => legacyPoolSignatures[piece.id]
  ? { ...piece, mods: [legacyPoolSignatures[piece.id]] } : piece;
const poolRegistries = createRegistries({
  ...contentBundle,
  equipment: {
    ...contentBundle.equipment,
    armour: contentBundle.equipment.armour.map(legacyPoolPiece),
    armaments: contentBundle.equipment.armaments.map(legacyPoolPiece),
  },
});

for (const [id, classId, slot, pool] of [
  ['waywatcher', 'rogue', 'armor', 'stamina'],
  ['duskChime', 'herald', 'rightHand', 'mana'],
  ['bastion', 'reaver', 'armor', 'stamina'],
]) {
  const run = createRunState({ seed: 17, classId, registries: poolRegistries });
  assert.ok(equipPiece(poolRegistries, run.loadout, slot, 0, id, owns, { inCombat: false, attributes: run.attributes }));
  stampDeck(poolRegistries, run);
  const maxKey = pool === 'mana' ? 'maxMana' : 'maxStamina';
  const statId = pool === 'mana' ? 'mana' : 'stamina';
  assert.equal(run.equipmentPoolBonuses[maxKey], id === 'bastion' ? -1 : 1);
  const rules = run.derivedStatRuleSnapshot.rules;
  const classDef = poolRegistries.classes.get(run.class);
  const initialMax = run[maxKey];
  const initialDerived = deriveStat(rules, statId, { attributes: run.attributes, classDef, level: run.level.level }).value;
  const deficit = Math.min(2, initialMax);
  run[pool] = initialMax - deficit;
  const bonuses = { ...run.equipmentPoolBonuses };
  for (let level = 2; level <= 6; level++) {
    const beforeMaxima = {
      maxHp: run.maxHp,
      maxMana: run.maxMana,
      maxStamina: run.maxStamina,
      energyMax: run.energyMax,
      drawPerTurn: run.drawPerTurn,
    };
    const receipt = awardLevelXp(poolRegistries, run, characterXpToNext(poolRegistries, run.level.level));
    assert.equal(run.level.level, level);
    const derivedAtLevel = deriveStat(rules, statId, { attributes: run.attributes, classDef, level }).value;
    assert.equal(run[maxKey], initialMax + (derivedAtLevel - initialDerived), `${id}: final equipped maximum at level ${level}`);
    assert.equal(run[maxKey] - run[pool], deficit, `${id}: leveling carries spent ${pool} at level ${level}`);
    assert.deepEqual(run.equipmentPoolBonuses, bonuses, `${id}: leveling preserves signed equipment bonuses`);
    const movedMaxima = Object.keys(beforeMaxima).filter(key => run[key] !== beforeMaxima[key]).length;
    assert.equal(receipt.thresholds, movedMaxima, `${id}: receipt.thresholds matches actual maxima increases at level ${level}`);
  }
  const beforeAssignment = run[maxKey];
  const statRule = rules[statId] || {};
  const assigned = Object.keys(run.attributes).find(attr => Number(statRule[attr]) > 0)
    || Object.keys(run.attributes)[0];
  const attributeBefore = run.attributes[assigned];
  const expectedUnspent = run.level.unspentPoints;
  assert.ok(expectedUnspent >= 1, 'level climb supplies at least one attribute point');
  applyLevelUp(poolRegistries, run, assigned);
  assert.equal(run.level.unspentPoints, expectedUnspent - 1);
  assert.equal(run[maxKey] - run[pool], deficit, `${id}: shrine assignment preserves spent ${pool}`);
  assert.equal(run.attributes[assigned], attributeBefore + 1);
  const derivedAfterPoint = deriveStat(rules, statId, { attributes: run.attributes, classDef, level: run.level.level }).value;
  const derivedBeforePoint = deriveStat(rules, statId, {
    attributes: { ...run.attributes, [assigned]: attributeBefore },
    classDef,
    level: run.level.level,
  }).value;
  assert.equal(run[maxKey], beforeAssignment + (derivedAfterPoint - derivedBeforePoint), `${id}: the governing attribute matches derived stat JSON`);
}
console.log('PASS level gains preserve positive and negative equipment pool deficits through the level-six increase');
