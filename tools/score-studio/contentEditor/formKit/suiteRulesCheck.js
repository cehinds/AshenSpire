// The `suiteRules` field check: a test suite keeps the rules tests/checkers/suiteRules.mjs sets.
// Each problem's code names its sentence in contentEditorUi.json formKit.text.
import { SuiteProblems } from '../../../../tests/checkers/suiteRules.mjs';
import { KitText, RegisterFieldCheck } from './fieldChecks.js';

export const SUITE_RULES_CHECK = 'suiteRules';

function shownProblem(problem, kit)
{
    return {
        path: problem.path,
        message: KitText(
            kit,
            problem.code,
            problem.words,
        ),
    };
}

RegisterFieldCheck(SUITE_RULES_CHECK, (entryValue, context) =>
{
    return SuiteProblems(entryValue).map((problem) => shownProblem(problem, context.kit));
});
