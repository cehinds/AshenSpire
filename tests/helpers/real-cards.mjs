// Shared JSON-driven card & item loaders for tests: reads live game JSON instead of
// hardcoding synthetic inline cards or removed mechanics in .mjs test files.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RAW_CORE_CARDS = JSON.parse(
    readFileSync(fileURLToPath(new URL('../../games/ashenspire/packs/core/cards.json', import.meta.url)), 'utf8'),
);
const CORE_CARD_LIST = Object.freeze(Array.isArray(RAW_CORE_CARDS) ? RAW_CORE_CARDS : RAW_CORE_CARDS.cards);

/** Returns fresh deep clones of all real cards from games/ashenspire/packs/core/cards.json. */
export function LoadCoreCards()
{
    return structuredClone(CORE_CARD_LIST);
}

/** Finds and clones one real card matching `predicate`, failing clearly if none exists. */
export function FindCoreCard(predicate, description = 'matching core card')
{
    const found = CORE_CARD_LIST.find(predicate);
    assert.ok(found, `Expected at least one ${description} in core/cards.json`);
    return structuredClone(found);
}

/** Finds and clones `count` distinct real cards matching `predicate`. */
export function PickCoreCards(count, predicate = () => true, description = 'core cards')
{
    const matches = CORE_CARD_LIST.filter(predicate);
    assert.ok(
        matches.length >= count,
        `Expected at least ${count} ${description} in core/cards.json, found ${matches.length}`,
    );
    return structuredClone(matches.slice(0, count));
}

/** Returns a real single-effect physical damage attack card from core/cards.json. */
export function RealPhysicalAttackCard()
{
    return FindCoreCard(
        (card) => card.type === 'attack'
            && (card.tags || []).includes('camp:physical')
            && Array.isArray(card.effects)
            && card.effects.length === 1
            && card.effects[0]?.op === 'damage'
            && Number(card.staminaCost ?? card.cost) >= 1
            && Number(card.manaCost ?? 0) === 0
            && !card.stanceTrigger
            && !card.effectVariants
            && !card.upgrade,
        'single-effect physical attack card',
    );
}

/** Returns a real skill card with a block effect from core/cards.json. */
export function RealBlockSkillCard()
{
    return FindCoreCard(
        (card) => card.type === 'skill'
            && Array.isArray(card.effects)
            && card.effects.some((effect) => effect.op === 'block'),
        'block skill card',
    );
}

/** Returns a real Force-school spell attack card from core/cards.json. */
export function RealForceSpellCard()
{
    return FindCoreCard(
        (card) => card.type === 'attack'
            && (card.tags || []).includes('school:force')
            && (card.tags || []).includes('camp:spell')
            && Number(card.manaCost ?? 0) >= 1,
        'Force-school spell attack card',
    );
}
