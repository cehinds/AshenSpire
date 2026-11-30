import { combatIntentStance } from '../../model/combatIntentVisibility.js';
import { ClueReadFamily } from '../../model/stanceLook.js';
import { intentBadge } from '../uiContent.js';
import { t } from '../strings.js';
import {
  ChargingStanceLook,
  IntentStanceLook,
  PartialReadLook,
  PromotedStanceLook,
} from './IntentStanceLookModel.js';

// Presentation consumes only the observer's projected intent. Never recover a
// hidden amount from enemy definitions, a move id, or the host's private state.
// `subject` (anything with a gameProfile) lets a known intent show its triangle stance.
export function combatIntentPresentation(intent = {}, subject = null) {
  intent ||= {};
  // Knowledge reads contain only an observer's broad clue, never private stance.
  if (intent.hidden && intent.knowledgeRead) {
    if (intent.knowledgeRead !== 'clue' || !['Attack?', 'Magic?', 'Preparing?'].includes(intent.label)) {
      return { visibility: 'unknown', title: '?', parts: [], stance: 'unknown', damageClass: null };
    }
    const attacking = intent.label === 'Attack?';
    const magic = intent.label === 'Magic?';
    const family = attacking
      ? 'attacking'
      : 'preparing';
    const icon = attacking
      ? 'attack'
      : magic
        ? 'cast'
        : 'prepare';
    const clue = {
      visibility: 'partial',
      title: partialTitle(family),
      stance: family,
      parts: [
        {
          icon,
          value: null,
        },
      ],
      damageClass: attacking
        ? 'physical'
        : magic
          ? 'magic'
          : null,
    };
    return PartialReadLook(clue, ClueReadFamily(intent.label), subject);
  }
  // A promoted follow-up (IntentFollowUpModel.PromoteFollowUp) is the next move shown in the head slot before its
  // own event: its icon only if the observer's read of it passed (no value, no stance beyond the icon's), else "?".
  if (intent.promoted) {
    const icon = typeof intent.icon === 'string' && intent.icon ? intent.icon : null;
    if (!icon) return { visibility: 'unknown', title: '?', parts: [], stance: 'unknown', damageClass: null };
    // The family and title the real (known) presentation gives that maneuver: sweeps and ranged attacks read as Attacking.
    const family = PROMOTED_FAMILY[icon] || 'preparing';
    const promoted = {
      visibility: 'partial',
      title: capitalize(family),
      stance: family,
      parts: [
        {
          icon,
          value: null,
        },
      ],
      damageClass: null,
    };
    return PromotedStanceLook(promoted, intent, subject);
  }
  const stance = combatIntentStance(intent);
  const partial = intent.hidden === true;
  const unknown = !partial && (!intent.kind || intent.kind === 'unknown' || intent.moveId === null) && intent.kind !== 'staggered';
  if (unknown || (partial && !intent.stance && !intent.profile?.camp && !intent.profile?.maneuver)) {
    return { visibility: 'unknown', title: '?', parts: [], stance: 'unknown', damageClass: null };
  }
  if (partial) {
    const family = ['attacking', 'smashing', 'sweeping', 'ranged'].includes(stance) ? 'attacking'
      : ['defending', 'countering'].includes(stance) ? 'defending' : 'preparing';
    const read = { visibility: 'partial', title: partialTitle(family), stance: family,
      parts: [{ icon: family === 'attacking' ? 'attack' : family === 'defending' ? 'defend' : 'prepare', value: null }],
      damageClass: damageClassOf(intent, family) };
    return PartialReadLook(read, family, subject);
  }
  // Interrupted turns retain their status in the tooltip; their badge simply
  // reports that the enemy is preparing, rather than claiming an attack.
  // A staggered enemy's action was cancelled: it reads Staggered, with no number and no "?" (owner, 2026-11-14).
  if (intent.kind === 'staggered') return { visibility: 'partial', title: t('combat.intent.staggered'), stance: 'preparing',
    parts: [{ icon: 'prepare', value: null, staggered: true }], damageClass: null };
  // A delayed move that does not land this turn: "Charging", the turns left, whatever it gains now as this turn's effect, and its number as the
  // later one, small and not tinted as incoming damage (owner, 2026-11-14). The turn it lands it is read as the attack it is.
  if (intent.charging)
  {
    return ChargingStanceLook(chargingPresentation(intent), intent, subject);
  }
  const family = intent.kind === 'buff' ? 'buffing' : ['ranged', 'sweeping'].includes(stance) ? 'attacking'
    : stance === 'preparing' ? (intent.kind === 'buff' ? 'buffing' : 'casting') : stance;
  const projectedDamage = intent.projectedDamage || null;
  const damageRead = intentDamageRead(intent);
  const damage = damageRead?.label ?? (intent.damage != null ? intentBadge(intent).label : null);
  const part = (icon, value = null) => ({ icon, value: value == null ? null : String(value) });
  const counterParts = [part('counter', intent.block)];
  if (!(intent.counterPoiseDamage > 0) || intent.counterDamage > 0) counterParts.push(part('attack', intent.counterDamage));
  if (intent.counterPoiseDamage > 0) counterParts.push(part('smash', intent.counterPoiseDamage));
  const parts = family === 'countering' ? counterParts
    : family === 'defending' && intent.profile?.maneuver === 'evade' ? [part('evade', intent.dodgeCharges ?? intent.evadeCharges)]
    : family === 'defending' ? [part('defend', intent.block)]
    : family === 'smashing' ? [part('smash', damage)]
    : family === 'attacking' ? [part('attack', damage)]
    : [part(family === 'buffing' ? 'buff' : 'cast', family === 'buffing' ? null : damage)];
  if (damageRead) for (const part of parts) if (part.value === damage) part.summary = damageRead.summary;
  // Owner, 2026-11-17 ("it's hard for the player to know how much poise damage they are taking"): the attack's number carries the Poise the
  // player loses beside it, and whether that breaks the player's Poise (projectedPoise, the same forecast as the HP number).
  const poise = IntentPoiseRead(intent);
  if (poise) { const head = parts.find(part => part.value === damage && damage != null); if (head) head.poise = poise; }
  // A movement move (an Advance or a Retreat) reads as what it does, not as a generic buff.
  const movement = family === 'buffing' ? (intent.actionEffects || []).find(effect => effect?.op === 'moveEngagement') : null;
  const title = movement ? t(movement.bands > 0 ? 'combat.intent.retreating' : 'combat.intent.advancing') : capitalize(family);
  const known = {
    visibility: 'known',
    title,
    stance: family,
    parts,
    damageClass: damageClassOf(intent, family),
    ...(projectedDamage ? { projectedDamage } : {}),
  };
  return IntentStanceLook(known, intent, subject, { keepTitle: !!movement });
}

/**
 * The Poise an attacking intent costs the player: { value, breaks, mayBreak, summary } or null (no forecast, or it costs no Poise and breaks nothing).
 * `summary` is the plain sentence the tooltip and the aria-label read, e.g. "6 damage, 3 Poise (breaks your Poise)".
 */
export function IntentPoiseRead(intent) {
  if (!intent || intent.hidden || intent.revealed === false || intent.charging) return null;
  const damage = intent.projectedDamage?.label ?? (intent.damage != null ? String(intent.totalDamage ?? intent.damage) : null);
  return PoiseRead(intent.projectedPoise, damage);
}

/** The read of one Poise forecast ({ min, max, label, breaks, mayBreak }) beside an HP label; null when it costs no Poise and breaks nothing. */
export function PoiseRead(poise, damage) {
  if (!poise || !(poise.max > 0 || poise.mayBreak)) return null;
  const breakNote = poise.breaks ? t('combat.intent.poiseBreaks') : poise.mayBreak ? t('combat.intent.poiseMayBreak') : '';
  const value = poise.label.replaceAll('–', '-');
  return { value, breaks: !!poise.breaks, mayBreak: !!poise.mayBreak,
    summary: t('combat.intent.poiseSummary', { damage: damage ?? '?', poise: value }) + (breakNote ? ` ${breakNote}` : '') };
}

export const ChargingWhen = turns => turns === 1 ? t('combat.intent.inOneTurn') : t('combat.intent.inManyTurns', { turns });

function chargingPresentation(intent) {
  const { turnsLeft, block } = intent.charging, when = ChargingWhen(turnsLeft);
  const later = intentDamageRead(intent)?.label ?? null;
  const parts = [];
  if (block != null) parts.push({ icon: 'defend', value: String(block) });
  parts.push(later != null
    ? { icon: 'attack', value: later, valueKind: 'later', turns: turnsLeft, note: t('combat.intent.chargingNote', { when }), summary: t('combat.intent.chargingAria', { amount: later, when }) }
    : { icon: 'prepare', value: null, turns: turnsLeft, note: t('combat.intent.chargingNote', { when }), summary: t('combat.intent.chargingNote', { when }) });
  return { visibility: 'known', title: t('combat.intent.charging'), stance: 'preparing', parts, damageClass: null, charging: intent.charging };
}

const PROMOTED_FAMILY = Object.freeze({ attack: 'attacking', smash: 'smashing', counter: 'countering', defend: 'defending',
  evade: 'defending', buff: 'buffing', cast: 'casting', prepare: 'preparing' });
const capitalize = value => value.charAt(0).toUpperCase() + value.slice(1);
const partialTitle = stance => t('combat.intent.partial', { stance: capitalize(stance) });
const SPELL_CAMPS = Object.freeze(['spell', 'spells', 'magic']);
// Tint class from projected fields only: a spell camp is magic; otherwise an
// attacking or smashing family is physical. Defend, counter, buff and cast
// without a spell camp carry no damage class.
function damageClassOf(intent, family) {
  if (SPELL_CAMPS.includes(intent.profile?.camp)) return 'magic';
  return ['attacking', 'smashing'].includes(family) ? 'physical' : null;
}


// The prominent number always names individual hits. Totals have their own
// explicit scope, so 5 x 3 cannot silently become an unlabeled 15 per hit.
export function intentDamageRead(intent) {
  if (!intent || intent.hidden || intent.revealed === false || intent.damage == null) return null;
  const hits = Array.isArray(intent.hitDamages) && intent.hitDamages.length ? intent.hitDamages : Array.from({ length: Math.max(1, intent.hits || 1) }, () => intent.damage);
  const same = hits.every(n => n === hits[0]);
  const label = hits.length === 1 && intent.projectedDamage ? intent.projectedDamage.label : same ? `${hits[0]}${hits.length > 1 ? `×${hits.length}` : ''}`
    : hits.length <= 3 ? hits.join('+') : `${Math.min(...hits)}-${Math.max(...hits)}×${hits.length}`;
  const bounds = intent.projectedDamage?.label || (intent.hpLossBounds ? intent.hpLossBounds[0] === intent.hpLossBounds[1] ? String(intent.hpLossBounds[1]) : intent.hpLossBounds.join('-') : String(intent.totalDamage ?? hits.reduce((a, b) => a + b, 0)));
  const basis = intent.projectedDamage?.basis === 'hp' || intent.damageBasis === 'hp' || intent.hpLossBounds ? t('combat.intent.damageHp') : t('combat.intent.damageBeforeBlock');
  return { label, summary: intent.damageScope === 'contact'
    ? t('combat.intent.damageContact', { index: (intent.contactIndex || 0) + 1, count: intent.contactCount || 1, amount: bounds, basis })
    : t('combat.intent.damageTotal', { amount: bounds, basis }) };
}

// Owner, 2026-11-14: planned follow-ups of the SAME stance as the head show their own number beside the icon (the HP the player loses from
// each, given the actions before it). `priceAt(i)` quotes follow-up i ({ label } or null). The run ends at the first follow-up that is a
// different stance, unread, or unpriced; a Charging head keeps its presentation. Returns copies of the symbols, never the originals.
// The head is built without the triangle look, so a follow-up compares by its own old mark.
function maneuverIconOf(symbol)
{
  return symbol.maneuverIcon ?? symbol.icon;
}

export function SameStanceNumbers(headPart, symbols = [], priceAt) {
  // A damaging spell is drawn with the cast icon at the head, but its stance row reads as an attack (iconForStance).
  // A Broken enemy lost only its head (it reads Staggered): its plan still plays, so the run starts at the first follow-up when that one is priced
  // (a legacy Staggered enemy skips its turn and prices nothing, so its run ends there).
  const first = symbols[0];
  const broken = headPart?.staggered && first?.kind === 'action'
    && ['attack', 'smash'].includes(maneuverIconOf(first));
  const damagingCast = headPart?.icon === 'cast' && headPart.value != null;
  const icon = broken
    ? maneuverIconOf(first)
    : damagingCast
      ? 'attack'
      : headPart?.icon;
  let run = broken || (['attack', 'smash'].includes(icon) && headPart.valueKind !== 'later' && headPart.value != null);
  return symbols.map((symbol, i) => {
    const sameStance = symbol.kind === 'action' && maneuverIconOf(symbol) === icon;
    if (!run || !sameStance)
    {
      run = false;
      return { ...symbol };
    }
    const price = priceAt(i);
    if (price?.label == null) { run = false; return { ...symbol }; }
    // Owner, 2026-11-17: each follow-up carries the Poise it takes too, after the moves before it, and BREAKS YOU when it is the one that breaks.
    const poise = PoiseRead(price.poise, String(price.label));
    return { ...symbol, value: String(price.label), ...(poise ? { poise } : {}) };
  });
}
