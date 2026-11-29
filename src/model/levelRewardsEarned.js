// What a run has earned from its level-reward rules up to its level.
// Rewards are read from the rules each time, so new rules can change an earned character.
import {
    ClassBonusAmount,
    ClassBonusAttribute,
    ClassBonusCount,
} from './classLevelBonus.js';
import { AttributePointsEarnedBetween } from './levelup.js';

const FIRST_LEVEL = 1;

function runLevel(run)
{
    const level = run?.level?.level;
    return Number.isInteger(level)
        ? level
        : FIRST_LEVEL;
}

/** Everything `rules` (a levelRewardRuleSnapshot) has paid a run at its current level. */
export function EarnedLevelRewards(run, rules)
{
    const subject = {
        class: run.class,
        levelRewardRuleSnapshot: rules,
    };
    const level = runLevel(run);
    const free = rules.freeAttribute;
    const classBonusPoints = ClassBonusCount(level, subject) * ClassBonusAmount(subject);
    // The bonus attribute matters only once a class bonus has been paid.
    const classBonusAttribute = classBonusPoints > 0
        ? ClassBonusAttribute(run.class, subject)
        : null;
    return {
        classBonusAttribute,
        classBonusPoints,
        freeAttributePoints: AttributePointsEarnedBetween(
            FIRST_LEVEL,
            level,
            free.every,
            free.amount,
            free.firstLevel,
        ),
        cardRankUps: (level - FIRST_LEVEL) * rules.cardRankUpsPerLevel,
    };
}

/** The earned rewards that differ between the run's saved rules and today's, by name. */
export function LevelRewardChanges(
    run,
    savedRules,
    todaysRules,
)
{
    const saved = EarnedLevelRewards(run, savedRules);
    const today = EarnedLevelRewards(run, todaysRules);
    return Object.keys(saved).filter((reward) => saved[reward] !== today[reward]);
}
