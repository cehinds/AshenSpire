import { constantFormulaValue } from '../../model/formulas.js';
import { cardArtElement } from '../cardArtComposition.js';
import { t, UiFullText } from '../strings.js';
import { ActiveRailConfig } from '../../model/cardIconRailConfig.js';
import { nodes } from '../../model/effectConfig.js';
import { cardBonusTags } from '../../model/cardBonusTags.js';
import { coreSmashHelp } from '../../model/smashClause.js';
import {
  HasTagSymbol,
  ShapeFor,
} from './cardIconGlyphs.js';
import {
  CardRangeChipHtml,
  CardTagRailHtml,
} from './cardIconRail.js';

export const cardRangeChipHtml = CardRangeChipHtml;
export const cardTagRailHtml = CardTagRailHtml;
export const hasTagSymbol = HasTagSymbol;

const TRAIT_PREFIX = 'trait:';
const RAIL_SIGIL_ON = 'true';

// Traits with a symbol on the card rail are the tag tree's railSigil nodes; other traits stay
// in the inspection list.
const symbolTraits = () => new Set(
  nodes
    .filter(node => node.id.startsWith(TRAIT_PREFIX) && String(node.railSigil) === RAIL_SIGIL_ON)
    .map(node => node.id.slice(TRAIT_PREFIX.length)),
);

function carriesHealthDamage(def) {
  const visited = new Set();
  const positiveOrVariable = amount => {
    const value = constantFormulaValue(amount);
    return amount !== undefined && (value === undefined || value > 0);
  };
  function walk(value, depth = 0) {
    if (!value || typeof value !== 'object' || depth > 12 || visited.has(value)) return false;
    visited.add(value);
    if (value.op === 'damage' && positiveOrVariable(value.amount)) return true;
    return Object.values(value).some(child => child && typeof child === 'object' && walk(child, depth + 1));
  }
  // A school may stamp damage metadata onto a healing or defensive card.
  // Only actual HP damage uses a damage-type badge; Ward/Poise returns do not.
  return positiveOrVariable(def.counterPayload?.hp)
    || ['effects', 'counterPayload', 'upcast', 'schoolEffect'].some(key => walk(def[key]));
}

// Category, damage/effect identity, then authored statuses. No filler tags.
export function cardSideTags(model, def = {}, registries = null, preview = null, rules = null) {
  const { selectionLimit: limit, statusLimit } = ActiveRailConfig();
  const tags = Array.isArray(model?.tags) ? model.tags : [];
  const selected = [];
  const camp = tags.find(tag => ['camp:physical', 'camp:spell'].includes(tag.id));
  // Public category is independent of the engine's legacy physical camp.
  const category = def.type === 'power' ? 'power' : def.type === 'skill' && camp?.id !== 'camp:spell' ? 'skill' : null;
  if (category) selected.push({ id: `category:${category}`, label: category[0].toUpperCase() + category.slice(1), blurb: category === 'power' ? 'Persistent power effects.' : 'Skill effects.' });
  else if (camp && (camp.id !== 'camp:physical' || carriesHealthDamage(def) || !def.type)) selected.push(camp);
  const damage = carriesHealthDamage(def) ? tags.filter(tag => tag.id.startsWith('damage:')) : [];
  // One effect identity: an explicit supported element wins over its school,
  // including aliases, before the cap can displace a status icon.
  const element = tags.find(tag => tag.id.startsWith('element:') && cardArtElement(tag.id));
  const school = tags.find(tag => tag.id.startsWith('school:'));
  const evasion = Boolean(def.evade) || def.effects?.some(effect => effect?.op === 'dodgeRoll')
    || tags.some(tag => ['maneuver:evade', 'effect:evade', 'utility.evasion'].includes(tag.id));
  const effects = damage.length ? damage : evasion ? [{ id: 'effect:evade', label: t('card.tags.evade'), blurb: UiFullText('card.tags.evade') }]
    : [element || school].filter(Boolean);
  for (const tag of effects) if (!selected.some(row => row.id === tag.id) && selected.length < limit) selected.push(tag);
  // Wave / Area of Effect cards display the AOE icon on the card rail.
  const areaTag = tags.find(tag => tag.id === 'targeting:area')
    || tags.find(tag => ['delivery:area', 'targeting.allEnemies'].includes(tag.id));
  const hasAllEnemiesEffect = (def.effects || []).some(effect => effect?.target === 'allEnemies');
  if ((areaTag || hasAllEnemiesEffect) && !selected.some(row => row.id === 'targeting:area') && selected.length < limit) {
    selected.push(
      areaTag?.id === 'targeting:area'
        ? areaTag
        : {
          id: 'targeting:area',
          label: areaTag?.label || 'Area (AOE)',
          blurb: areaTag?.blurb || 'Hits all enemies (Area of Effect). Most Counters do not cover it.',
        },
    );
  }
  // Owner, 2026-11-18 section 22: Gale Pull carries the Pull tag; the rail says it removes a Retreat stack.
  const pull = tags.find(tag => tag.id === 'pullRetreat');
  if (pull && def.effects?.some(effect => effect?.op === 'pullEnemy') && !selected.some(row => row.id === 'pullRetreat') && selected.length < limit) selected.push(pull);
  // Owner, 2026-11-18: a card whose moveEngagement sends a foe back carries the Retreat tag, and the rail says it inflicts Retreat (not the weapon's free Retreat card).
  const retreat = tags.find(tag => tag.id === 'retreat');
  if (retreat && def.effects?.some(effect => effect?.op === 'moveEngagement' && effect.target === 'enemy' && effect.bands > 0) && selected.length < limit) {
    selected.push({ ...retreat, blurb: UiFullText('card.tag.retreatInflicts') });
  }
  const statuses = new Map();
  const add = (id, occurrence = null) => {
    if (!registries?.statuses?.has(id)) return;
    if (!statuses.has(id)) statuses.set(id, []);
    if (occurrence) statuses.get(id).push(occurrence);
  };
  for (const tag of tags) if (tag.id.startsWith('status:')) add(tag.id.slice(7));
  const visited = new Set();
  function walk(value, directIndex = null, depth = 0) {
    if (!value || typeof value !== 'object' || depth > 12 || visited.has(value)) return;
    visited.add(value);
    if (['applyStatus', 'buildup'].includes(value.op) && typeof value.status === 'string') {
      const live = directIndex !== null ? preview?.values?.[directIndex] : null;
      const resolved = live?.op === 'applyStatus' && live.status === value.status ? live.value : undefined;
      const count = directIndex !== null && value.op === 'applyStatus' && (value.chance === undefined || value.chance === 100) && !value.if
        ? (Number.isFinite(resolved) ? resolved : constantFormulaValue(value.stacks)) : undefined;
      add(value.status, { count: Number.isInteger(count) && count >= 0 ? count : undefined, target: value.target, op: value.op });
    }
    for (const child of Object.values(value)) if (child && typeof child === 'object') walk(child, null, depth + 1);
  }
  for (const [index, effect] of (def.effects || []).entries()) walk(effect, index);
  for (const key of ['counterPayload', 'upcast', 'schoolEffect']) walk(def[key]);
  // Quantified benefits must remain visible when their duplicate body line is
  // removed. Their conditions/formulas live on the same tag on every surface.
  const benefits = cardBonusTags(def, preview, registries, rules);
  const smashHelp = coreSmashHelp(def, registries, rules ?? preview?.faceRules ?? null);
  if (smashHelp) benefits.push({ id: 'maneuver:smash', label: t('stance.name.smash'), blurb: smashHelp, representedRules: ['smash'] });
  for (const benefit of benefits) {
    const existing = selected.findIndex(tag => tag.id === 'effect:evade' && benefit.id === 'status:evade');
    if (existing >= 0) selected.splice(existing, 1);
    statuses.delete(benefit.id.slice(7));
  }
  // Reserve room before secondary identity symbols: automatic benefits never
  // return as body prose merely because a multi-type card filled its rail.
  selected.splice(Math.max(0, limit - benefits.length));
  selected.push(...benefits);
  // Traits with a symbol rank after the effect and camp tags, before statuses:
  // when the five-symbol cap is full, statuses drop first. A numbered trait
  // (Flux 1, Impact 2) takes its value from the card's traitValues.
  const traitIds = new Set();
  const railTraits = symbolTraits();
  for (const tag of tags) {
    if (!tag.id.startsWith('trait:') || !railTraits.has(tag.id.slice(6)) || traitIds.has(tag.id)) continue;
    if (selected.length >= limit) break;
    traitIds.add(tag.id);
    const key = tag.id.slice(6);
    const raw = def.traitValues?.[key];
    const value = (typeof raw === 'number' && Number.isFinite(raw) ? raw : 0) || Number(tag.label.match(/(\d+)$/)?.[1]) || undefined;
    const base = tag.label.replace(/\s*\d+$/, '');
    selected.push({ ...tag, label: base, ...(value ? { count: value } : {}) });
  }
  for (const [id, occurrences] of [...statuses].slice(0, statusLimit)) {
    if (selected.length >= limit) break;
    const status = registries.statuses.get(id);
    // Several applications can target different actors or conditional branches.
    // Never add them together or print one occurrence as the combined amount.
    const count = occurrences.length === 1 ? occurrences[0].count : undefined;
    selected.push({ id: 'status:' + id, label: status.name, blurb: status.tooltip || status.name, ...(count !== undefined ? { count } : {}) });
  }
  // Only a rendered tag can carry an explanation omitted from the face.
  return selected.slice(0, limit).map(tag => {
    const status = tag.id.startsWith('status:') && registries?.statuses?.get(tag.id.slice(7));
    return status?.tooltip ? { ...tag, representedRules: [...(tag.representedRules || []), tag.id] } : tag;
  });
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const ICON_VIEW_BOX = '0 0 32 32';
const SIGIL_CAMPS = Object.freeze([
  'physical',
  'spell',
]);

/** The card rail's solid symbol for one tag id (e.g. 'effect:evade') as a bare SVG element. */
export function tagSymbolSvg(tagId, className = 'tag-symbol-art')
{
  const node = document.createElementNS(SVG_NS, 'svg');
  node.setAttribute('viewBox', ICON_VIEW_BOX);
  node.setAttribute('fill', 'currentColor');
  node.setAttribute('fill-rule', 'evenodd');
  node.setAttribute('aria-hidden', 'true');
  node.setAttribute('focusable', 'false');
  node.setAttribute('class', className);
  node.innerHTML = ShapeFor({ id: tagId });
  return node;
}

export function cardCategorySigilHtml(camp)
{
  if (!SIGIL_CAMPS.includes(camp))
  {
    return '';
  }
  const shape = ShapeFor({ id: `camp:${camp}` });
  return `<span class="combat-sigil" data-sigil="${camp}" aria-hidden="true">`
    + `<svg viewBox="${ICON_VIEW_BOX}" fill="currentColor" fill-rule="evenodd" focusable="false">`
    + `${shape}</svg></span>`;
}
