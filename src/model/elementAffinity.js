// src/model/elementAffinity.js — a carrier's own element amount and the affinity tags it gives.

import { mechanics } from '../framework/data/mechanics.js';

const elementRules = () => mechanics.elements;

/** Own-element bonus: an enemy using an ability of its own element multiplies an amount by 1.25 and floors it, never below the printed amount. */
function ownElementAmount(amount, userElement, abilityElement) {
  const base = Number(amount);
  if (!(base > 0) || !userElement || userElement !== abilityElement) return amount;
  return Math.max(base, Math.floor(base * elementRules().ownElementMult));
}


/**
 * Elemental affinity (SPEC 4.7): an armament with `affinity: { element, count }` adds `count` element tags
 * (`element:<element>`, one per count, not deduplicated) to its card. An enemy's attuned weapon gets floor(count x 1.25).
 */
function affinityTags(piece, { enemy = false } = {}) {
  const row = piece?.affinity;
  if (!row?.element || !(Number(row.count) > 0)) return [];
  const count = enemy ? ownElementAmount(Math.floor(Number(row.count)), row.element, row.element) : Math.floor(Number(row.count));
  return Array.from({ length: count }, () => `element:${row.element}`);
}

export const ElementRules = elementRules;
export const OwnElementAmount = ownElementAmount;
export const AffinityTags = affinityTags;
