#!/usr/bin/env node
// Players and enemies in one shape (owner 2026-10-17): games/ashenspire/packs/core/characters.json.
// Tags decide which block applies (character.player -> player, character.enemy -> enemy); stats use one
// algorithm (characters module: tagRules + statRules + gear + relics). Default decks are mostly card-pool
// keys resolved by class and weapon type (cardPools.json). Player HP follows the same formula as enemies.
//   node tools/characters-convert.mjs        (first run reads classes.json + starterDeck.json + enemies.json)
import { ReadComposedJson } from './lib/featureSources.mjs';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { enemyPools, enemyItemBonuses, resolveEnemyAttributes, mergeGameSettings, enemyLevel, characterSettings } from '../engine/kernel/gameConfig.js';
import { ModuleFolder } from './lib/gamePaths.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PACK = 'games/ashenspire/packs/core';
const json = p => JSON.parse(readFileSync(resolve(ROOT, p), 'utf8'));
const CHAR_DEFAULTS = 'engine/modules/characters/defaults.json';
// Every module the Core bundle selects, defaults merged with bundle settings, viewed as one settings object.
// The bundle holds feature placeholders (Poise's switch), so it is read composed.
const bundleModules = () => { const b = ReadComposedJson(ROOT, 'games/ashenspire/bundles/core/bundle.json');
  return Object.fromEntries(Object.entries(b.modules).filter(([id]) => ModuleFolder(ROOT, id) && existsSync(resolve(ROOT, ModuleFolder(ROOT, id), 'defaults.json')))
    .map(([id, entry]) => [id, mergeGameSettings(JSON.parse(readFileSync(resolve(ROOT, ModuleFolder(ROOT, id), 'defaults.json'), 'utf8')), entry.settings || {})])); };


export const CARD_POOLS = {
  strike: { slot: 'mainHand', byTag: { default: 'core.strike' }, byClass: {} },
  defend: { slot: 'offHand', fallbackSlot: 'mainHand', byTag: { default: 'core.defend' }, byClass: {} },
  counter: { slot: 'mainHand', byTag: { default: 'core.counter' }, byClass: {} },
  smash: { slot: 'mainHand', byTag: { default: 'core.smash' }, byClass: {} },
  sweep: { slot: 'mainHand', byTag: { default: 'core.sweep' }, byClass: {} },
  evade: { slot: 'offHand', fallbackSlot: 'mainHand', byTag: { default: 'core.evade' }, byClass: {} },
  special: { slot: 'mainHand', byTag: {}, byClass: {} },
};

// Unified enemy row from an enemies-module row.
export function enemyCharacter(row) {
  const { id, name, tier, attributes, attributePriority, priorityWeights, variance, attributeCaps, attributePoints,
    defaultDeck, defaultGear, defaultRelics, levelProfile, art, size, tint, artFaces, ...rest } = row;
  return {
    id, name, tags: ['character.enemy', `tier.${tier}`],
    ...(attributes && Object.keys(attributes).length ? { attributes } : {}),
    attributePriority, ...(priorityWeights ? { priorityWeights } : {}), ...(variance ? { variance } : {}),
    ...(attributeCaps ? { attributeCaps } : {}), ...(attributePoints !== undefined ? { attributePoints } : {}),
    levelProfile, defaultDeck, defaultGear: defaultGear || [], defaultRelics: defaultRelics || [],
    presentation: { art, size, ...(tint ? { tint } : {}), ...(artFaces ? { artFaces } : {}) },
    enemy: rest,
  };
}

function playersFromClasses() {
  const classes = json(`${PACK}/classes.json`), starter = json(`${PACK}/starterDeck.json`);
  const pool = id => ({ 'core.strike': 'strike', 'core.defend': 'defend', 'core.counter': 'counter', 'core.smash': 'smash', 'core.sweep': 'sweep' })[id];
  return classes.map(c => {
    CARD_POOLS.special.byClass[`class.${c.id}`] = { default: c.specialCardId };
    return {
      id: c.id, name: c.name.replace(/\s+/g, '_'), tags: ['character.player', `class.${c.id}`, 'training.basic'],
      attributes: c.attributes,
      attributePriority: Object.keys(c.attributes).sort((a, b) => c.attributes[b] - c.attributes[a]),
      level: 1,
      // Owner 2026-10-17: 11 cards by default; the equipped weapon decides which version of each.
      defaultDeck: [{ pool: 'strike', copies: 3 }, { pool: 'defend', copies: 2 }, { pool: 'counter', copies: 1 }, { pool: 'smash', copies: 1 },
        { pool: 'sweep', copies: 1 }, { pool: 'evade', copies: 1 }, { card: 'base.draw', copies: 1 }, { pool: 'special', copies: starter.classSpecificCopies }],
      defaultGear: [...(c.loadout.rightHand ? [{ key: 'mainHand', id: c.loadout.rightHand }] : []), ...(c.loadout.leftHand ? [{ key: 'offHand', id: c.loadout.leftHand }] : [])],
      defaultRelics: [],
      presentation: { art: c.id, size: 'medium' },
      player: { specialCardId: c.specialCardId, description: c.description },
    };
  });
}

export function writeCharacters({ enemies } = {}) {
  const path = resolve(ROOT, PACK, 'characters.json');
  const existing = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
  const players = existing ? existing.filter(c => c.tags.includes('character.player')) : playersFromClasses();
  // Keep player decks on the 11-card default when re-running.
  for (const p of players) if (!p.defaultDeck.some(e => e.pool === 'evade')) p.defaultDeck.splice(5, 0, { pool: 'evade', copies: 1 });
  if (existing) for (const p of players) CARD_POOLS.special.byClass[`class.${p.id}`] = { default: p.player.specialCardId };
  const enemyRows = enemies ? enemies.map(enemyCharacter) : existing.filter(c => c.tags.includes('character.enemy'));
  // Calibrate class base HP: legacy max HP minus what attributes + level + starting gear already give.
  const defaults = json(CHAR_DEFAULTS);
  const bundle = json('games/ashenspire/bundles/core/bundle.json');
  const gearSettings = mergeGameSettings(json('engine/modules/gear/defaults.json'), bundle.modules.gear?.settings || {});
  const settings = characterSettings(bundleModules());
  const content = { gear: json(`${PACK}/gear.json`), enemyRelics: json(`${PACK}/enemyRelics.json`) };
  // Owner 2026-10-17: no calibration to legacy max HP; players follow the shared formula.
  writeFileSync(resolve(ROOT, CHAR_DEFAULTS), JSON.stringify(defaults, null, 2) + '\n');
  writeFileSync(path, JSON.stringify([...players, ...enemyRows], null, 2) + '\n');
  writeFileSync(resolve(ROOT, PACK, 'cardPools.json'), JSON.stringify(CARD_POOLS, null, 2) + '\n');
  return { players: players.length, enemies: enemyRows.length, classHp: Object.fromEntries(players.map(p => [p.id, defaults.tagRules[`class.${p.id}`].pools.hp])) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const enemies = existsSync(resolve(ROOT, PACK, 'enemies.json')) ? json(`${PACK}/enemies.json`) : undefined;
  console.log(writeCharacters({ enemies }));
}
