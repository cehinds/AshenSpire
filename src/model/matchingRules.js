const FIRST_RANK = 1;
const TYPE_BONUS = FIRST_RANK;
const ID_BONUS = TYPE_BONUS + FIRST_RANK;

function targetsOf(rule, textRules)
{
  const names = textRules.targets;

  return {
    sections: rule.targets?.[names.sections] ?? [],
    cardTypes: rule.targets?.[names.cardTypes] ?? [],
    cardIds: rule.targets?.[names.cardIds] ?? [],
  };
}

// A rule matches a section; naming card types or card ids narrows it, and the rank is its
// specificity: a card id beats a card type, which beats a section.
function rankOf(rule, section, context, textRules)
{
  const targets = targetsOf(rule, textRules);
  if (!targets.sections.includes(section))
  {
    return 0;
  }
  const typeMiss = targets.cardTypes.length && !targets.cardTypes.includes(context.cardType);
  const idMiss = targets.cardIds.length && !targets.cardIds.includes(context.cardId);
  if (typeMiss || idMiss)
  {
    return 0;
  }

  return FIRST_RANK
    + (targets.cardTypes.length ? TYPE_BONUS : 0)
    + (targets.cardIds.length ? ID_BONUS : 0);
}

export function SelectTextRules(section, cardType, textRules, cardId)
{
  const context = { cardType, cardId };

  return textRules.rules
    .map((rule, index) => ({ rule, index, rank: rankOf(rule, section, context, textRules) }))
    .filter((entry) => entry.rank > 0)
    .sort((first, second) => first.rank - second.rank || first.index - second.index)
    .map((entry) => entry.rule);
}
