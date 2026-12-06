// The warning chips and the words of a rule break or problem.
import rulesTable from './deckRules.json' with { type: 'json' };
import { StudioText } from './studioText.js';
import { RuleNode } from './deckRulesFields.js';

const {
    classes,
    fieldWords,
} = rulesTable;
const ElementTag = Object.freeze({
    span: 'span',
});

/** The words for one rule break; classLabel turns a class id into its name. */
export function RuleBreakText(ruleBreak, classLabel)
{
    return StudioText(
        rulesTable.chipKeys[ruleBreak.code],
        {
            have: ruleBreak.have,
            limit: ruleBreak.limit,
            rarity: ruleBreak.rarity,
            class: classLabel(ruleBreak.classId),
        },
    );
}

/** The chips for a list of rule breaks, one small badge each. */
export function RenderRuleChips(documentRef, breaks, classLabel)
{
    const holder = RuleNode(documentRef, ElementTag.span, classes.chips);
    for (const ruleBreak of breaks)
    {
        const text = RuleBreakText(ruleBreak, classLabel);
        holder.append(RuleNode(documentRef, ElementTag.span, classes.chip, text));
    }
    return holder;
}

/** The message for one problem of a set of rules (see RulesProblems). */
export function ProblemText(problem)
{
    return StudioText(
        `${rulesTable.problemKey}${problem.code}`,
        {
            field: StudioText(fieldWords[problem.field], { rarity: problem.rarity }),
            limit: problem.limit,
        },
    );
}
