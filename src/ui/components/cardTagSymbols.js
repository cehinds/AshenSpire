import { constantFormulaValue } from '../../model/formulas.js';
import { cardArtElement } from '../cardArtComposition.js';
import { t, UiFullText } from '../strings.js';
import { esc } from './tooltip.js';
import { cardBonusTags } from '../../model/cardBonusTags.js';
import { coreSmashHelp } from '../../model/smashClause.js';
import {
  hasTagSymbol,
  shapeFor,
} from './cardIconGlyphs.js';

export { hasTagSymbol };

// Traits that have a symbol on the card rail; other traits stay in the inspection list.
const SYMBOL_TRAITS = new Set(['flux', 'impact', 'reaction', 'counterstrike']);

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
  for (const tag of effects) if (!selected.some(row => row.id === tag.id) && selected.length < 5) selected.push(tag);
  // Owner, 2026-11-18 section 22: Gale Pull carries the Pull tag; the rail says it removes a Retreat stack.
  const pull = tags.find(tag => tag.id === 'pullRetreat');
  if (pull && def.effects?.some(effect => effect?.op === 'pullEnemy') && !selected.some(row => row.id === 'pullRetreat') && selected.length < 5) selected.push(pull);
  // Owner, 2026-11-18: a card whose moveEngagement sends a foe back carries the Retreat tag, and the rail says it inflicts Retreat (not the weapon's free Retreat card).
  const retreat = tags.find(tag => tag.id === 'retreat');
  if (retreat && def.effects?.some(effect => effect?.op === 'moveEngagement' && effect.target === 'enemy' && effect.bands > 0) && selected.length < 5) {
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
  selected.splice(Math.max(0, 5 - benefits.length));
  selected.push(...benefits);
  // Traits with a symbol rank after the effect and camp tags, before statuses:
  // when the five-symbol cap is full, statuses drop first. A numbered trait
  // (Flux 1, Impact 2) takes its value from the card's traitValues.
  const traitIds = new Set();
  for (const tag of tags) {
    if (!tag.id.startsWith('trait:') || !SYMBOL_TRAITS.has(tag.id.slice(6)) || traitIds.has(tag.id)) continue;
    if (selected.length >= 5) break;
    traitIds.add(tag.id);
    const key = tag.id.slice(6);
    const raw = def.traitValues?.[key];
    const value = (typeof raw === 'number' && Number.isFinite(raw) ? raw : 0) || Number(tag.label.match(/(\d+)$/)?.[1]) || undefined;
    const base = tag.label.replace(/\s*\d+$/, '');
    selected.push({ ...tag, label: base, ...(value ? { count: value } : {}) });
  }
  for (const [id, occurrences] of [...statuses].slice(0, 3)) {
    if (selected.length >= 5) break;
    const status = registries.statuses.get(id);
    // Several applications can target different actors or conditional branches.
    // Never add them together or print one occurrence as the combined amount.
    const count = occurrences.length === 1 ? occurrences[0].count : undefined;
    selected.push({ id: 'status:' + id, label: status.name, blurb: status.tooltip || status.name, ...(count !== undefined ? { count } : {}) });
  }
  // Only a rendered tag can carry an explanation omitted from the face.
  return selected.slice(0, 5).map(tag => {
    const status = tag.id.startsWith('status:') && registries?.statuses?.get(tag.id.slice(7));
    return status?.tooltip ? { ...tag, representedRules: [...(tag.representedRules || []), tag.id] } : tag;
  });
}

/** The card rail's solid symbol for one tag id (e.g. 'effect:evade') as a bare SVG element. */
export function tagSymbolSvg(tagId, className = 'tag-symbol-art') {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  node.setAttribute('viewBox', '0 0 32 32');
  node.setAttribute('fill', 'currentColor');
  node.setAttribute('fill-rule', 'evenodd');
  node.setAttribute('aria-hidden', 'true');
  node.setAttribute('focusable', 'false');
  node.setAttribute('class', className);
  node.innerHTML = shapeFor({ id: tagId });
  return node;
}

export function cardCategorySigilHtml(camp) {
  if (!['physical', 'spell'].includes(camp)) return '';
  return '<span class="combat-sigil" data-sigil="' + camp + '" aria-hidden="true"><svg viewBox="0 0 32 32" fill="currentColor" fill-rule="evenodd" focusable="false">' + shapeFor({ id: 'camp:' + camp }) + '</svg></span>';
}

// The tooltip a symbol shows when selected: its name and blurb, from uiStrings.
// A numbered trait's N in the blurb takes the card's value ("On hit: 1 Ward damage").
function symbolTip(tag) {
  const traitName = Number.isInteger(tag.count) && tag.count >= 0 ? `${tag.label} ${tag.count}${tag.countFormula ? ' + ' + tag.countFormula : ''}` : tag.label;
  const blurb = (tag.blurb || tag.label).replace(/\bN\b/g, tag.count ?? 'N');
  return UiFullText('card.tag.tooltip', { name: traitName, blurb });
}

// The combat hand's range chip (Melee / Reach / Ranged) closes the rail, in the
// tag chip's own style (as-tag), so it sits with the symbols and never over the cost or name.
export function cardRangeChipHtml(range) {
  if(!range)return '';
  return '<span class="as-tag card-range-chip" data-range="' + esc(range) + '">' + esc(t(`deckEditor.range.${range}`)) + '</span>';
}

export function cardTagRailHtml(tags, range = null) {
  if(!tags?.length && !range)return '';
  return '<div class="card-tag-rail" aria-label="Primary card tags">' + (tags || []).slice(0,5).map(tag => {
    const count = Number.isInteger(tag.count) && tag.count >= 0 ? tag.count : null;
    const name = tag.label + (count === null ? '' : ' ' + count + (tag.countFormula ? ' + ' + tag.countFormula : ''));
    return '<span class="card-tag-symbol" role="img" tabindex="0" data-tip="' + esc(symbolTip(tag)) + '" data-tag-id="' + esc(tag.id) + '" aria-label="' + esc(name) + '" aria-description="' + esc(tag.blurb || tag.label) + '"><svg viewBox="0 0 32 32" fill="currentColor" fill-rule="evenodd" aria-hidden="true" focusable="false">' + shapeFor(tag) + '</svg>' + (count === null ? '' : '<span class="card-tag-count" aria-hidden="true">' + count + (tag.countFormula ? '+' : '') + '</span>') + '</span>';
  }).join('') + cardRangeChipHtml(range) + '</div>';
}
