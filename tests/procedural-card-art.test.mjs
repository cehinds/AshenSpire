import test from 'node:test';
import assert from 'node:assert/strict';
import { proceduralCardArt, PROCEDURAL_BACKGROUND_COLORS } from '../src/ui/proceduralCardArt.js';
import { cardArtLayersHtml } from '../src/ui/cardArtLayers.js';
import { combatStatusPresentationRegistries } from '../src/ui/models/CombatStatusPresentationModel.js';
import { layeredCardArtCatalog as base } from '../src/content/layeredCardArt.generated.js';
import { reviewedCardArtCatalog as reviewed } from '../src/content/reviewedCardArt.generated.js';
import { proceduralDefinitionArt } from '../src/ui/cardArtComposition.js';
import { playingCardArt, playingCardArtwork } from '../src/ui/cardArtwork.js';
import { illustratedArtwork } from '../src/ui/components/illustratedCard.js';
import { renderCard, refreshCard } from '../src/ui/components/card.js';
import { applyCardArtStyle, resolveCardArtStyle } from '../src/ui/cardArtStyle.js';
import { contentBundle } from '../src/content/index.js';
import { createRegistries } from '../src/model/registries.js';
import { withModalDom } from './helpers/dom.mjs';
import { readFileSync } from 'node:fs';
import { CARD_COMPONENTS } from '../src/content/cardComponents.generated.js';
import { resolveGameProfile, applyGameProfileToContent, bindGameProfileRegistries, validateGameProfileSnapshot } from '../src/model/gameProfile.js';
import { gunzipSync } from 'node:zlib';
import { createRunState } from '../src/model/state.js';
import { playingCardDefinition } from '../src/model/playingCard.js';
import { optionRowList } from '../src/ui/components/optionRowList.js';
import { restoreArtPlaceholders } from '../src/ui/artFallback.js';

const recipe = (type = 'attack', tags = ['camp:physical'], rank = 1) => proceduralCardArt({ type, tags, rank });
const modifierSprites = art => art.componentArt.sprites.filter(sprite => sprite.id.startsWith('modifier-'));

test('configured stat cutouts render with fixed neutral objects and light directional accents in both camps', () => {
  const config = reviewed.proceduralModifiers;
  const before = JSON.stringify(config);
  assert.deepEqual(Object.keys(config.stats), ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom',
    'hp', 'mp', 'poise', 'damage', 'sp', 'handsize', 'gold', 'xp']);
  assert.deepEqual(Object.fromEntries(Object.entries(config.stats).map(([stat, entry]) => [stat, entry.assetId])), {
    strength: 'stat.str', dexterity: 'stat.dex', constitution: 'stat.con', intelligence: 'stat.int', wisdom: 'stat.wis',
    hp: 'stat.hp', mp: 'stat.mp', poise: 'stat.poise', damage: 'stat.damage', sp: 'stat.sp',
    handsize: 'stat.handsize', gold: 'stat.gold', xp: 'stat.xp',
  });
  for (const camp of ['physical', 'spell']) for (const [stat, entry] of Object.entries(config.stats)) {
    if (!entry.assetId) continue;
    for (const [polarity, direction] of [['buff', 180], ['debuff', 0]]) {
      const tags = [`camp:${camp}`, `${polarity}:${stat}`, 'element:fire'];
      const art = recipe('power', tags);
      const [chevrons, aura, object] = modifierSprites(art);
      assert.equal(art.maneuver, 'skill');
      assert.ok(!art.componentArt.sprites.some(sprite => sprite.id === 'object'));
      assert.equal(object.assetId, entry.assetId);
      assert.equal(object.path, reviewed.assets[entry.assetId].path);
      assert.deepEqual(object.modifierTint, { polarity, strength: config.object.tintStrength });
      assert.equal(aura.assetId, entry.assetId);
      assert.equal(chevrons.assetId, config.chevrons.assetId);
      assert.ok(chevrons.zIndex < aura.zIndex && aura.zIndex < object.zIndex);
      assert.ok(object.transform.width >= chevrons.transform.width);
      assert.ok(chevrons.transform.y < object.transform.y);
      assert.equal(chevrons.transform.rotation, direction);
      assert.deepEqual(chevrons.modifierTint, { polarity, strength: 1 });
      assert.equal(chevrons.css.filter, `drop-shadow(0 0 ${config.chevrons.glowRadius}px ${config.polarities[polarity].glow})`);
      assert.equal(aura.css.filter, `${config.polarities[polarity].tint} ${config.polarities[polarity].aura}`);
      assert.notEqual(config.polarities.buff.tint, config.polarities.debuff.tint);
      assert.deepEqual([aura, object, chevrons].map(sprite => +sprite.css.opacity), [0.25, 0.9, config.chevrons.opacity]);
      const higherRank = recipe('power', tags, 5);
      assert.deepEqual(modifierSprites(higherRank), [chevrons, aura, object]);
      const element = composition => composition.componentArt.sprites.find(sprite => sprite.id === 'element-cue');
      assert.notEqual(element(art).css.opacity, element(higherRank).css.opacity);
      assert.ok(Object.isFrozen(object.css));
    }
  }
  assert.equal(JSON.stringify(config), before);
});

const artObject = art => art.componentArt.sprites.find(sprite => sprite.id === 'object' || sprite.id.endsWith('-object'));
const artLayer = (art, id) => art.componentArt.sprites.find(sprite => sprite.id === id);

test('secondary and main objects follow configured priority, with explicit roles and stat aliases', () => {
  const camp = ['camp:physical'];
  assert.equal(recipe('skill', ['main:camp:physical', 'secondary:buff:hp']), null);
  assert.deepEqual(reviewed.proceduralModifiers.priority, [
    'hp', 'mp', 'sp', 'damage', 'poise', 'handsize', 'strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'gold', 'xp',
  ]);
  const main = recipe('skill', [...camp, 'buff:STR', 'main:buff:hp']);
  const secondary = recipe('skill', [...camp, 'secondary:buff:STR', 'main:buff:hp']);
  assert.equal(artObject(main).assetId, 'stat.hp');
  assert.equal(artObject(secondary).assetId, 'stat.str');
  assert.equal(artObject(recipe('skill', [...camp, 'main:buff:mp', 'secondary:buff:INT'])).assetId, 'stat.int');
  assert.equal(artObject(recipe('skill', [...camp, 'secondary:buff:hp', 'secondary:buff:str', 'main:buff:hp'])).assetId, 'stat.hp');
  assert.strictEqual(secondary, recipe('skill', ['main:buff:hp', 'secondary:buff:strength', ...camp]));
  assert.equal(artObject(recipe('skill', [...camp, 'main:buff:hp', 'secondary:effect:heal'])).assetId, 'G.object.0');
  assert.equal(artObject(recipe('skill', [...camp, 'main:effect:heal', 'secondary:status:grounded'])).assetId,
    artObject(recipe('skill', [...camp, 'status:grounded'])).assetId);
});

test('a stance keeps its authored assembly and replaces the smaller stat object with centered chevrons', () => {
  const cases = [
    ['attack', 'attack'], ['smash', 'smash'], ['sweep', 'sweep'],
    ['attack', 'counter'], ['skill', 'defend'], ['skill', 'evade'],
  ];
  for (const camp of ['physical', 'spell']) for (const [type, maneuver] of cases) {
    const tags = [`camp:${camp}`, `maneuver:${maneuver}`, 'range:reach', 'element:fire'];
    const plain = recipe(type, tags, 3);
    const art = recipe(type, [...tags, 'buff:STR'], 3);
    const assembly = composition => composition.componentArt.sprites
      .filter(sprite => ['object', 'secondaryObject'].includes(sprite.id))
      .map(sprite => [sprite.id, sprite.assetId, sprite.transform]);
    assert.deepEqual(assembly(art), assembly(plain));
    assert.strictEqual(art, recipe(type, [{ id: 'buff:strength' }, ...tags].reverse(), 3));
    const [arrow, aura] = modifierSprites(art);
    assert.equal(modifierSprites(art).length, 2);
    assert.equal(arrow.css.left, '50%');
    assert.equal(arrow.assetId, 'stat.chevrons');
    assert.ok(arrow.zIndex < aura.zIndex && aura.zIndex < artObject(art).zIndex);
    assert.equal(aura.assetId, artObject(art).assetId);
  }
});

test('opposing scoped effects keep both directions centered as a group behind one object', () => {
  const tags = ['camp:physical', 'secondary:debuff:STR', 'main:buff:str', 'main:buff:hp'];
  const art = recipe('skill', tags);
  const [up, down, aura, object] = modifierSprites(art);
  assert.deepEqual([up.transform.rotation, down.transform.rotation], [180, 0]);
  assert.equal((up.transform.x + down.transform.x) / 2, object.transform.x);
  assert.equal(object.assetId, 'stat.str');
  assert.equal(aura.id, 'modifier-mixed-strength-aura');
  assert.equal(object.modifierTint, undefined);
});

test('Core 2 Rending Hex keeps its staff, with Weak chevrons behind and projectile and Bleed above', () => {
  // The Arcane/Divine rebalance (docs/ARCANE-DIVINE-RULES.md) made the current
  // Rending Hex a Divine support skill with no damage or Bleed. This art
  // contract is about the damage + Bleed + Weak shape, so it reads the archived
  // dev profile that still ships that definition (saved runs keep it).
  const profile = validateGameProfileSnapshot(JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/dev-profile-0b11a358.json.gz', import.meta.url)))));
  const registries = bindGameProfileRegistries(createRegistries(applyGameProfileToContent(contentBundle, profile)), profile);
  const context = { gameProfile: profile, combatExpansionVersion: 2 };
  const combatRegistries = combatStatusPresentationRegistries(registries, context);
  const def = playingCardDefinition(registries, { cardId: 'core.rendingHex' });
  const art = proceduralDefinitionArt(def, { registries: combatRegistries });
  const object = artObject(art);
  const arrow = artLayer(art, 'modifier-debuff-damage-chevrons');
  assert.equal(object.assetId, 'V.object.0');
  assert.equal(arrow.css.left, '50%');
  assert.ok(arrow.zIndex < object.zIndex);
  assert.ok(artLayer(art, 'status-bleed-mark').zIndex > object.zIndex);
  assert.ok(artLayer(art, 'foreground').zIndex > artLayer(art, 'status-bleed-mark').zIndex);
  assert.ok(!art.componentArt.sprites.some(sprite => sprite.assetId === 'stat.damage'));
});

test('the stat object replaces matching status art while unrelated status cues and pending fallbacks remain available', () => {
  const art = recipe('skill', ['camp:physical', 'buff:strength', 'status:strength', 'status:burn']);
  assert.deepEqual(art.statuses, [{ id: 'burn' }]);
  assert.ok(art.componentArt.sprites.some(sprite => sprite.id === 'status-burn-mark'));
  assert.ok(!art.componentArt.sprites.some(sprite => sprite.id === 'object' || sprite.id.startsWith('status-strength-')));
  const fallback = ['camp:physical', 'status:strength'];
  const pending = Object.entries(reviewed.proceduralModifiers.stats)
    .filter(([, entry]) => !entry.assetId).flatMap(([id]) => [`buff:${id}`, `debuff:${id}`]);
  assert.strictEqual(recipe('skill', [...fallback, ...pending, 'buff:unknown', 'debuff:strength:extra']),
    recipe('skill', fallback));
});

test('mounted stat modifier layers use the shared art renderer and clear the assembly when a cutout fails', () => withModalDom(() => {
  const tags = ['camp:physical', 'buff:strength', 'debuff:dexterity'];
  const art = recipe('skill', tags);
  const registries = createRegistries(contentBundle);
  const card = renderCard(registries, { cardId: 'defend' }, {
    artStyle: 'Simple', inspection: false, definition: { ...registries.cards.get('defend'), cardTags: tags },
  });
  assert.ok(card.querySelector('[data-art-layer="modifier-buff-strength-chevrons"]'));
  assert.ok(card.querySelector('[data-art-layer="modifier-buff-strength-object"]'));
  const rows = optionRowList([{ id: 'modifier', name: 'Modifier', artAsset: art.path, artComposition: art }],
    { selectedId: 'modifier', onSelect() {} });
  const host = rows.querySelector('.option-row-art');
  const chevrons = host.querySelector('[data-art-layer="modifier-buff-strength-chevrons"]');
  assert.ok(chevrons);
  assert.match(chevrons.getAttribute('style'), /rotate\(180deg\).*url\(#card-stat-tint-buff-chevrons\)/);
  assert.ok(chevrons.getAttribute('style').includes('opacity:' + reviewed.proceduralModifiers.chevrons.opacity));
  assert.equal(document.body.querySelectorAll('#card-stat-tint-definitions').length, 1);
  assert.ok(host.querySelector('[data-art-layer="modifier-buff-strength-object"]'));
  chevrons.dispatchEvent(new Event('error'));
  assert.equal(host.querySelector('[data-card-art-layers]'), null);
  assert.equal(host.querySelector('img').hidden, true);
}));

test('generic physical Skills use the approved static object while spells and specialized utilities retain their objects', () => {
  const object = art => art.componentArt.sprites.find(sprite => sprite.id === 'object');
  const catalog = JSON.stringify(reviewed.proceduralObjects);
  const tags = ['camp:physical', 'element:fire', 'status:burn'];
  const first = recipe('skill', tags, 1);
  const fifth = recipe('skill', tags, 5);
  assert.equal(object(first).assetId, 'skill.object');
  assert.equal(object(first).path, 'assets-display/card-cutouts/skill.object.png');
  assert.deepEqual(object(first).transform, { x: 256, y: 320, width: 490, height: 490, rotation: 0, opacity: 0.9, blendMode: 'normal' });
  assert.deepEqual(object(fifth), object(first), 'rank scales decorations only');
  assert.ok(Object.isFrozen(object(first).css));
  assert.strictEqual(recipe('skill', [...tags].reverse(), 1), first);
  assert.equal(JSON.stringify(reviewed.proceduralObjects), catalog);
  assert.ok(!first.componentArt.sprites.some(sprite => sprite.assetId === 'I.object.0'));
  const aura = art => art.componentArt.sprites.filter(sprite => sprite.assetId === 'I.effect.0');
  assert.deepEqual(aura(first).map(sprite => sprite.css.filter), ['grayscale(1)', 'grayscale(1)']);
  assert.notEqual(aura(first)[0].css.opacity, aura(fifth)[0].css.opacity);
  for (const id of ['element-cue', 'status-burn-mark']) {
    const cue = first.componentArt.sprites.find(sprite => sprite.id === id);
    assert.ok(cue, `retains ${id}`);
    assert.doesNotMatch(cue.css.filter || '', /grayscale/);
  }
  assert.equal(object(recipe('attack', ['camp:physical', 'maneuver:skill'])).assetId, 'skill.object');
  const spell = recipe('skill', ['camp:spell']);
  assert.equal(object(spell).assetId, 'I.object.0');
  assert.deepEqual(aura(spell).map(sprite => sprite.css.filter), [undefined, undefined]);
  assert.equal(object(recipe('skill', ['camp:physical', 'effect:draw'])).assetId, 'F.object.0');
  const grounded = object(recipe('skill', ['camp:physical', 'status:grounded']));
  const reviewedGrounded = Object.values(reviewed.records).find(row => row.rule === 'status-symbol' && row.visualCues.includes('status:grounded'));
  assert.equal(grounded.assetId, reviewedGrounded.sprites.find(sprite => sprite.id.startsWith('object')).assetId);
});

test('physical weapon actions select spear for Reach and bow for Ranged before Reach', () => {
  const catalogs = JSON.stringify([base, reviewed]);
  const shipped = JSON.parse(readFileSync(new URL('../art-manifest.json', import.meta.url)));
  for (const action of ['attack', 'smash', 'sweep', 'counter']) {
    const target = action === 'counter' ? 'secondaryObject' : 'object';
    for (const [tags, asset, path] of [
      [['range:reach'], 'weapon.spear', 'assets-display/card-cutouts/weapon.spear.png'],
      [['range:reach', 'delivery:melee', 'delivery:projectile'], 'weapon.spear', 'assets-display/card-cutouts/weapon.spear.png'],
      [['range:ranged'], 'weapon.bow', 'assets/equipment/icon_shortbow.webp'],
      [['delivery:projectile'], 'weapon.bow', 'assets/equipment/icon_shortbow.webp'],
      [['delivery:ranged'], 'weapon.bow', 'assets/equipment/icon_shortbow.webp'],
      [['range:reach', 'range:ranged'], 'weapon.bow', 'assets/equipment/icon_shortbow.webp'],
    ]) {
      const art = recipe(action, ['camp:physical', ...tags, 'element:fire', 'status:burn'], 3);
      const object = art.componentArt.sprites.find(sprite => sprite.id === target);
      assert.equal(object.assetId, asset, `${action}/${tags}`);
      assert.equal(object.path, path);
      assert.ok(shipped.assets[path], 'the selected weapon must exist in the pinned runtime art manifest');
      assert.equal(object.transform.width, object.transform.height, 'square cutout retains its proportions');
      assert.equal(object.transform.rotationDeg, 0, 'native diagonal remains intact');
      if (asset === 'weapon.spear') {
        const size = action === 'counter' ? 459 : 548;
        assert.equal(object.transform.width, size, 'spear is substantially larger than the original 432/340 placement');
        for (const [position, low, high, limit] of [
          [object.transform.x, 69, 1223, 512], [object.transform.y, 25, 1217, 640],
        ]) {
          assert.ok(position + (low / 1254 - 0.5) * size >= 0, 'accepted spear alpha starts inside the stage');
          assert.ok(position + (high / 1254 - 0.5) * size <= limit, 'complete tip and handle stay inside the stage');
        }
      } else assert.equal(object.transform.width, action === 'counter' ? 340 : 432, 'bow scale is unchanged');
      const ordinary = recipe(action, ['camp:physical', 'element:fire', 'status:burn'], 3);
      assert.deepEqual(art.componentArt.backgroundColor, ordinary.componentArt.backgroundColor);
      assert.deepEqual(art.componentArt.sprites.filter(sprite => sprite.id !== target),
        ordinary.componentArt.sprites.filter(sprite => sprite.id !== target), 'only the weapon object changes');
      assert.match(cardArtLayersHtml(art), new RegExp(path.replaceAll('.', '\\.')));
      if (action === 'counter') {
        const shield = art.componentArt.sprites.find(sprite => sprite.id === 'object');
        assert.equal(shield.assetId, 'O.object.4');
        assert.ok(Number(object.css.zIndex) > Number(shield.css.zIndex));
      }
    }
  }
  assert.equal(recipe('attack', ['camp:physical', 'maneuver:ranged']).componentArt.sprites.find(sprite => sprite.id === 'object').assetId, 'weapon.bow');
  assert.equal(JSON.stringify([base, reviewed]), catalogs, 'approved catalogs are never mutated');
});

test('weapon range participates in semantic caching while defensive, utility and magical icons stay fixed', () => {
  for (const rank of [1, 3, 5]) {
    const melee = recipe('attack', ['camp:physical'], rank);
    const reach = recipe('attack', ['camp:physical', 'range:reach'], rank);
    const ranged = recipe('attack', ['camp:physical', 'range:ranged'], rank);
    assert.notStrictEqual(melee, reach);
    assert.notStrictEqual(reach, ranged);
    assert.strictEqual(recipe('attack', ['range:reach', 'camp:physical'].map(id => ({ id })), rank), reach);
    assert.strictEqual(recipe('attack', ['camp:physical'], rank), melee, 'ranged entries cannot contaminate melee');
    assert.notEqual(reach.componentArt.code, ranged.componentArt.code);
  }
  for (const action of ['defend', 'evade', 'skill']) {
    assert.strictEqual(recipe(action, ['camp:physical', 'range:reach']), recipe(action, ['camp:physical']));
    assert.strictEqual(recipe(action, ['camp:physical', 'range:ranged']), recipe(action, ['camp:physical']));
  }
  for (const action of ['smash', 'sweep', 'counter']) {
    assert.deepEqual(recipe(action, ['camp:spell', 'range:reach']), recipe(action, ['camp:spell']));
    assert.deepEqual(recipe(action, ['camp:spell', 'range:ranged']), recipe(action, ['camp:spell']));
  }
  const spellTouch = recipe('attack', ['camp:spell', 'maneuver:casting', 'school:fire', 'range:melee']);
  const spellReach = recipe('attack', ['camp:spell', 'maneuver:casting', 'school:fire', 'range:reach']);
  const spellRanged = recipe('attack', ['camp:spell', 'school:fire', 'range:ranged']);
  assert.equal(spellTouch.componentArt.sprites.find(s => s.id === 'foreground').assetId, 'Y.effect.0');
  assert.equal(spellReach.componentArt.sprites.find(s => s.id === 'foreground').assetId, 'Z.effect.5');
  assert.equal(spellRanged.componentArt.sprites.find(s => s.id === 'foreground').assetId, 'Z.effect.5');
});

test('Touch spells use element-colored ethereal sword, ranged spells use scepter projectile, and magic block uses element-colored ethereal shield', () => withModalDom(() => {
  const flameTouch = proceduralDefinitionArt({
    id: 'gen.flameTouch',
    type: 'attack',
    tags: ['camp:spell', 'source:spell', 'maneuver:casting', 'school:fire', 'damage:fire', 'range:melee'],
    effects: [{ op: 'damage', target: 'enemy', amount: 6 }],
  });
  const flameSword = flameTouch.componentArt.sprites.find(s => s.id === 'foreground');
  assert.equal(flameSword.assetId, 'Y.effect.0', 'Flame Touch uses ethereal sword silhouette');
  assert.equal(flameSword.etherealTint.element, 'fire');
  assert.equal(flameSword.etherealTint.color, '#ff4a28');

  const flameBolt = proceduralDefinitionArt({
    id: 'gen.flameBolt',
    type: 'attack',
    tags: ['camp:spell', 'source:spell', 'maneuver:casting', 'school:fire', 'damage:fire', 'range:reach'],
    effects: [{ op: 'damage', target: 'enemy', amount: 6 }],
  });
  assert.equal(flameBolt.componentArt.sprites.find(s => s.id === 'foreground').assetId, 'Z.effect.5', 'Flame Bolt uses scepter projectile');

  const divineRite = proceduralDefinitionArt({
    id: 'gen.divineRite',
    type: 'skill',
    tags: ['camp:spell', 'source:spell', 'maneuver:casting', 'school:divine', 'tradition:divine'],
    effects: [{ op: 'block', target: 'self', amount: 17 }],
  });
  const divineShield = divineRite.componentArt.sprites.find(s => s.id === 'foreground');
  assert.equal(divineRite.maneuver, 'defend');
  assert.equal(divineShield.assetId, 'Y.effect.4', 'Divine Rite uses ethereal shield silhouette');
  assert.equal(divineShield.etherealTint.element, 'divine');
  assert.equal(divineShield.etherealTint.color, '#ffe05c');
  assert.ok(!divineRite.componentArt.sprites.some(s => s.assetId === 'I.object.0'), 'magic block does not fall back to spellbook');

  const blightRite = proceduralDefinitionArt({
    id: 'gen.blightRite',
    type: 'skill',
    tags: ['camp:spell', 'source:spell', 'maneuver:casting', 'school:decay', 'tradition:arcane'],
    effects: [{ op: 'block', target: 'self', amount: 10 }],
  });
  const blightShield = blightRite.componentArt.sprites.find(s => s.id === 'foreground');
  assert.equal(blightShield.assetId, 'Y.effect.9');
  assert.equal(blightShield.etherealTint.element, 'necrotic');
  assert.equal(blightShield.etherealTint.color, '#b874d9');

  const html = cardArtLayersHtml(divineRite);
  assert.match(html, /url\(#card-ethereal-tint-divine-ffe05c\)/);
  assert.ok(document.body.querySelector('#card-ethereal-tint-divine-ffe05c'));
}));

test('magical Counter preserves the physical shield and hammer geometry beneath magical colors and cues', () => {
  const objects = art => art.componentArt.sprites.filter(sprite => /^(object|secondaryObject)$/.test(sprite.id));
  for (const rank of [1, 3, 5]) for (const tags of [[], ['range:reach'], ['range:ranged', 'delivery:projectile']]) {
    const physical = recipe('counter', ['camp:physical'], rank);
    const magical = recipe('counter', ['camp:spell', ...tags, 'element:fire', 'status:burn'], rank);
    assert.deepEqual(objects(magical), objects(physical));
    assert.deepEqual(objects(magical).map(sprite => sprite.assetId), ['O.object.4', 'O.object.1']);
    assert.deepEqual(magical.componentArt.backgroundColor, { id: 'element:fire', color: PROCEDURAL_BACKGROUND_COLORS.element.fire });
    assert.ok(magical.componentArt.sprites.some(sprite => sprite.id === 'element-cue'));
    assert.ok(magical.componentArt.sprites.some(sprite => sprite.id.startsWith('status-burn-')));
  }
});

test('element background takes precedence over magic and physical defaults, never status', () => {
  for (const camp of ['physical', 'spell']) {
    const plain = recipe('defend', [`camp:${camp}`]);
    const burn = recipe('defend', [`camp:${camp}`, 'status:burn']);
    const earth = recipe('defend', [`camp:${camp}`, 'element:earth']);
    const both = recipe('defend', [`camp:${camp}`, 'status:burn', 'element:earth']);
    assert.deepEqual(plain.componentArt.backgroundColor, camp === 'spell'
      ? { id: 'camp:spell', color: PROCEDURAL_BACKGROUND_COLORS.magic }
      : { id: 'camp:physical', color: PROCEDURAL_BACKGROUND_COLORS.physical });
    assert.deepEqual(burn.componentArt.backgroundColor, plain.componentArt.backgroundColor);
    assert.ok(burn.componentArt.sprites.some(sprite => sprite.assetId.startsWith('cue.burn.')), 'Burn retains its status effect');
    assert.deepEqual(earth.componentArt.backgroundColor, { id: 'element:earth', color: PROCEDURAL_BACKGROUND_COLORS.element.earth });
    assert.deepEqual(both.componentArt.backgroundColor, earth.componentArt.backgroundColor);
    assert.strictEqual(both, recipe('defend', ['element:earth', 'status:burn', `camp:${camp}`]));
    assert.deepEqual(recipe('defend', [`camp:${camp}`, 'status:burning']).componentArt.backgroundColor, burn.componentArt.backgroundColor);
    for (const art of [burn, earth, both]) {
      assert.equal(art.path, plain.path, 'the original background texture remains the base image');
      assert.deepEqual(art.componentArt.sprites.filter(s => s.id === 'object'), plain.componentArt.sprites.filter(s => s.id === 'object'));
      const html = cardArtLayersHtml(art);
      assert.ok(html.indexOf('data-art-background-color=') < html.indexOf('data-card-art-component='), 'recoloring is behind object and effect PNGs');
      assert.match(html, /mix-blend-mode:color/);
      assert.doesNotMatch(html, /data-art-background-tint|brightness\(|sepia\(/);
      assert.ok(html.indexOf('data-art-background-color=') < html.indexOf('data-art-composition='), 'color treatment precedes the isolated component stage');
    }
    const html = cardArtLayersHtml(both);
    assert.equal((html.match(/data-art-background-color=/g) || []).length, 1, 'combined tags use one element color treatment');
    for (const element of ['force', 'fire', 'lightning', 'earth', 'frost', 'psychic', 'alteration', 'divine', 'necrotic', 'wind']) {
      const art = recipe('attack', [`camp:${camp}`, `element:${element}`, 'status:burn']);
      assert.deepEqual(art.componentArt.backgroundColor, { id: `element:${element}`, color: PROCEDURAL_BACKGROUND_COLORS.element[element] });
      assert.match(art.componentArt.backgroundColor.color, /^#[0-9a-f]{6}$/);
    }
  }
});

test('physical and magical procedural counters paint the hammer in front of the shield at every rank', () => {
  const originalBase = JSON.stringify(base), originalReviewed = JSON.stringify(reviewed);
  for (const camp of ['physical', 'spell']) for (const rank of [1, 3, 5]) {
    const art = recipe('counter', [`camp:${camp}`, 'element:earth', 'status:burn'], rank);
    const hammer = art.componentArt.sprites.find(s => s.id === 'secondaryObject');
    const shield = art.componentArt.sprites.find(s => s.id === 'object');
    assert.equal(hammer.assetId, 'O.object.1');
    assert.equal(hammer.path, base.assets['O.object.1'].path);
    assert.ok(!art.componentArt.sprites.some(sprite => sprite.assetId === 'O.object.0'), 'counter no longer contains a sword');
    assert.equal(shield.assetId, 'O.object.4');
    assert.ok(hammer.zIndex > shield.zIndex);
    assert.ok(Number(hammer.css.zIndex) > Number(shield.css.zIndex));
    const html = cardArtLayersHtml(art);
    assert.match(html, new RegExp(`data-art-layer="secondaryObject"[^>]+z-index:${hammer.zIndex}`));
    assert.equal(hammer.transform.rotationDeg, 180, 'hammer head points upper-right with grip lower-left');
    assert.deepEqual(hammer.affine, [-1, 0, 0, -1]);
    const { x, y, width, height } = hammer.transform;
    assert.ok(x - width / 2 >= 32 && x + width / 2 <= 480, 'entire rotated hammer stays inside the horizontal inset');
    assert.ok(y - height / 2 >= 32 && y + height / 2 <= 608, 'entire rotated hammer stays inside the vertical inset');
  }
  assert.equal(JSON.stringify(base), originalBase, 'approved/Legacy recipe catalog is unchanged');
  assert.equal(JSON.stringify(reviewed), originalReviewed, 'Reviewed snapshots are unchanged');
  const reviewedArt = playingCardArt({ cardId: 'mindSpike' }, { definition: { type: 'attack', cardTags: ['camp:spell', 'status:burn', 'element:earth'] }, style: 'Reviewed' });
  assert.doesNotMatch(cardArtLayersHtml(reviewedArt), /data-art-background-color/);
});

test('row-list artwork shares isolated background recoloring without filtering foreground PNGs', () => withModalDom(() => {
  const art = recipe('counter', ['camp:physical', 'status:burn']);
  const rows = optionRowList([{ id: 'preview', name: 'Preview', artAsset: art.path, artComposition: art }]);
  const well = rows.querySelector('.option-row-art');
  assert.equal(well.style.isolation, 'isolate');
  assert.ok(well.querySelector('img'));
  assert.match(well.querySelector('[data-art-background-color="camp:physical"]').getAttribute('style'), /mix-blend-mode:color/);
  assert.ok(well.querySelector('[data-card-art-component="O.object.1"]'));
  assert.ok([...well.querySelectorAll('[data-card-art-component]')].every(image => !image.style.filter));
}));

test('a failed Skill cutout clears row artwork and preserves row selection', () => withModalDom(() => {
  const art = recipe('skill');
  let selected;
  const rows = optionRowList([{ id: 'skill', name: 'Skill preview', artAsset: art.path, artComposition: art }],
    { selectedId: 'skill', onSelect: id => { selected = id; } });
  const row = rows.querySelector('[data-option="skill"]');
  const well = row.querySelector('.option-row-art');
  const base = well.querySelector('img');
  well.querySelector('[data-card-art-component="skill.object"]').dispatchEvent(new Event('error'));
  assert.equal(base.hidden, true);
  assert.equal(base.getAttribute('data-art-placeholder'), '');
  assert.equal(well.querySelector('[data-card-art-layers]'), null);
  assert.equal(row.querySelector('.option-row-name').textContent, 'Skill preview');
  assert.equal(row.getAttribute('aria-pressed'), 'true');
  row.dispatchEvent(new Event('click'));
  assert.equal(selected, 'skill');
  let complete = true;
  Object.defineProperties(base, { complete: { get: () => complete }, naturalWidth: { value: 512 } });
  const src = base.getAttribute('src');
  assert.equal(restoreArtPlaceholders(well), 1);
  assert.equal(base.getAttribute('src'), src);
  assert.equal(base.hidden, false);
  assert.ok(well.querySelector('[data-card-art-component="skill.object"]'));

  complete = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    base.dispatchEvent(new Event('error'));
    assert.equal(restoreArtPlaceholders(well), 1);
  }
  complete = true;
  base.dispatchEvent(new Event('load'));
  assert.equal(base.hidden, false);
  assert.equal(well.querySelectorAll('[data-card-art-layers]').length, 1);
}));

test('pure art depends only on canonical tags, type and rank, never identity or optional mechanics', () => {
  const tags = Object.freeze(['status:burn', 'camp:spell', 'element:fire', 'delivery:projectile']);
  const input = Object.freeze({ type: 'attack', tags, rank: 3, id: 'known', effects: [{ op: 'heal' }] });
  const first = proceduralCardArt(input);
  const second = proceduralCardArt({ ...input, tags: [...tags].reverse().map(id => ({ id })), id: '', name: 'different', profileId: 'axe', variant: 5, effects: [] });
  assert.strictEqual(first, second, 'canonical semantic cache also ignores unrelated fields');
  assert.ok(Object.isFrozen(first.componentArt.sprites[1].css));
  assert.throws(() => { first.componentArt.sprites[1].css.opacity = '0'; });
});
test('all actions, utilities, aliases and explicit maneuver overrides use shipped PNGs', () => {
  const assets = { ...base.assets, ...reviewed.assets };
  for (const camp of ['physical', 'spell']) for (const type of ['attack', 'smash', 'counter', 'evade', 'sweep', 'defend', 'defense', 'evasion', 'skill', 'power']) {
    const art = recipe(type, [`camp:${camp}`]);
    assert.ok(art?.componentArt, `${camp}/${type}`);
    for (const sprite of art.componentArt.sprites) assert.equal(sprite.path, assets[sprite.assetId].path);
    assert.ok(art.visualCues.length <= 4);
  }
  assert.equal(recipe('attack', ['camp:physical', 'maneuver:sweep']).maneuver, 'sweep');
  for (const [effect, asset] of [['heal', 'G.object.0'], ['draw', 'F.object.0'], ['cleanse', 'H.object.0']]) {
    assert.ok(recipe('skill', ['camp:physical', `effect:${effect}`]).componentArt.sprites.some(sprite => sprite.assetId === asset));
  }
  const counter = recipe('counter', ['camp:spell']).componentArt.sprites;
  assert.ok(counter.some(sprite => sprite.id === 'secondaryObject'), 'counter retains separate shield and hammer');
  assert.ok(recipe('evade').componentArt.sprites.some(sprite => sprite.assetId === 'symbol.feather'));
});
test('rank changes rendered decorative intensity without changing weapon geometry or silhouette', () => {
  for (const type of ['attack', 'sweep', 'counter', 'evade', 'skill']) {
    const rows = [1, 3, 5].map(rank => recipe(type, ['camp:spell', 'status:burn'], rank));
    assert.equal(new Set(rows.map(cardArtLayersHtml)).size, 3);
    const objects = art => art.componentArt.sprites.filter(sprite => /^(object|secondaryObject)(-|$)/.test(sprite.id));
    assert.deepEqual(objects(rows[0]), objects(rows[2]));
    assert.deepEqual(recipe(type, ['camp:spell', 'status:burn'], 9).componentArt.sprites, rows[2].componentArt.sprites);
  }
  for (const rank of [undefined, null, 0, -1, 2.5, NaN, Infinity, '3']) assert.equal(recipe('attack', ['camp:physical'], rank).rank, 1);
});
test('physical Sweep rotates only its separate slash arc along the fixed scythe blade', () => {
  const physical = recipe('sweep'), magical = recipe('sweep', ['camp:spell'], 5);
  const source = base.compositions.L40.layers;
  const scythe = physical.componentArt.sprites.find(row => row.id === 'object');
  assert.deepEqual(scythe.transform, source.find(row => row.id === 'object').transform);
  const arcs = physical.componentArt.sprites.filter(row => row.assetId === 'C.effect.0');
  assert.equal(arcs.length, 2);
  for (const arc of arcs) {
    assert.equal(arc.transform.rotationDeg, 90);
    assert.deepEqual(arc.affine, [0, 1, -1, 0]);
    assert.match(arc.css.transform, /rotate\(90deg\)/);
  }
  assert.equal(magical.componentArt.sprites.some(row => row.assetId === 'C.effect.0'), false);
  assert.deepEqual(magical.componentArt.sprites.find(row => row.id === 'foreground').transform,
    base.compositions.Y02.layers.find(row => row.id === 'foreground').transform);
});

test('weapons receive one contrasting ivory outline while other objects and effect PNGs retain their tint', () => {
  const outline = 'drop-shadow(0 0 0.9px rgba(242,211,153,0.95))';
  const weaponOutline = 'drop-shadow(0 0 0.9px rgba(255,246,220,0.98))';
  const weapons = ['O.object.0', 'O.object.1', 'L.object.4', 'V.object.0', 'weapon.spear', 'weapon.bow'];
  for (const camp of ['physical', 'spell']) for (const type of ['attack', 'smash', 'counter', 'evade', 'sweep', 'defend', 'skill']) {
    const art = recipe(type, [`camp:${camp}`, 'status:burn']);
    for (const sprite of art.componentArt.sprites) {
      const object = /^(object|secondaryObject)(-|$)/.test(sprite.id);
      const tint = weapons.includes(sprite.assetId) ? weaponOutline : outline;
      assert.equal((sprite.css.filter || '').split(tint).length - 1, object ? 1 : 0, `${camp}/${type}/${sprite.id}`);
      assert.equal((sprite.css.filter || '').split(tint === weaponOutline ? outline : weaponOutline).length - 1, 0);
    }
  }
  for (const tag of ['range:reach', 'range:ranged']) for (const action of ['attack', 'counter']) {
    const art = recipe(action, ['camp:physical', tag]);
    const object = art.componentArt.sprites.find(sprite => sprite.id === (action === 'counter' ? 'secondaryObject' : 'object'));
    assert.ok(object.css.filter.includes(weaponOutline));
  }
});

test('status PNG overlays paint above weapons with a bounded boost and preserve rank scaling', () => {
  const catalogBefore = JSON.stringify(reviewed);
  const sources = new Map(Object.values(reviewed.records).flatMap(row => row.sprites.map(sprite => [sprite.assetId, sprite])));
  for (const camp of ['physical', 'spell']) for (const type of ['attack', 'counter', 'defend']) {
    const rows = [1, 3, 5].map(rank => recipe(type, [`camp:${camp}`, 'element:fire', 'status:burn', 'status:weak'], rank));
    for (let index = 0; index < rows.length; index++) {
      const sprites = rows[index].componentArt.sprites, status = sprites.filter(row => row.id.startsWith('status-'));
      const objects = sprites.filter(row => /^(object|secondaryObject)/.test(row.id));
      const intensity = [0.55, 0.775, 1][index];
      assert.equal(status.length, 4);
      for (const cue of status) {
        assert.ok(Number(cue.css.zIndex) > Math.max(...objects.map(row => Number(row.css.zIndex))));
        assert.equal(Number(cue.css.zIndex), cue.zIndex);
        const original = sources.get(cue.assetId);
        const expected = Number((Math.min(0.65, Number(original.css.opacity ?? 1) * 1.3) * intensity).toFixed(4));
        assert.equal(Number(cue.css.opacity), expected);
        assert.equal(cue.transform.opacity, expected);
        assert.ok(expected <= 0.65);
      }
      assert.deepEqual(objects, rows[0].componentArt.sprites.filter(row => /^(object|secondaryObject)/.test(row.id)));
    }
    assert.equal(new Set(rows.map(row => row.componentArt.sprites.find(sprite => sprite.id === 'status-burn-mark').css.opacity)).size, 3);
  }
  assert.equal(JSON.stringify(reviewed), catalogBefore, 'Reviewed catalog remains unchanged');
});

test('elements, spell delivery, bounded status PNGs and unknown registry statuses are semantic', () => {
  for (const element of ['force', 'fire', 'lightning', 'earth', 'frost', 'psychic', 'alteration', 'divine', 'necrotic', 'wind']) {
    const art = recipe('attack', ['camp:spell', `element:${element}`, 'delivery:projectile']);
    assert.ok(art.componentArt.sprites.some(sprite => sprite.assetId === `Z.effect.${base.selection.projectiles[element]}`));
  }
  const melee = recipe('attack', ['camp:spell', 'maneuver:casting', 'delivery:melee']);
  assert.ok(melee.componentArt.sprites.some(sprite => sprite.assetId.startsWith('Y.effect.')));
  const tags = ['status:burn', 'status:frost', 'status:sleep', 'status:weak', 'status:burn'];
  assert.equal(recipe('attack', ['camp:spell', ...tags]).statuses.length, 2);
  assert.equal(recipe('attack', ['camp:physical', ...tags]).statuses.length, 3);
  const registry = { statuses: new Map([['futureStatus', { id: 'futureStatus', tint: 'url(evil)' }]]) };
  const generic = proceduralCardArt({ type: 'skill', tags: ['camp:spell', 'status:futureStatus'] }, { registries: registry });
  assert.deepEqual(generic.statuses, [{ id: 'futureStatus' }]);
  assert.ok(generic.componentArt.sprites.some(sprite => sprite.assetId.startsWith('cue.prepared.')));
  assert.doesNotMatch(cardArtLayersHtml(generic), /evil/);
});
test('all ten elements visibly change every action through approved PNG source/CSS, not just metadata', () => {
  const manifest = JSON.parse(readFileSync(new URL('../art-manifest.json', import.meta.url)));
  for (const action of ['attack', 'smash', 'counter', 'evade', 'sweep', 'defend', 'skill']) {
    const renders = new Set();
    for (const [element, digit] of Object.entries(base.selection.projectiles)) {
      const art = recipe(action, ['camp:spell', `element:${element}`]);
      assert.equal(art.componentArt.sprites.filter(sprite => sprite.assetId === `Z.effect.${digit}`).length, 1, `${action}/${element} has one real elemental PNG`);
      renders.add(JSON.stringify(art.componentArt.sprites.map(sprite => [sprite.path, sprite.css])));
      for (const sprite of art.componentArt.sprites) assert.ok(manifest.assets[sprite.path]?.common, sprite.path);
    }
    assert.equal(renders.size, 10, `${action} has ten distinct rendered recipes`);
  }
});
test('Reviewed working placement edits cannot mutate the procedural template pool on a cache miss', () => {
  const source = Object.values(reviewed.records).flatMap(record => record.sprites).find(sprite => sprite.assetId === 'symbol.feather');
  const before = recipe('evade', ['camp:physical'], 101).componentArt.sprites.find(sprite => sprite.assetId === 'symbol.feather');
  const saved = source.css.left;
  try {
    source.css.left = '1%';
    const after = recipe('evade', ['camp:physical'], 102).componentArt.sprites.find(sprite => sprite.assetId === 'symbol.feather');
    assert.deepEqual(after, before, 'approved template is detached from mutable review working catalog');
  } finally { source.css.left = saved; }
});
test('mixed elements deduplicate aliases, preserve precedence and bound cues across actions and consumers', () => withModalDom(() => {
  for (const camp of ['physical', 'spell']) for (const action of ['attack', 'smash', 'counter', 'evade', 'sweep', 'defend', 'skill']) {
    const tags = [`camp:${camp}`, 'element:fire', 'element:cold', 'status:burn', 'status:bleed', 'status:frost'];
    const mixed = recipe(action, tags, 3);
    assert.deepEqual(mixed.elements, ['fire', 'frost']);
    assert.equal(mixed.componentArt.backgroundColor.color, '#9455c7');
    assert.strictEqual(mixed, recipe(action, [...tags, 'element:frost'].reverse(), 3));
    assert.ok(mixed.visualCues.length <= 4);
    assert.ok(mixed.componentArt.sprites.filter(row => row.id.startsWith('element-cue')).length <= 2);
    const objects = art => art.componentArt.sprites.filter(row => /^(object|secondaryObject)/.test(row.id));
    assert.deepEqual(objects(mixed), objects(recipe(action, tags, 5)), 'rank preserves weapon geometry');
  }
  const tags = ['camp:spell', 'element:lightning', 'element:alternation'];
  const lime = recipe('attack', tags);
  assert.equal(lime.componentArt.backgroundColor.color, '#9aca35');
  assert.strictEqual(lime, recipe('attack', ['element:alteration', ...tags].reverse()));
  const generic = recipe('attack', ['camp:physical', 'element:earth', 'element:wind', 'element:fire']);
  assert.strictEqual(generic, recipe('attack', ['element:wind', 'element:fire', 'camp:physical', 'element:earth']));
  assert.match(generic.componentArt.backgroundColor.color, /^#[0-9a-f]{6}$/);
  assert.equal(recipe('attack', ['camp:spell', 'damage:fire', 'damage:frost']).componentArt.backgroundColor.color, '#9455c7');
  const definition = { type: 'attack', cardTags: tags };
  assert.strictEqual(proceduralDefinitionArt(definition), lime);
  assert.strictEqual(playingCardArt({ cardId: 'mindSpike' }, { definition, style: 'Simple' }), lime);
  const reg = createRegistries(contentBundle);
  const card = renderCard(reg, { cardId: 'mindSpike' }, { definition: { ...reg.cards.get('mindSpike'), cardTags: tags }, artStyle: 'Simple' });
  assert.match(card.querySelector('[data-art-background-color="element:alteration+lightning"]').getAttribute('style'), /#9aca35/);
  assert.equal(PROCEDURAL_BACKGROUND_COLORS.element.fire, '#88552f');
  assert.equal(PROCEDURAL_BACKGROUND_COLORS.element.earth, '#705440');
  for (const prefix of ['element:', 'school:', 'damage:']) {
    const blood = recipe('attack', ['camp:spell', prefix + 'blood']);
    assert.equal(blood.componentArt.backgroundColor.color, '#b3271b');
    assert.ok(blood.componentArt.sprites.every(row => row.path));
  }
  const magic = recipe('attack', ['camp:spell']);
  const force = recipe('attack', ['camp:spell', 'element:force']);
  assert.notStrictEqual(magic, force);
  assert.equal(magic.componentArt.backgroundColor.color, '#427ec7');
  assert.equal(force.componentArt.backgroundColor.color, '#b3271b');
}));

test('missing, empty, conflicting and unsupported camp or action identities fail safely', () => {
  for (const tags of [[], ['camp:physical', 'camp:spell'], ['camp:unknown'], ['camp:spell', 'maneuver:invented'], ['camp:spell', 'maneuver:attack', 'maneuver:sweep']]) {
    assert.equal(recipe('attack', tags), null);
  }
  assert.equal(recipe('unknown'), null);
  assert.equal(recipe('attack', ['camp:physical', 'element:__proto__']), null);
  assert.equal(recipe('attack', ['camp:spell', 'element:cold', 'element:frost']).element, 'frost');
  assert.equal(recipe('attack', ['camp:spell', 'school:illusion', 'school:psychic']).element, 'psychic');
  assert.equal(recipe('attack', ['camp:physical', 'damage:cold', 'damage:frost']).element, 'frost');
  for (const tags of [
    ['element:fire', 'element:frost', 'school:divine'],
    ['school:fire', 'school:frost', 'damage:divine'],
  ]) assert.equal(recipe('attack', ['camp:spell', ...tags]).componentArt.backgroundColor.color, '#9455c7');
  for (const tags of [['element:fire', 'element:unknown'], ['school:unknown', 'damage:fire']]) {
    assert.equal(recipe('attack', ['camp:spell', ...tags]), null);
  }
  assert.equal(recipe('attack', ['camp:physical', 'damage:fire', 'damage:slashing']).element, 'fire');
  assert.equal(recipe('attack', ['camp:physical', 'damage:blood', 'damage:blunt']).componentArt.backgroundColor.color, '#b3271b');
});

test('Simple is procedural before dedicated and curated ID routes, while Reviewed and Legacy retain them', () => {
  const def = { type: 'attack', cardTags: ['camp:spell', 'maneuver:casting', 'element:fire'], rank: 3 };
  const samples = ['', 'future-card', 'mindSpike', 'gorefireSlash'].map(id => playingCardArt({ cardId: id, profileId: id }, {
    definition: { ...def, id, name: id, effects: [{ op: 'heal', amount: 999 }] }, style: 'Simple',
  }));
  for (const sample of samples) assert.strictEqual(sample, samples[0]);
  const reviewedArt = playingCardArt({ cardId: 'mindSpike' }, { definition: { ...def, id: 'mindSpike' }, style: 'Reviewed' });
  assert.strictEqual(reviewedArt.componentArt, reviewed.records.mindSpike);
  assert.equal(playingCardArt({ cardId: 'gorefireSlash' }, { definition: def, style: 'Legacy' }).path, playingCardArtwork({ cardId: 'gorefireSlash' }));
  assert.equal(resolveCardArtStyle({ cardArtStyle: 'Reviewed' }), 'Reviewed');
  assert.equal(resolveCardArtStyle({ cardArtStyle: 'Simple' }), 'Simple');
  for (const id of ['', 'mindSpike', 'gorefireSlash']) for (const cardTags of [[], null, undefined, ['camp:physical', 'camp:spell'], ['camp:spell', 'element:fire', 'element:unknown']]) {
    assert.equal(playingCardArt({ cardId: id, profileId: 'bladeAttack' }, { definition: { id, type: 'attack', cardTags }, style: 'Simple' }), null,
      'explicit invalid or empty tags never repair through card/profile identity');
  }
});
test('legacy adapter infers declared utility/status facts only when explicit cardTags are absent', () => {
  const def = { type: 'skill', tags: ['camp:physical'], effects: [{ op: 'heal', amount: 5 }, { op: 'applyStatus', status: 'burn' }] };
  const inferred = proceduralDefinitionArt(def);
  assert.ok(inferred.componentArt.sprites.some(sprite => sprite.assetId === 'G.object.0'));
  assert.deepEqual(inferred.statuses, [{ id: 'burn' }]);
  const explicit = { ...def, cardTags: ['camp:physical', 'effect:draw'] };
  const first = proceduralDefinitionArt(explicit);
  const changed = proceduralDefinitionArt({ ...explicit, effects: [{ op: 'removeStatus', target: 'self' }], evade: true, attack: { damageType: 'fire' } });
  assert.strictEqual(first, changed);
  assert.ok(first.componentArt.sprites.some(sprite => sprite.assetId === 'F.object.0'));
  assert.deepEqual(first.statuses, []);
  assert.equal(proceduralDefinitionArt({ ...def, cardTags: [] }), null);
  const healing = proceduralDefinitionArt({ type: 'skill', tags: ['camp:spell'], effects: [{ op: 'heal', amount: 8 }, { op: 'retain' }] });
  assert.ok(healing.componentArt.sprites.some(sprite => sprite.assetId === 'G.object.0'), 'healing plus Retain keeps the healing leaf; retaining a card is not drawing');
  assert.ok(!healing.componentArt.sprites.some(sprite => sprite.assetId === 'F.object.0'));
});
test('explicit utility identities outrank generic aliases in every tag order', () => {
  for (const tags of [
    ['camp:spell', 'effect:heal', 'retain'],
    ['retain', 'effect:heal', 'camp:spell'],
    ['reshuffle', 'camp:physical', 'effect:heal'],
    ['effect:heal', 'camp:physical', 'reshuffle'],
    ['fx:heal', 'camp:spell', 'retain'],
    ['retain', 'camp:spell', 'fx:heal'],
  ]) {
    const art = recipe('skill', tags);
    assert.ok(art.componentArt.sprites.some(sprite => sprite.assetId === 'G.object.0'));
    assert.ok(!art.componentArt.sprites.some(sprite => sprite.assetId === 'F.object.0'));
  }
  for (const tags of [['effect:heal', 'effect:draw'], ['effect:draw', 'effect:heal']]) {
    assert.ok(recipe('skill', ['camp:spell', ...tags]).componentArt.sprites.some(sprite => sprite.assetId === 'F.object.0'), 'multiple explicit effects use the existing catalog order');
  }
});
test('actual Core-bound projected tags remain authoritative when they omit a healing art cue', () => {
  const profile = resolveGameProfile({ formatVersion: 1, core: 'ashen.core@2.0.0', modules: {} });
  const reg = bindGameProfileRegistries(createRegistries(applyGameProfileToContent(contentBundle, profile)), profile);
  const run = createRunState({ registries: reg, classId: 'herald', seed: 5,
    profileMeta: { gameProfileUnlocks: { core: { completedRunIds: ['a', 'b', 'c'] } } } });
  const ref = run.deck.find(card => card.cardId === 'urgentHeal') || { cardId: 'urgentHeal' };
  const definition = playingCardDefinition(reg, ref, { rules: run });
  assert.ok(definition.keywords.includes('retain'), 'exercise the actual Core-bound Retain card');
  assert.ok(definition.effects.some(effect => effect.op === 'heal'));
  const art = playingCardArt(ref, { definition, registries: reg, style: 'Simple' });
  const expected = proceduralCardArt({ type: definition.type, tags: definition.cardTags, rank: definition.rank }, { registries: reg });
  assert.strictEqual(art, expected, 'no hidden DSL effect repairs the explicit projected tags');
  assert.ok(art.componentArt.sprites.some(sprite => sprite.assetId === 'I.object.0'));
  assert.ok(!art.componentArt.sprites.some(sprite => sprite.assetId === 'G.object.0'));
});
test('live definition rank wins canonical visual refs, ability rank zero is an explicit first visual rank', () => {
  const def = { id: 'future', type: 'attack', cardTags: ['camp:physical'], rank: 5 };
  assert.equal(illustratedArtwork({ cardId: 'strike', rank: 1 }, 'strike', { definition: def }).rank, 5);
  assert.equal(proceduralDefinitionArt({ ...def, rank: undefined, abilityRank: 0 }, { ref: { rank: 5 } }).rank, 1);
  assert.equal(proceduralDefinitionArt({ ...def, rank: undefined }, { ref: { rank: 3 } }).rank, 3);
  assert.equal(proceduralDefinitionArt({ ...def, rank: 3 }, { ref: { rank: 5 } }).rank, 3);
});
test('in-place refresh recomputes procedural art from the newly resolved live rank', () => withModalDom(() => {
  applyCardArtStyle({});
  const reg = createRegistries(contentBundle), ref = { cardId: 'strike', rank: 1 };
  const card = renderCard(reg, ref, { inspection: false }); document.body.append(card);
  const before = card.querySelector('[data-card-art-layers]').outerHTML;
  ref.rank = 3;
  assert.equal(refreshCard(card, { inspection: false }), true);
  const after = card.querySelector('[data-card-art-layers]').outerHTML;
  assert.notEqual(after, before, 'same element receives new rendered art intensity');
  assert.ok(card.querySelector('[data-card-art-component="O.object.0"]'));
}));
test('a mounted card repaints the live modifier and leaves compatible layers intact when range changes', () => withModalDom(() => {
  const registries = createRegistries(contentBundle);
  const ref = { cardId: 'strike', instanceId: 'live-art' };
  const base = registries.cards.get(ref.cardId);
  const definition = { ...base, range: 'melee', cardTags: ['camp:physical', 'maneuver:attack', 'range:melee', 'element:fire', 'main:buff:hp'] };
  const opts = (range, chargedEffects) => ({
    preview: { resolvedDefinition: { ...definition, range }, chargedEffects },
    inspection: false, artStyle: 'Simple',
  });
  const dexterity = [...base.effects, { op: 'changeAttribute', target: 'self', attribute: 'dexterity', amount: -2 }];
  const initial = opts('melee', dexterity);
  const card = renderCard(registries, ref, initial);
  document.body.append(card);
  const layers = () => [...card.querySelectorAll('[data-card-art-component]')].map(img => [
    img.getAttribute('data-art-layer'), img.getAttribute('data-card-art-component'), img.getAttribute('style'),
  ]);
  const melee = layers();
  const weapon = rows => rows.find(([role]) => role === 'object');
  const compatible = rows => rows.filter(([role]) => role !== 'object' && !role.endsWith('-aura'));
  assert.equal(weapon(melee)[1], 'O.object.0');
  assert.ok(melee.some(([role]) => role === 'modifier-debuff-dexterity-chevrons'));
  assert.ok(melee.some(([role]) => role === 'element-cue'));
  assert.equal(refreshCard(card, opts('reach', dexterity)), true);
  const reach = layers();
  assert.equal(weapon(reach)[1], 'weapon.spear');
  assert.deepEqual(compatible(reach), compatible(melee));
  assert.equal(reach.find(([role]) => role.endsWith('-aura'))[1], 'weapon.spear');

  const strength = [...base.effects, { op: 'changeAttribute', target: 'self', attribute: 'strength', amount: 2 }];
  assert.equal(refreshCard(card, opts('reach', strength)), true);
  assert.ok(layers().some(([role]) => role === 'modifier-buff-strength-chevrons'));
  assert.ok(!layers().some(([role]) => role === 'modifier-debuff-dexterity-chevrons'));

  assert.equal(refreshCard(card, opts('melee', [])), true);
  assert.equal(weapon(layers())[1], 'O.object.0');
  assert.ok(layers().some(([role]) => role === 'modifier-buff-hp-chevrons'));
  assert.equal(refreshCard(card, initial), true);
  assert.deepEqual(layers(), melee);
}));

test('review previews override artwork style locally without changing the saved global style', () => withModalDom(() => {
  applyCardArtStyle({});
  const reg = createRegistries(contentBundle);
  const reviewedCard = renderCard(reg, { cardId: 'mindSpike' }, { inspection: false, artStyle: 'Reviewed' });
  const simpleCard = renderCard(reg, { cardId: 'mindSpike' }, { inspection: false, artStyle: 'Simple' });
  assert.ok(reviewedCard.querySelector('[data-art-composition="C001"]'));
  assert.ok(simpleCard.querySelector('[data-art-composition^="procedural-"]'));
}));
test('invalid explicit Simple tags stay unresolved through the facade and mounted per-ID artwork layer', () => withModalDom(() => {
  applyCardArtStyle({});
  const reg = createRegistries(contentBundle);
  for (const cardId of ['defend', 'gorefireSlash', 'strike']) {
    const definition = { ...reg.cards.get(cardId), cardTags: ['camp:physical', 'camp:spell'] };
    const options = { definition, registries: reg, style: 'Simple' };
    assert.equal(illustratedArtwork({ cardId }, cardId, options), null);
    const card = renderCard(reg, { cardId }, { definition: { ...definition, cardTags: [] }, inspection: false, artStyle: 'Simple' });
    assert.equal(card.querySelector('.playing-card-art'), null, `${cardId}: no legacy painting repairs an invalid descriptor`);
    assert.ok(card.querySelector('[data-component="art"] .ic-glyph'), 'safe generic placeholder remains');
    assert.ok(illustratedArtwork({ cardId }, cardId, { ...options, style: 'Legacy' })?.path);
    assert.ok(illustratedArtwork({ cardId }, cardId, { ...options, style: 'Reviewed' })?.path);
  }
}));
test('an explicit custom artwork component still overrides the invalid Simple placeholder afterward', () => withModalDom(() => {
  applyCardArtStyle({});
  const reg = createRegistries(contentBundle), doc = CARD_COMPONENTS.cards.defend;
  const saved = doc.components.art;
  try {
    doc.components.art = { href: 'assets/cards/shield-defend-512.webp', fit: 'contain' };
    const definition = { ...reg.cards.get('defend'), cardTags: [] };
    const card = renderCard(reg, { cardId: 'defend' }, { definition, inspection: false, artStyle: 'Simple' });
    const custom = card.querySelector('[data-component="art"][data-custom-image="true"] img');
    assert.ok(custom, 'the separately authored custom appearance is still applied');
    assert.match(custom.src, /shield-defend-512\.webp$/);
  } finally { if (saved === undefined) delete doc.components.art; else doc.components.art = saved; }
}));
