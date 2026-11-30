import { attachTooltip, clearControlSelection, hideTooltip, esc } from './tooltip.js';
import { combatIntentPresentation, IntentPoiseRead } from '../models/CombatIntentModel.js';
import { IntentPoiseMark } from './intentPoiseMark.js';
import { intentIcon, FluxIcon, FLUX_ELEMENT_SCHOOL } from './intentIcon.js';
import { intentFollowUps } from './intentFollowUps.js';
import { UI_COMPONENTS as UI, markUiComponent } from './uiComponents.js';
import { combatProfileTags } from '../../model/combatCardProfile.js';
import { setAttr, setData, onLive } from '../domWrite.js';
import { StanceBenefitTip, FluxTip, AdvancedTip } from '../models/StanceBenefitModel.js';
import {
  PlayerActionGlyphs,
  PlayerActionLook,
  PlayerActionShownIcons,
  PlayerActionWords,
} from '../models/PlayerActionLookModel.js';

// Reading selection is separate from an armed card or co-op's attack target.
export function selectCombatantInfo(root, id) {
  hideTooltip();
  let changed = false;
  for (const frame of root.querySelectorAll('.combatant')) {
    const selected = frame.dataset.eid === id;
    if (frame.classList.contains('context-selected') !== selected) changed = true;
    frame.classList.toggle('context-selected', selected);
    setAttr(frame, 'aria-pressed', selected);
  }
  // Every card tap clears the reading selection first. When nothing was
  // selected there is nothing for the battlefield to refit, and its refit (a
  // forced layout of the whole stage) was a large share of a phone's tap.
  if (!changed) return;
  // The battlefield listens on its own `.combat`. A co-op root is that
  // `.combat`'s parent, so dispatch on the board(s) inside root, not on root.
  const boards = root.matches?.('.combat') ? [root] : [...root.querySelectorAll('.combat')];
  for (const board of (boards.length ? boards : [root])) {
    board.dispatchEvent(new CustomEvent('combatantselectionchange'));
  }
}

export function combatantInfo(name, open) {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = 'combatant-info overhead-control';
  node.textContent = 'i';
  node.dataset.focusable = 'true';
  node.setAttribute('aria-label', `Inspect ${name}`);
  node.setAttribute('aria-haspopup', 'dialog');
  attachTooltip(node, () => `<div class="tt-title">${esc(name)}</div>Inspect resources, skills, and active effects.`, {
    selectionFirst: true, intent: 'above', align: 'center',
  });
  // One tap, click or keyboard activation opens inspection at once (owner, 2026-10-13).
  onLive(node, 'click', event => {
    event.preventDefault(); event.stopImmediatePropagation(); hideTooltip();
    clearControlSelection(); open(event.currentTarget || node); // the live node: after a morph the builder node is detached, and focus returns to the opener
  }, true);
  return node;
}

// One follow-up as the aria-label reads it: its mark, its tag's mark, its number and Poise.
function followUpWords(symbol)
{
  if (symbol.kind !== 'action')
  {
    return 'unknown';
  }
  const tag = symbol.tagIcon
    ? ` ${symbol.tagIcon}`
    : '';
  const value = symbol.value != null
    ? ` ${symbol.value}`
    : '';
  const poise = symbol.poise
    ? ` (${symbol.poise.summary})`
    : '';
  return `${symbol.icon}${tag}${value}${poise}`;
}

// The follow-ups as the aria-label reads them: their count, then each one's words.
function followUpsLabel(followUps)
{
  if (!followUps.length)
  {
    return '';
  }
  const noun = followUps.length === 1
    ? 'action'
    : 'actions';
  return ` ${followUps.length} more ${noun}: ${followUps.map(followUpWords).join(', ')}.`;
}

export function combatantIntent(intent, content, registries = null, { onTarget = null } = {}) {
  const badge = combatIntentPresentation(intent, registries);
  const stanceLabel = badge.title;
  const node = document.createElement('button');
  node.type = 'button';
  node.className = `intent overhead-control${badge.visibility !== 'known' ? ' dashed' : ''}`;
  node.dataset.focusable = 'true';
  node.dataset.intentVisibility = badge.visibility;
  node.dataset.stance = badge.stance;
  if (badge.triangleStance) node.dataset.triangleStance = badge.triangleStance;
  if (badge.projectedDamage?.tone) node.dataset.damageTone = badge.projectedDamage.tone;
  node.dataset.intentHidden = String(!!intent?.hidden);
  if (badge.damageClass) node.dataset.damageClass = badge.damageClass;
  const compact = document.createElement('span');
  compact.className = 'intent-compact';
  compact.append(intentParts(badge.parts, { unknown: badge.visibility !== 'known' }));
  const followUps = Array.isArray(intent?.followUps) ? intent.followUps : [];
  if (followUps.length) compact.append(intentFollowUps(followUps));
  node.append(compact);
  const followLabel = followUpsLabel(followUps);
  node.setAttribute('aria-label', `${stanceLabel}. ${intent?.hidden ? 'Exact move and amounts hidden.' : badge.parts.map(part => `${part.icon}: ${part.value ?? ''}${part.summary ? `. ${part.summary}` : ''}${part.poise ? `. ${part.poise.summary}` : ''}`).join('. ')}${followLabel}`);
  if (badge.parts.some(part => part.poise?.breaks)) node.dataset.poiseBreak = 'true';
  {
    const stanceNode = document.createElement('span');
    stanceNode.className = 'intent-stance';
    stanceNode.textContent = stanceLabel;
    node.append(stanceNode);
  }
  if (badge.parts.length) {
    const values = document.createElement('span');
    values.className = 'intent-values';
    for (const part of badge.parts) {
      const group = document.createElement('span'); group.className = 'intent-value';
      group.append(intentIcon(part.icon));
      if (part.value != null) {
        const value = document.createElement('span'); value.textContent = part.value; group.append(value);
        if (part.summary) { const scope = document.createElement('small'); scope.className = 'intent-damage-scope'; scope.textContent = part.summary; group.append(scope); }
      }
      if (part.poise) group.append(IntentPoiseMark(part.poise));
      values.append(group);
    }
    node.append(values);
  }
  // The selected (expanded) presentation hides the compact row, so it carries the same symbols itself.
  if (followUps.length) { const expanded = intentFollowUps(followUps); expanded.classList.add('intent-followups-expanded'); node.append(expanded); }
  markUiComponent(node, UI.intentIndicator, badge.visibility);
  const tooltip = () => {
    if (intent?.hidden) return `<div class="tt-title">Stance: ${esc(stanceLabel)}</div>Exact move, damage, and effects unread. Wisdom and Intelligence improve intent reads.`;
    const body = typeof content === 'function' ? content() : content;
    const tags = intent?.profile ? combatProfileTags(intent.profile, registries) : [];
    const counter = badge.stance === 'countering' && intent.counterDamage != null
      ? `<div>Base counter damage: ${esc(intent.counterDamage)} HP${intent.counterPoiseDamage > 0 ? `, ${esc(intent.counterPoiseDamage)} Poise` : ''}. The triggering attack and defenses determine the resolved damage.</div>` : '';
    const poise = IntentPoiseRead(intent);
    const poiseLine = poise ? `<div class="intent-poise-tip${poise.breaks ? ' is-break' : ''}">${esc(poise.summary)}</div>` : '';
    return `${body || ''}${poiseLine}${counter}${tags.length ? `<div class="combat-rule-hint">${tags.map(tag => `${esc(tag.label)}: ${esc(tag.blurb)}`).join('<br>')}</div>` : ''}`;
  };
  attachTooltip(node, tooltip, { selectionFirst: true, intent: 'above', align: 'center' });
  // A visible intent is also the owning enemy's target control. Resolve that
  // action before the tooltip's selecting tap can consume it on touch.
  if (onTarget) onLive(node, 'click', event => {
    if (onTarget() === false) return;
    event.preventDefault(); event.stopImmediatePropagation(); hideTooltip();
  }, true);
  return node;
}

// Owner (2026-10-11): the figure always shows an intent glyph. Before any card
// is confirmed (fight start, each new player turn) it shows this neutral "ready"
// mark: nothing is committed yet, so no action is claimed.
export const RESTING_PLAYER_ACTION = Object.freeze({ maneuver: 'ready' });

// Selected card previews use authored action identity, never card-name guesses.
// Spells and untyped cards (no attack/smash/sweep/defend/counter maneuver) show the prepare sigil.
// Owner (2026-11-06): the node is built once and never replaced. Every glyph the figure can show is drawn inside it
// at mount; a change of maneuver only moves `hidden` and the label (setPlayerActionManeuver), so no node is added
// or removed while the fight runs.
const PLAYER_ACTION_ICONS = Object.freeze({ defend: 'defend', counter: 'counter', smash: 'smash', attack: 'attack', sweep: 'sweep', ranged: 'attack', casting: 'prepare', ready: 'prepare' });
const PLAYER_ACTION_GLYPHS = Object.freeze(['attack', 'defend', 'counter', 'smash', 'sweep', 'prepare']);
export const playerActionIcon = profile => PLAYER_ACTION_ICONS[profile?.maneuver] || 'prepare';
// `stance` ({ card, held, subject }) shows the triangle stance; without a subject nothing changes.
const playerTriangleLook = stance => stance?.subject?.gameProfile
  ? PlayerActionLook(stance)
  : null;
const playerGlyphs = stance => stance?.subject?.gameProfile
  ? [...new Set([...PLAYER_ACTION_GLYPHS, ...PlayerActionGlyphs(stance.subject)])]
  : PLAYER_ACTION_GLYPHS;
const triangleTip = node => node.dataset.stanceWords
  ? { words: node.dataset.stanceWords, benefit: node.dataset.benefitStance }
  : null;
export function playerActionIntent(profile, onTarget, stance = null) {
  if (!profile) return null;
  const node = document.createElement('button');
  node.type = 'button'; node.className = 'player-action-intent overhead-control';
  const row = document.createElement('span'); row.className = 'intent-actions';
  for (const icon of playerGlyphs(stance)) {
    const group = document.createElement('span'); group.className = 'intent-action'; group.dataset.action = icon; group.dataset.valueKind = ['defend', 'counter', 'prepare'].includes(icon) ? 'count' : 'damage';
    group.append(intentIcon(icon)); row.append(group);
  }
  // W25-F: a caster's second stance icon, the elemental flux (or the plain magic mark), drawn once beside the stance glyph; shown by SetPlayerFlux.
  const flux = document.createElement('span'); flux.className = 'intent-action player-flux'; flux.dataset.valueKind = 'count'; flux.hidden = true;
  for (const element of [null, ...Object.keys(FLUX_ELEMENT_SCHOOL)]) { const icon = FluxIcon(element); icon.setAttribute('hidden', ''); flux.append(icon); }
  row.append(flux);
  // W25-BANDS: the Advanced mark (you stand in reach of every enemy), a chevron drawn once and shown by SetPlayerAdvanced.
  const advanced = document.createElement('span'); advanced.className = 'intent-action player-advanced'; advanced.hidden = true; advanced.textContent = '\u00bb';
  row.append(advanced);
  node.append(row);
  onLive(node, 'click', event => { event.stopPropagation(); onTarget(); });
  setPlayerActionManeuver(node, profile, stance);
  // Wave 2.5: the held stance names its natural benefit (read live from the node, so a kept node shows the newest stance); W25-F adds the flux's own line when it shows.
  attachTooltip(node, () => {
    const tip = StanceBenefitTip(node.dataset.maneuver, triangleTip(node));
    const view = node.dataset.flux ? { element: node.dataset.flux === 'magic' ? null : node.dataset.flux, multiplier: Number(node.dataset.fluxMultiplier) } : null;
    const fluxTip = view ? FluxTip(view) : null;
    const advancedTip = node.dataset.advanced ? AdvancedTip() : null;
    return `<div class="tt-title">${esc(tip.title)}</div>${esc(tip.body)}${fluxTip ? `<div class="tt-title">${esc(fluxTip.title)}</div>${esc(fluxTip.body)}` : ''}${advancedTip ? `<div class="tt-title">${esc(advancedTip.title)}</div>${esc(advancedTip.body)}` : ''}`;
  }, { intent: 'above', align: 'center' });
  return node;
}

/** Shows the flux icon of `view` ({ element|null, multiplier }) on a node playerActionIntent built, or hides it (view null); writes only what differs. */
export function SetPlayerFlux(node, view) {
  const group = node.querySelector('.player-flux');
  if (!group) return;
  const flux = view ? view.element || 'magic' : '';
  setData(node, 'flux', flux);
  setData(node, 'fluxMultiplier', view ? view.multiplier : '');
  if (group.hidden !== !view) group.hidden = !view;
  // An SVG has no `hidden` property, only the attribute (the stylesheet hides `.flux-icon[hidden]`).
  for (const icon of group.querySelectorAll('.flux-icon')) { const hidden = icon.dataset.flux !== flux; if (icon.hasAttribute('hidden') !== hidden) icon.toggleAttribute('hidden', hidden); }
}

/** Shows or hides the Advanced mark of a node playerActionIntent built (W25-BANDS); writes only what differs. */
export function SetPlayerAdvanced(node, on) {
  const mark = node.querySelector('.player-advanced');
  if (!mark) return;
  setData(node, 'advanced', on ? '1' : '');
  if (mark.hidden !== !on) mark.hidden = !on;
}

/** Shows `profile`'s glyph on a node playerActionIntent built; writes only what differs, replaces nothing. */
export function setPlayerActionManeuver(node, profile, stance = null) {
  const look = playerTriangleLook(stance);
  const maneuver = look?.stance || profile?.maneuver || 'prepare';
  const shown = look?.icon
    ? PlayerActionShownIcons(look)
    : [playerActionIcon(profile)];
  const words = look?.label
    ? PlayerActionWords(look)
    : '';
  setData(node, 'maneuver', maneuver);
  setData(node, 'stanceWords', words);
  setData(node, 'benefitStance', words ? look.tag || look.stance : '');
  setAttr(node, 'aria-label', `Selected action: ${words || maneuver}`);
  for (const group of node.querySelectorAll('.intent-action:not(.player-flux)')) {
    const hidden = !shown.includes(group.dataset.action);
    if (group.hidden !== hidden) group.hidden = hidden;
  }
}

// One centered action row for both combatant roles and their detailed HUD.
// Values originate only from the observer-projected presentation.
export function intentParts(parts = [], { unknown = false } = {}) {
  const row = document.createElement('span'); row.className = 'intent-actions';
  const visible = parts.length ? parts : [{ icon: 'prepare', value: null }];
  for (const part of visible) {
    const group = document.createElement('span'); group.className = 'intent-action'; group.dataset.action = part.icon;
    group.dataset.valueKind = part.valueKind || (['defend', 'counter', 'evade', 'buff', 'prepare'].includes(part.icon) ? 'count' : 'damage');
    if (part.note && !unknown) {
      // A charging move (owner, 2026-11-15, "icon + turn pip"): the move's icon with the number it will deal when it lands (dimmed, never 0) and a small
      // hourglass badge with the turns left. The sentence ("Charging · in N turns") is the intent's tooltip and aria-label, not HUD text.
      if (part.value != null && Number(part.value) !== 0) { const value = document.createElement('strong'); value.className = 'intent-action-value'; value.textContent = String(part.value); group.append(value); }
      group.dataset.charging = 'true';
      group.setAttribute('aria-label', part.summary || part.note);
      group.append(intentIcon(part.icon));
      const pip = document.createElement('span'); pip.className = 'intent-later-pip'; pip.setAttribute('aria-hidden', 'true');
      pip.append(intentIcon('prepare'));
      const turns = document.createElement('small'); turns.className = 'intent-later-turns'; turns.textContent = String(part.turns ?? ''); pip.append(turns);
      group.append(pip); row.append(group); continue;
    } else if (part.value != null || unknown) {
      const value = document.createElement('strong'); value.className = 'intent-action-value';
      value.textContent = unknown ? '?' : String(part.value);
      if (part.summary && !unknown) {
        const stack = document.createElement('span'); stack.className = 'intent-damage-read'; stack.append(value);
        const scope = document.createElement('small'); scope.className = 'intent-damage-scope'; scope.textContent = part.summary; stack.append(scope); group.append(stack);
      } else group.append(value);
    }
    group.append(intentIcon(part.icon));
    if (part.poise && !unknown) group.append(IntentPoiseMark(part.poise));
    row.append(group);
  }
  return row;
}

export { IntentPoiseMark };
