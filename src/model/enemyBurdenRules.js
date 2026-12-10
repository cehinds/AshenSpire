// src/model/enemyBurdenRules.js — the check an enemy's burden rows must pass.


function enemyBurdenProblems(enemy, registries, path = 'enemy') {
  const piles = enemy?.burdenPiles;
  if (piles === undefined) return [];
  if (piles === null || typeof piles !== 'object' || Array.isArray(piles)) return [`${path}.burdenPiles must be an object`];
  const problems = [], seen = new Set();
  for (const zone of ['draw', 'hand', 'discard', 'exhaust']) {
    const rows = piles[zone];
    const pilePath = `${path}.burdenPiles.${zone}`;
    if (!Array.isArray(rows) || rows.length > 100) {
      problems.push(`${pilePath} must be an array of at most 100 cards`);
      continue;
    }
    for (const [index, card] of rows.entries()) {
      const cardPath = `${pilePath}[${index}]`;
      if (card === null || typeof card !== 'object' || Array.isArray(card)) {
        problems.push(`${cardPath} must be an object`);
        continue;
      }
      if (typeof card.instanceId !== 'string' || !card.instanceId || seen.has(card.instanceId)) {
        problems.push(`${cardPath}.instanceId must be a unique non-empty string`);
      } else seen.add(card.instanceId);
      if (typeof card.cardId !== 'string' || !card.cardId) problems.push(`${cardPath}.cardId must be a non-empty string`);
      else if (registries && (!registries.cards.has(card.cardId) || !registries.cards.get(card.cardId).burden)) {
        problems.push(`${cardPath}.cardId '${card.cardId}' is an unknown enemy burden card`);
      }
    }
  }
  return problems;
}

export const EnemyBurdenProblems = enemyBurdenProblems;
