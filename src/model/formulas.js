// src/model/formulas.js — structured formula evaluator (SPEC §3.5)
//
// Every dynamic number in content is either a plain number or a formula
// object { f: '<op>', ... }. No string parsing — formulas are validatable
// data. The closed op set below is contractual; extending it is an engine PR.
//
// Flooring: every evaluation floors its FINAL result once (StS integer math).
// The single deliberate exception is `stacks` with `per`, which floors the
// division immediately so "per N stacks" means whole chunks of N.
//
// The same evaluator computes card-preview numbers for the UI (SPEC §3.13, §4.2).
//
// Headless: no document/window/localStorage/timers.

import { ValueHandlers } from './formulaHandlers.js';
import { DescribeStatOf } from './formulaStatOf.js';
import {
  AssertVocabHandlers,
  VALUE_SCOPES,
  VOCAB_KINDS,
  VocabEntries,
  VocabScoped,
} from './ruleVocab.js';

const FORMULA_VOCAB = VocabScoped(VOCAB_KINDS.values, VALUE_SCOPES.formula);
const FORMULA_ENTRIES = VocabEntries(VOCAB_KINDS.values, FORMULA_VOCAB);
export const FORMULA_OPS = Object.freeze(FORMULA_ENTRIES.map((entry) => entry.id));

// Every value the vocabulary names must have a handler, or the model does not load.
const VALUE_HANDLERS = ValueHandlers();
AssertVocabHandlers(VOCAB_KINDS.values, VALUE_HANDLERS, FORMULA_VOCAB);
const VALUE_HANDLER_BY_OP = Object.freeze(Object.fromEntries(
  FORMULA_ENTRIES.map((entry) => [entry.id, VALUE_HANDLERS[entry.handler]]),
));

// Entity references usable in a formula's `of` field.
export const FORMULA_OF = Object.freeze([
  'self',
  'owner',
  'target',
  'enemy',
  'player',
  'allEnemies',
]);

export function isFormula(v) {
  return v !== null && typeof v === 'object' && typeof v.f === 'string';
}

/**
 * evaluate(formula, ctx) → integer.
 *
 * ctx = {
 *   entities: { self, owner, target, enemy, player, allEnemies: [] },
 *              // each entity: { hp, maxHp, block, statuses: {} } or null
 *   energySpent: number,         // for X-cost scaling
 *   cardsPlayedThisTurn: number,
 * }
 *
 * `formula` may be a plain number (returned floored) or a formula object.
 * Optional `min` / `max` clamps are honored on any node (applied before the
 * final floor). Throws on unknown ops, unresolvable `of` refs, or NaN.
 */
export function evaluate(formula, ctx = {}) {
  return Math.floor(evaluateRaw(formula, ctx));
}

// Authored card faces have no actor or paid-action context. Prove the whole
// tree constant before using the canonical evaluator; its runtime defaults
// for energy and card counts are never evidence of a static zero.
export function constantFormulaValue(formula) {
  const constant = node => {
    if (typeof node === 'number') return Number.isFinite(node);
    return isFormula(node) && ['add', 'mul'].includes(node.f)
      && Object.keys(node).every(key => ['f', 'args', 'min', 'max'].includes(key))
      && ['min', 'max'].every(key => node[key] === undefined || Number.isFinite(node[key]))
      && Array.isArray(node.args) && node.args.every(constant);
  };
  if (!constant(formula)) return undefined;
  try {
    const value = evaluate(formula);
    return Number.isFinite(value) ? value : undefined;
  } catch {
    return undefined; // Finite literals can still overflow into a non-number.
  }
}

/** State-dependent stack quantities on authored faces, without evaluating an actor. */
export function describeFormula(formula) {
  const statOfText = DescribeStatOf(formula);
  if (statOfText !== undefined) return statOfText;
  // A sum of describable stack counts (Herald payoffs read Crimson + Necrotic
  // Blight together, SPEC §4.4) reads as its terms joined by "plus".
  if (isFormula(formula) && formula.f === 'add') {
    if (!Array.isArray(formula.args) || !formula.args.length
        || Object.keys(formula).some(key => !['f', 'args', 'min', 'max'].includes(key))
        || ['min', 'max'].some(key => formula[key] !== undefined && !Number.isFinite(formula[key]))) return undefined;
    const parts = formula.args.map(part => Number.isFinite(part)
      ? String(part) : describeFormula(part));
    if (parts.some(part => part === undefined)) return undefined;
    let text = parts.join(' plus ');
    if (formula.min !== undefined) text += ` (minimum ${formula.min})`;
    if (formula.max !== undefined) text += ` (maximum ${formula.max})`;
    if (['min', 'max'].some(key => formula[key] !== undefined && !Number.isInteger(formula[key]))) text += ' (rounded down)';
    return text;
  }
  // A constant 1/N share of a describable count — Reclamation's "1 per 2
  // Blight", floored once on the sum (the evaluator's single final floor).
  if (isFormula(formula) && formula.f === 'mul') {
    if (!Array.isArray(formula.args) || formula.args.length !== 2
        || Object.keys(formula).some(key => !['f', 'args', 'min', 'max'].includes(key))
        || ['min', 'max'].some(key => formula[key] !== undefined && !Number.isFinite(formula[key]))) return undefined;
    const [share, inner] = formula.args;
    const per = typeof share === 'number' && share > 0 ? 1 / share : NaN;
    const described = describeFormula(inner);
    if (!Number.isInteger(per) || per < 2 || described === undefined) return undefined;
    let text = `1 per ${per} of (${described}) (whole groups)`;
    if (formula.min !== undefined) text += ` (minimum ${formula.min})`;
    if (formula.max !== undefined) text += ` (maximum ${formula.max})`;
    if (['min', 'max'].some(key => formula[key] !== undefined && !Number.isInteger(formula[key]))) text += ' (rounded down)';
    return text;
  }
  // Some authored damage cards combine a fixed base with a per-status rider.
  // Their live value still belongs to combat preview, but the card face can
  // describe the authored arithmetic without guessing the target's statuses.
  // The evaluator defaults `per` to 1, so an omitted `per` describes the same way.
  if (isFormula(formula) && formula.f === 'metric'
      && (formula.per === undefined || Number.isFinite(formula.per) && formula.per > 0)
      && ['min', 'max'].every(key => formula[key] === undefined || Number.isFinite(formula[key]))
      && !(formula.min !== undefined && formula.max !== undefined && formula.min > formula.max)
      && Object.keys(formula).every(key => ['f', 'metric', 'of', 'statuses', 'per', 'min', 'max'].includes(key))) {
    const metricText = {
      negativeStatusTypes: formula.of === 'target' && Array.isArray(formula.statuses)
        && formula.statuses.length > 0 && formula.statuses.every(status => typeof status === 'string' && status.length > 0)
        ? 'distinct negative status' : null,
      damageTakenThisTurn: formula.of === 'self' ? 'HP lost this turn' : null,
      distinctTypes: formula.of === 'self' ? 'distinct card type played this turn' : null,
      sameCardPlays: formula.of === 'self' ? 'play of this card this combat' : null,
      evadeStackGain: formula.of === 'self' ? '1' : null,
    }[formula.metric];
    const per = formula.per ?? 1;
    if (metricText) {
      const scale = per === 0.5 && formula.metric === 'damageTakenThisTurn'
        ? 'half of ' : formula.metric === 'evadeStackGain' && per === 1 ? '' : `${per} per `;
      let text = `${scale}${metricText}`;
      if (formula.min !== undefined) text += ` (minimum ${formula.min})`;
      if (formula.max !== undefined) text += ` (maximum ${formula.max})`;
      if (!Number.isInteger(per) || ['min', 'max'].some(key => formula[key] !== undefined && !Number.isInteger(formula[key]))) text += ' (rounded down)';
      return text;
    }
  }
  if (isFormula(formula) && formula.f === 'energySpent'
      && Number.isFinite(formula.per) && formula.per > 0
      && ['min', 'max'].every(key => formula[key] === undefined || Number.isFinite(formula[key]))
      && !(formula.min !== undefined && formula.max !== undefined && formula.min > formula.max)
      && Object.keys(formula).every(key => ['f', 'per', 'min', 'max'].includes(key))) {
    let text = `${formula.per} per Stamina spent`;
    if (formula.min !== undefined) text += ` (minimum ${formula.min})`;
    if (formula.max !== undefined) text += ` (maximum ${formula.max})`;
    if (!Number.isInteger(formula.per) || ['min', 'max'].some(key => formula[key] !== undefined && !Number.isInteger(formula[key]))) text += ' (rounded down)';
    return text;
  }
  if (!isFormula(formula) || formula.f !== 'stacks'
      || Object.keys(formula).some(key => !['f', 'status', 'of', 'per', 'min', 'max'].includes(key))
      || ['min', 'max'].some(key => formula[key] !== undefined && !Number.isFinite(formula[key]))) return undefined;
  const location = { self: 'on you', owner: 'on the owner', target: 'on the target', enemy: 'on the enemy', player: 'on the player', allEnemies: 'across all enemies' };
  if (!Object.hasOwn(location, formula.of) || typeof formula.status !== 'string' || !formula.status
      || (formula.per !== undefined && (!Number.isFinite(formula.per) || formula.per <= 0))) return undefined;
  const status = formula.status.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
  let text = `${status} stacks ${location[formula.of]}`;
  if (formula.per !== undefined) text = `1 per ${formula.per} ${text} (whole groups)`;
  if (formula.min !== undefined) text += ` (minimum ${formula.min})`;
  if (formula.max !== undefined) text += ` (maximum ${formula.max})`;
  if (['min', 'max'].some(key => formula[key] !== undefined && !Number.isInteger(formula[key]))) text += ' (rounded down)';
  return text;
}

/**
 * evaluateRaw(formula, ctx) → the UNFLOORED value (clamps applied). For the
 * one reader that multiplies the result before flooring — the run door's
 * heal under its multipliers (engine/actions.js) — so a percentage rest is
 * floored once, after the multipliers, never twice.
 */
export function evaluateRaw(formula, ctx = {}) {
  const raw = evalNode(formula, ctx);
  if (typeof raw !== 'number' || Number.isNaN(raw)) {
    throw new Error(`Formula evaluated to a non-number: ${JSON.stringify(formula)}`);
  }
  return raw;
}

function evalNode(node, ctx) {
  if (typeof node === 'number') return node;
  if (!isFormula(node)) {
    throw new Error(`Not a number or formula: ${JSON.stringify(node)}`);
  }
  const handler = VALUE_HANDLER_BY_OP[node.f];
  if (!handler) {
    throw new Error(`Unknown formula op '${node.f}'`);
  }
  let v = handler(node, ctx, { evalNode, evaluate });
  if (node.min != null && v < node.min) v = node.min;
  if (node.max != null && v > node.max) v = node.max;
  return v;
}
