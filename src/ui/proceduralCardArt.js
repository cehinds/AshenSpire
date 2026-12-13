import { UiPaint } from '../content/uiPaint.js';
import { layeredCardArtCatalog as base } from '../content/layeredCardArt.generated.js';
import { reviewedCardArtCatalog as reviewed } from '../content/reviewedCardArt.generated.js';
import { balance } from '../content/balance.js';
import { approvedCardArt } from './layeredCardArt.js';
import { cardRank } from '../model/cardRank.js';
import {
    ConfiguredStatusSymbol,
    StatusCueId as statusCueId,
    StatusSymbolConfig,
    StatusSymbolSprites,
} from './cardStatusSymbols.js';

const actions = ['attack', 'smash', 'counter', 'evade', 'sweep', 'defend'];
const weaponActions = ['attack', 'smash', 'counter', 'sweep'];
const aliases = { defense: 'defend', evasion: 'evade' };
const elements = ['force', 'fire', 'lightning', 'earth', 'frost', 'psychic', 'alteration', 'divine', 'necrotic', 'wind', 'blood'];
const elementAliases = { alternation: 'alteration', illusion: 'psychic', decay: 'necrotic', cold: 'frost', holy: 'divine', sacred: 'divine', arcane: 'force' };
const elementOf = value => elements.includes(value) ? value : Object.hasOwn(elementAliases, value) ? elementAliases[value] : null;
const freeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze); Object.freeze(value);
  }
  return value;
};
const clone = value => structuredClone(value);
const physicalWeapons = {
  spear: { assetId: 'weapon.spear', path: 'assets-display/card-cutouts/weapon.spear.png' },
  bow: { assetId: 'weapon.bow', path: 'assets/equipment/icon_shortbow.webp' },
};
const weaponAssets = new Set(['O.object.0', 'O.object.1', 'L.object.4', 'V.object.0', 'weapon.spear', 'weapon.bow']);
// Color blending replaces hue/saturation while retaining the source luminance.
// Element identity alone selects the background; statuses keep their own PNG cues.
export const PROCEDURAL_BACKGROUND_COLORS = freeze({
  physical: UiPaint.proceduralCardArt.physical, magic: UiPaint.proceduralCardArt.magic,
  element: {
    force: UiPaint.proceduralCardArt.force, blood: UiPaint.proceduralCardArt.blood, fire: UiPaint.proceduralCardArt.fire, lightning: UiPaint.proceduralCardArt.lightning, alteration: UiPaint.proceduralCardArt.alteration, earth: UiPaint.proceduralCardArt.earth,
    frost: UiPaint.proceduralCardArt.frost, psychic: UiPaint.proceduralCardArt.psychic, divine: UiPaint.proceduralCardArt.divine, necrotic: UiPaint.proceduralCardArt.necrotic, wind: UiPaint.proceduralCardArt.wind,
  },
  mixed: { 'fire+frost': UiPaint.proceduralCardArt.fireAndFrost, 'alteration+lightning': UiPaint.proceduralCardArt.alterationAndLightning },
});
function backgroundColor(selected, category) {
  if (!selected.length) return category === 'magical'
    ? { id: 'camp:spell', color: PROCEDURAL_BACKGROUND_COLORS.magic }
    : { id: 'camp:physical', color: PROCEDURAL_BACKGROUND_COLORS.physical };
  const key = selected.join('+');
  // Other combinations average the canonical palette's sRGB channels equally.
  const color = PROCEDURAL_BACKGROUND_COLORS.mixed[key] || (selected.length === 1
    ? PROCEDURAL_BACKGROUND_COLORS.element[selected[0]]
    : '#' + [1, 3, 5].map(offset => Math.round(selected.reduce((sum, id) =>
      sum + parseInt(PROCEDURAL_BACKGROUND_COLORS.element[id].slice(offset, offset + 2), 16), 0) / selected.length)
      .toString(16).padStart(2, '0')).join(''));
  return { id: `element:${key}`, color };
}
// One approved effect layer per presentation `fx:` tag (asset-data/card-art/reviewed-library.json effectLayers).
const effectLayers = Object.freeze(reviewed.effectLayers || {});
const modifierArt = freeze(clone(reviewed.proceduralModifiers));
const modifierLayers = [modifierArt.object, modifierArt.aura, modifierArt.chevrons];
const modifierWidth = Math.max(...modifierLayers.map(layer => 2 * Math.abs(layer.x) + layer.width));
const modifierHeight = Math.max(...modifierLayers.map(layer => 2 * Math.abs(layer.y) + layer.height));
const modifierAssets = freeze(clone(Object.fromEntries([
  modifierArt.chevrons.assetId,
  ...Object.values(modifierArt.stats).map(stat => stat.assetId).filter(Boolean),
].map(id => [id, reviewed.assets[id]]))));
// Build a semantic sprite/template pool once. Record IDs and labels never route art.
const spritesByAsset = new Map(), statusObjects = new Map();
for (const recipe of Object.values(reviewed.records)) {
  for (const sprite of recipe.sprites) if (!spritesByAsset.has(sprite.assetId)) spritesByAsset.set(sprite.assetId, freeze(clone(sprite)));
  if (recipe.rule === 'status-symbol') for (const cue of recipe.visualCues) {
    if (cue.startsWith('status:') && !statusObjects.has(cue.slice(7))) {
      statusObjects.set(cue.slice(7), freeze(clone(recipe.sprites.find(sprite => sprite.id.startsWith('object')))));
    }
  }
}
const statusesById = new Map();
for (const [assetId, sprite] of spritesByAsset) {
  const match = /^cue\.([\w-]+)\.(glow|mark)$/.exec(assetId);
  if (match) {
    const row = statusesById.get(match[1]) || [];
    row.push(sprite); statusesById.set(match[1], row);
  }
}
const globalCache = new Map(), registryCaches = new WeakMap();
const canonicalTags = tags => [...new Set((Array.isArray(tags) ? tags : []).map(tag => typeof tag === 'string' ? tag : tag?.id)
  .filter(tag => typeof tag === 'string' && tag.length <= 100 && /^[\w:.-]+$/.test(tag))
  .map(tag => ['fx:heal', 'fx:draw', 'fx:cleanse'].includes(tag) ? `effect:${tag.slice(3)}` : tag))].sort();
const identity = (tags, prefix) => {
  const values = [...new Set(tags.filter(tag => tag.startsWith(prefix)).map(tag => tag.slice(prefix.length)))];
  return values.length === 1 ? values[0] : null;
};
function elementIdentity(tags) {
  for (const prefix of ['element:', 'school:', 'damage:']) {
    const values = [...new Set(tags.filter(tag => tag.startsWith(prefix)).map(tag => {
      const raw = tag.slice(prefix.length);
      return elementOf(raw) || raw;
    }))];
    if (!values.length) continue;
    if (prefix === 'damage:') return { elements: values.filter(value => elementOf(value)).sort() };
    // Physical damage types remain valid unthemed contacts. Invalid explicit
    // element/school identities cannot silently fall through to another school.
    if (values.some(value => !elementOf(value))) return { conflict: true, elements: [] };
    return { elements: values.sort() };
  }
  return { elements: [] };
}
function statusExists(registries, id, symbol)
{
  const registry = registries?.statuses;
  if (!registry)
  {
      return Boolean(symbol) || statusesById.has(statusCueId(id));
  }
  if (typeof registry.has === 'function' && !registry.has(id)) return false;
  try { return !!(typeof registry.get === 'function' ? registry.get(id) : registry.find?.(row => row.id === id)); }
  catch { return false; }
}

function cardStatuses(tags, registries, config)
{
    const statuses = new Map();
    for (const tag of tags.filter((tag) => tag.startsWith('status:')))
    {
        const id = tag.slice('status:'.length);
        const symbol = ConfiguredStatusSymbol(config, id);
        if (statusExists(registries, id, symbol))
        {
            statuses.set(id, symbol);
        }
    }
    return statuses;
}
function withOpacity(sprite, intensity) {
  const result = clone(sprite);
  const opacity = Number((Number(result.css.opacity ?? 1) * intensity).toFixed(4));
  result.css.opacity = String(opacity);
  if (result.transform) result.transform.opacity = opacity;
  return result;
}

function statModifier(tag) {
  const [polarity, rawStat, extra] = tag.split(':');
  const key = rawStat?.toLowerCase();
  const stat = Object.hasOwn(modifierArt.statAliases, key) ? modifierArt.statAliases[key] : key;
  if (extra !== undefined || !Object.hasOwn(modifierArt.polarities, polarity)
    || !Object.hasOwn(modifierArt.stats, stat)) return null;
  const entry = modifierArt.stats[stat];
  // Pending cutouts use the ordinary action and status art.
  return modifierAssets[entry.assetId] ? { tag: `${polarity}:${stat}`, polarity, stat, ...entry } : null;
}

function selectStatModifiers(tags, allTags) {
  const stats = new Set(tags.map(tag => statModifier(tag)?.stat));
  const chosen = modifierArt.priority.find(id => stats.has(id));
  if (!chosen) return [];
  // Both directions of a winning stat still matter when they come from different effects.
  const modifiers = new Map(allTags.map(statModifier).filter(Boolean).map(row => [row.tag, row]));
  return [modifiers.get(`buff:${chosen}`), modifiers.get(`debuff:${chosen}`)].filter(Boolean);
}

function effectGroups(tags, secondaryTags) {
  const normalize = tags => canonicalTags(canonicalTags(tags).map(tag => statModifier(tag)?.tag || tag));
  const hasScope = /^(main|secondary):(?=(?:buff|debuff|effect|fx|status):)/;
  const scoped = prefix => normalize(tags.filter(tag => tag.startsWith(prefix) && hasScope.test(tag)).map(tag => tag.slice(prefix.length)));
  const explicitMain = new Set(scoped('main:'));
  const secondarySet = new Set([...scoped('secondary:'), ...normalize(secondaryTags)]);
  const unscoped = normalize(tags.map(tag => tag.replace(hasScope, '')));
  const secondary = unscoped.filter(tag => secondarySet.has(tag));
  const main = unscoped.filter(tag => explicitMain.has(tag) || !secondarySet.has(tag));
  return { tags: unscoped, groups: { main, secondary } };
}

function groupObject(tags, allTags, availableStatuses)
{
  const modifiers = selectStatModifiers(tags, allTags);
  // An explicit effect identity outranks compatibility aliases such as Retain.
  const utility = base.selection.utility.find(rule => rule.tags.some(tag => tag.startsWith('effect:') && tags.includes(tag)))
    || base.selection.utility.find(rule => rule.tags.some(tag => tags.includes(tag)));
  const status = tags.filter(tag => tag.startsWith('status:')).map(tag => tag.slice(7))
    .find((id) => availableStatuses.has(id)
        && (availableStatuses.get(id) || statusObjects.has(statusCueId(id))));
  const candidates = { stat: modifiers.length ? { modifiers } : null, utility: utility ? { utility } : null, status: status ? { status } : null };
  return modifierArt.effectObjectOrder.map(kind => candidates[kind]).find(Boolean);
}

function statModifierLayers(modifiers, layout, coordinateSpace, startZ, primary) {
  const { object, aura, chevrons, polarities } = modifierArt;
  const { polarity, stat, assetId } = modifiers[0];
  const opposing = modifiers.length > 1;
  const size = Math.min(layout.width / modifierWidth, layout.height / modifierHeight, layout.maxSize);
  const centerX = layout.x + layout.width / 2, centerY = layout.y + layout.height / 2;
  const objectScale = layout.objectScale ? modifierArt.stats[stat].centerObjectScale ?? layout.objectScale : 1;
  let zIndex = startZ;

  function sprite(role, id, layer, direction, { filter, tint } = {}) {
    const { path, name: label } = modifierAssets[id];
    const { rotation, opacity, blendMode } = layer;
    const offsetY = role === 'chevrons' ? layout.chevronsOffsetY : layout.objectOffsetY;
    const x = centerX + layer.x * size, y = centerY + (layer.y + (offsetY ?? 0)) * size;
    const layerScale = role === 'chevrons' ? size : size * objectScale;
    const width = layer.width * layerScale, height = layer.height * layerScale;
    const radians = rotation * Math.PI / 180;
    const cosine = Math.cos(radians), sine = Math.sin(radians);
    const z = zIndex++;
    return {
      id: `modifier-${direction}-${stat}-${role}`, assetId: id, path, label, zIndex: z,
      ...(tint !== undefined ? { modifierTint: { polarity: direction, strength: tint } } : {}),
      transform: { x, y, width, height, rotation, opacity, blendMode },
      affine: [cosine, sine, -sine, cosine],
      css: {
        position: 'absolute', left: `${x / coordinateSpace.width * 100}%`, top: `${y / coordinateSpace.height * 100}%`,
        width: `${width / coordinateSpace.width * 100}%`, height: `${height / coordinateSpace.height * 100}%`,
        objectFit: 'contain', transformOrigin: '50% 50%', transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
        opacity: String(opacity), mixBlendMode: blendMode, ...(filter ? { filter } : {}), pointerEvents: 'none', zIndex: String(z),
      },
    };
  }

  const style = polarities[polarity];
  const auraLayer = sprite('aura', assetId, aura, opposing ? 'mixed' : polarity, {
    filter: opposing ? aura.mixedFilter : `${style.tint} ${style.aura}`,
  });
  const arrows = modifiers.map(({ polarity: direction }, index) => {
    const layer = { ...chevrons, rotation: polarities[direction].rotation };
    if (opposing) {
      layer.x += (index === 0 ? -1 : 1) * chevrons.opposingX;
      layer.width *= chevrons.opposingScale;
      layer.height *= chevrons.opposingScale;
    }
    return sprite('chevrons', chevrons.assetId, layer, direction, {
      tint: 1, filter: `drop-shadow(0 0 ${chevrons.glowRadius}px ${polarities[direction].glow})`,
    });
  });
  if (primary) {
    const { left, top, width, height, transform } = primary.css;
    const opacity = aura.stanceOpacity;
    Object.assign(auraLayer, { assetId: primary.assetId, path: primary.path, label: primary.label,
      affine: primary.affine, transform: { ...primary.transform, opacity } });
    Object.assign(auraLayer.css, { left, top, width, height, transform, opacity: String(opacity) });
    return [auraLayer, ...arrows];
  }
  return [auraLayer, ...arrows, sprite('object', assetId, object, opposing ? 'mixed' : polarity,
    { tint: !opposing && object.edgeTintStrength > 0 ? object.tintStrength : undefined })];
}

const layerPriority = new Map(modifierArt.layerOrder.map((role, index) => [role, index]));
function spritePriority(sprite) {
  const id = sprite.id;
  if (id === 'background') return layerPriority.get('background');
  if (id.endsWith('-chevrons')) return layerPriority.get('chevrons');
  if (id === 'backEffect' || id.endsWith('-aura')) return layerPriority.get('aura');
  if (/^(?:object|secondaryObject)(?:-|$)/.test(id) || id.endsWith('-object')) return layerPriority.get('object');
  if (id === 'foreground' && /^Z\.effect\./.test(sprite.assetId)) return layerPriority.get('projectile');
  return layerPriority.get('effect');
}

/** Pure presentation from effective card tags, effect roles and one-based rank. */
export function proceduralCardArt({ type, tags, secondaryTags, rank } = {}, { registries } = {}) {
  const context = effectGroups(canonicalTags(tags), secondaryTags);
  tags = context.tags;
  const camp = identity(tags, 'camp:');
  if (camp !== 'physical' && camp !== 'spell') return null;
  const explicit = tags.some(tag => tag.startsWith('maneuver:'));
  let maneuver = identity(tags, 'maneuver:');
  let projectile = tags.some(tag => ['delivery:projectile', 'delivery:ranged', 'delivery:cast', 'maneuver:casting', 'maneuver:ranged'].includes(tag));
  if (explicit && !maneuver) return null;
  type = Object.hasOwn(aliases, type) ? aliases[type] : type;
  if (['casting', 'ranged'].includes(maneuver)) maneuver = ['skill', 'power'].includes(type) ? 'skill' : 'attack';
  maneuver = (Object.hasOwn(aliases, maneuver) ? aliases[maneuver] : maneuver) || (['skill', 'power'].includes(type) ? 'skill' : type);
  if (!actions.includes(maneuver) && maneuver !== 'skill') return null;
  if (tags.includes('delivery:melee')) projectile = false;
  const category = camp === 'spell' ? 'magical' : 'physical';
  if (category === 'magical') {
    if (tags.includes('range:melee')) projectile = false;
    else if (maneuver === 'attack' && (tags.includes('range:reach') || tags.includes('range:ranged'))) {
      projectile = true;
    }
    if (maneuver === 'skill' && tags.includes('effect:block')) {
      const mainUtility = base.selection.utility.some(rule =>
        rule.tags.some(tag => tag.startsWith('effect:') && context.groups.main.includes(tag)),
      );
      if (!mainUtility) maneuver = 'defend';
    }
  }
  // Ranged identity wins over Reach on cards carrying both compatible ranges.
  // Defensive and utility icons keep their action silhouette.
  const rangedWeapon = tags.includes('range:ranged') || projectile
    && tags.some(tag => ['delivery:projectile', 'delivery:ranged', 'maneuver:ranged'].includes(tag));
  const preserveWeapon = weaponActions.includes(maneuver);
  const weapon = category === 'physical' && preserveWeapon
    ? rangedWeapon ? 'bow'
      : tags.includes('range:reach') ? 'spear' : null
    : null;
  const identityElement = elementIdentity(tags);
  if (identityElement.conflict) return null;
  const selectedElements = identityElement.elements;
  const element = selectedElements[0] || (category === 'magical' ? 'force' : null);
  const templateElement = element === 'blood' ? 'force' : element;
  const stanceObjectWins = modifierArt.stanceActions.includes(maneuver);
  const config = StatusSymbolConfig(registries);
  const availableStatuses = cardStatuses(tags, registries, config);
  const effectGroupsInOrder = modifierArt.effectGroupOrder.map(role => context.groups[role]);
  const effectObject = stanceObjectWins
      ? null
      : effectGroupsInOrder.map((group) => groupObject(group, tags, availableStatuses))
          .find(Boolean);
  const primarySymbol = availableStatuses.get(effectObject?.status);
  const visibleModifiers = effectObject?.modifiers
    || effectGroupsInOrder.map(group => selectStatModifiers(group, tags)).find(group => group.length) || [];
  const utility = effectObject?.utility;
  const replacedStatuses = new Set(visibleModifiers.flatMap(modifier => modifier.statuses));
  const cueRoom = 3 - Number(visibleModifiers.length > 0);
  const elementRoom = Math.min(cueRoom - Number(Boolean(primarySymbol)), 2);
  const cueElements = (selectedElements.length ? selectedElements : element ? [element] : [])
      .slice(0, elementRoom);
  rank = cardRank({ rank });
  const orderedStatuses = primarySymbol
      ? new Set([effectObject.status, ...availableStatuses.keys()])
      : availableStatuses.keys();
  const statuses = [...orderedStatuses]
      .filter((id) => (primarySymbol && id === effectObject.status) || !replacedStatuses.has(id))
      .slice(0, cueRoom - cueElements.length);
  const symbols = statuses.map((status) => availableStatuses.get(status));
  const symbolChoices = symbols.map((symbol) => symbol && [symbol.asset.id, symbol.treatment]);
  const symbolLayout = config.statusSymbolLayout ?? StatusSymbolConfig().statusSymbolLayout;
  // A presentation `fx:` tag paints its approved effect layer while the four visual identities have room (one at most).
  const effectRoom = Math.min(1, cueRoom - cueElements.length - statuses.length);
  const effects = tags.filter(tag => tag.startsWith('fx:') && Object.hasOwn(effectLayers, tag)).slice(0, effectRoom);
  const modifierTags = visibleModifiers.map(modifier => modifier.tag);
  const etherealColors = registries?.balance?.cardArt?.etherealElementColors
    ?? balance.cardArt?.etherealElementColors
    ?? {};
  const etherealColor = selectedElements.length > 0 && element
    ? (etherealColors[element] || '')
    : '';
  const etherealScale = registries?.balance?.cardArt?.etherealElementScale
    ?? balance.cardArt?.etherealElementScale
    ?? 1.35;
  const key = JSON.stringify([
      category,
      maneuver,
      selectedElements,
      projectile,
      weapon,
      utility?.code,
      effectObject?.status,
      primarySymbol?.asset.id,
      Boolean(effectObject?.modifiers),
      statuses,
      symbolChoices,
      symbols.some(Boolean) && symbolLayout,
      effects,
      modifierTags,
      etherealColor,
      rank,
  ]);
  let cache = globalCache;
  if (registries && typeof registries === 'object') {
    if (!registryCaches.has(registries)) registryCaches.set(registries, new Map());
    cache = registryCaches.get(registries);
  }
  if (cache.has(key)) return cache.get(key);
  const deliveryTags = projectile ? [...tags, 'delivery:projectile'] : tags.filter(tag => !base.selection.projectileTags.includes(tag));
  // Pass the chosen cue alone so the lower-level compatibility selector cannot
  // restore a generic alias's priority over the explicit semantic choice.
  const selectionTags = maneuver === 'skill' ? utility?.tags.filter(tag => tag.startsWith('effect:')) || [] : deliveryTags;
  let art = approvedCardArt({ category, maneuver, element: templateElement, tags: selectionTags, def: {} });
  if (maneuver === 'counter') art = approvedCardArt({ category: 'physical', maneuver, element: templateElement, tags: [], def: {} });
  if (maneuver === 'skill' && !art) art = approvedCardArt({ category: 'magical', maneuver, element: templateElement, tags: selectionTags, def: {} });
  if (maneuver === 'evade') {
    art = approvedCardArt({ category: 'magical', maneuver: 'skill', element: templateElement, tags: [], def: {} });
    art = { ...art, code: 'procedural-evade', sprites: [art.sprites[0], { ...clone(spritesByAsset.get('symbol.feather')), id: 'object' }] };
  }
  if (!art) return null;
  art = clone(art);
  art.backgroundColor = backgroundColor(selectedElements, category);
  if (maneuver === 'counter') {
    const shield = art.sprites.find(sprite => sprite.id === 'object');
    const hammer = art.sprites.find(sprite => sprite.id === 'secondaryObject');
    const source = approvedCardArt({ category: 'physical', maneuver: 'smash', tags: [], def: {} }).sprites.find(sprite => sprite.id === 'object');
    // Change only the cloned procedural recipe, never the approved catalog.
    Object.assign(hammer, { assetId: source.assetId, path: source.path, label: source.label, zIndex: Number(shield.zIndex) + 5 });
    // The approved hammer points head-down; turn it head-up/right and size its
    // complete silhouette inside the 512×640 well rather than reuse sword bounds.
    Object.assign(hammer.transform, { x: 280, y: 310, width: 340, height: 425, rotationDeg: 180, scaleX: 1, scaleY: 1 });
    hammer.affine = [-1, 0, 0, -1];
    Object.assign(hammer.css, { left: '54.6875%', top: '48.4375%', width: '66.40625%', height: '66.40625%',
      transform: 'translate(-50%, -50%) rotate(180deg) scale(1, 1)', zIndex: String(hammer.zIndex) });
  }
  if (weapon) {
    const object = art.sprites.find(sprite => sprite.id === (maneuver === 'counter' ? 'secondaryObject' : 'object'));
    Object.assign(object, physicalWeapons[weapon]);
    delete object.label;
    // Both reused assets are square transparent cutouts. Preserve the complete
    // silhouette, its native diagonal and the Counter's front-of-shield order.
    // The accepted spear's 1254px alpha bounds are x69..1223/y25..1217.
    // Centering its enlarged silhouette keeps the complete tip and handle visible.
    const size = weapon === 'spear' ? maneuver === 'counter' ? 459 : 548 : maneuver === 'counter' ? 340 : 432;
    if (weapon === 'spear' && maneuver !== 'counter') {
      object.transform.x = 248;
      object.css.left = '48.4375%';
    }
    Object.assign(object.transform, { width: size, height: size, rotationDeg: 0, scaleX: 1, scaleY: 1 });
    object.affine = [1, 0, 0, 1];
    Object.assign(object.css, { width: `${size / 512 * 100}%`, height: `${size / 640 * 100}%`,
      transform: 'translate(-50%, -50%) rotate(0deg) scale(1, 1)' });
  }
  // Status utilities can use their approved symbol, while action silhouettes stay fixed.
  if (effectObject?.modifiers) {
    art.sprites = art.sprites.filter(sprite => sprite.id === 'background');
  } else if (primarySymbol) {
    art.sprites = [
        art.sprites.find((sprite) => sprite.id === 'background'),
        ...StatusSymbolSprites({
            symbol: primarySymbol,
            status: effectObject.status,
            space: art.coordinateSpace,
        }),
    ];
  } else if (maneuver === 'skill' && !utility) {
    const statusObject = statusObjects.get(statusCueId(effectObject?.status));
    if (statusObject) {
      art.sprites = [art.sprites.find(sprite => sprite.id === 'background'), { ...clone(statusObject), id: 'object' }];
    } else if (category === 'physical') {
      const skillObject = clone(reviewed.proceduralObjects.skill);
      art.sprites = art.sprites.map(sprite => {
        if (sprite.id === 'object') {
          return { ...skillObject, zIndex: sprite.zIndex, css: { ...skillObject.css, zIndex: sprite.css.zIndex } };
        }
        // The borrowed spell template uses a purple aura on both sides of the object.
        if (sprite.assetId === 'I.effect.0') sprite.css.filter = 'grayscale(1)';
        return sprite;
      });
    }
  }
  for (const sprite of art.sprites.filter(sprite => /^(?:object|secondaryObject)(?:-|$)/.test(sprite.id))) {
    const outline = weaponAssets.has(sprite.assetId)
      ? `drop-shadow(0 0 0.9px ${UiPaint.proceduralCardArt.primaryGlow})`
      : `drop-shadow(0 0 0.9px ${UiPaint.proceduralCardArt.secondaryGlow})`;
    sprite.css.filter = [sprite.css.filter === 'none' ? '' : sprite.css.filter,
      outline].filter(Boolean).join(' ');
  }
  if (etherealColor) {
    const targetOpacity = registries?.balance?.cardArt?.etherealElementOpacity
      ?? balance.cardArt?.etherealElementOpacity;
    const glowFilter = `drop-shadow(0 0 8px ${etherealColor})`;
    for (const sprite of art.sprites.filter(sprite => /^Y\.effect\./.test(sprite.assetId))) {
      const existing = sprite.css.filter && sprite.css.filter !== 'none' ? sprite.css.filter : '';
      sprite.etherealTint = { element, color: etherealColor, scale: etherealScale };
      sprite.css.filter = [existing, glowFilter].filter(Boolean).join(' ');
      sprite.css.mixBlendMode = 'screen';
      if (Number.isFinite(targetOpacity) && targetOpacity > Number(sprite.css.opacity ?? 0)) {
        sprite.css.opacity = String(targetOpacity);
      }
    }
  }
  // Physical Sweep has independent slash PNGs. Align their curve with the
  // scythe blade without rotating its object or the combined magical blade.
  if (maneuver === 'sweep' && category === 'physical') {
    for (const sprite of art.sprites.filter(sprite => sprite.assetId === 'C.effect.0')) {
      sprite.transform.rotationDeg = 90;
      sprite.affine = [0, 1, -1, 0];
      sprite.css.transform = 'translate(-50%, -50%) rotate(90deg) scale(1, 1)';
    }
  }
  const cueSprites = [];
  // A projectile already carries its element. Every other action retains its
  // silhouette and adds the approved elemental PNG (blue/mint alone is not an
  // element identity, and Counter deliberately uses the separate real weapon).
  for (const selected of cueElements.slice(0, 2)) {
    const cueElement = selected === 'blood' ? 'force' : selected;
    if (art.sprites.some(sprite => sprite.assetId === `Z.effect.${base.selection.projectiles[cueElement]}`)) continue;
    const source = base.compositions[`Z0${base.selection.projectiles[cueElement]}`].layers.find(sprite => sprite.id === 'foreground');
    cueSprites.push({ ...clone(source), id: cueElements.length === 1 ? 'element-cue' : `element-cue-${selected}`,
      path: base.assets[source.assetId].path, css: { ...source.css, opacity: String(0.23 / Math.min(cueElements.length, 2)) } });
  }
  // Status overlays must paint over the complete weapon/shield assembly.
  // Boost the cloned cue only; keep the approved catalog and rank scale intact.
  let statusZ = Math.max(0, ...[...art.sprites, ...cueSprites].map(sprite => Number(sprite.css.zIndex ?? sprite.zIndex ?? 0))) + 1;
  let symbolSlot = 0;
  const fixedMarks = new Set();
  for (const id of statuses) {
    const symbol = availableStatuses.get(id);
    if (symbol && statusCueId(id) === statusCueId(effectObject?.status))
    {
        continue;
    }
    const position = symbolLayout?.positions?.[symbolSlot];
    if (symbol && position)
    {
        const stack = StatusSymbolSprites({
            symbol,
            status: id,
            layout: symbolLayout,
            position,
            space: art.coordinateSpace,
            zIndex: statusZ,
        });
        cueSprites.push(...stack);
        statusZ += stack.length;
        fixedMarks.add(`status-${id}-mark`);
        symbolSlot++;
        continue;
    }
    const cues = statusesById.get(statusCueId(id)) || statusesById.get('prepared');
    for (const source of cues || []) {
      const cue = clone(source), opacity = Math.min(0.65, Number(cue.css.opacity ?? 1) * 1.3);
      cue.id = `status-${id}-${source.assetId.endsWith('.mark') ? 'mark' : 'glow'}`;
      cue.zIndex = statusZ++;
      Object.assign(cue.css, { zIndex: String(cue.zIndex), opacity: String(opacity) });
      if (cue.transform) cue.transform.opacity = opacity;
      cueSprites.push(cue);
    }
  }
  for (const tag of effects) {
    const layer = clone(effectLayers[tag]);
    layer.zIndex = statusZ++;
    layer.css.zIndex = String(layer.zIndex);
    cueSprites.push(layer);
  }
  const intensity = 0.55 + (Math.min(rank, 5) - 1) * 0.1125;
  const decorative = (sprite) => sprite.id !== 'background'
      && !/^(?:object|secondaryObject)(?:-|$)/.test(sprite.id)
      && !fixedMarks.has(sprite.id);
  art.sprites = [...art.sprites, ...cueSprites].map((sprite) => decorative(sprite)
      ? withOpacity(sprite, intensity)
      : sprite);
  // Ordinary recipes without an existing decoration receive the rank aura.
  if (!visibleModifiers.length && !art.sprites.some(decorative)) {
    art.sprites.push({ ...withOpacity(spritesByAsset.get('I.effect.0'), intensity * 0.5), id: 'rank-aura' });
  }
  if (visibleModifiers.length) {
    const primary = effectObject?.modifiers ? null : art.sprites.find(sprite => sprite.id === 'object');
    art.sprites.push(...statModifierLayers(visibleModifiers, modifierArt.center, art.coordinateSpace, statusZ, primary));
  }
  // Explicit bands keep underlying accents behind the primary art at every rank.
  // Retain the order of components within a stance, including Counter's weapon.
  const order = sprite => Number(sprite.css.zIndex ?? sprite.zIndex ?? 0);
  art.sprites.sort((a, b) => spritePriority(a) - spritePriority(b) || order(a) - order(b))
    .forEach((sprite, index) => {
      sprite.zIndex = index;
      sprite.css.zIndex = String(index);
    });
  art.code = `procedural-${maneuver}-${selectedElements.join('+') || 'physical'}-${utility?.code || ''}${weapon ? `-${weapon}` : ''}`;
  art.path = art.sprites.find(sprite => sprite.id === 'background').path;
  const result = freeze({ kind: 'simple', path: art.path, fit: 'cover', position: '50% 50%', filter: '',
    category, maneuver, element, elements: selectedElements, rank, variant: Math.min(rank, 5), componentArt: art,
    statuses: statuses.map(id => ({ id })), layers: [],
    visualCues: [`action:${maneuver}`, ...modifierTags, ...cueElements.map(id => `element:${id}`), ...statuses.map(id => `status:${id}`), ...effects] });
  if (cache.size >= 512) cache.delete(cache.keys().next().value);
  cache.set(key, result);
  return result;
}
