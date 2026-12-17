// src/model/itemHandBonus.js — the item properties on the player, and the hand size they add.
// Pure reads, so the hand-size sum in src/model can use them.

const propsOf = (entity) => (entity && entity.kind !== 'enemy' ? entity.itemProps || null : null);

/** Extra hand size. */
const ItemHandBonus = (ctx) => propsOf(ctx?.player)?.handSize || 0;

export const PropsOf = propsOf;
export { ItemHandBonus };
