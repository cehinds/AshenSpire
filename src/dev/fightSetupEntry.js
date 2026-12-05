// Reads the fightSetup address parameter at a ?shot= boot and turns it into the fight's poses.
// Loaded only for a ?shot= boot, so a normal boot never fetches it.
import savedSetups from '../../games/ashenspire/studio/fightSetups.json' with { type: 'json' };
import {
    ApplyPlanToParams,
    FightSetupParamName,
    FightSetupPlan,
    ParseFightSetupParam,
    ValidateFightSetup,
} from './fightSetup.js';

const PROBLEM_JOIN = ' ';

function savedSetupById(id)
{
    return savedSetups.setups.find((setup) => setup.id === id);
}

/**
 * Applies the fightSetup parameter of `params` (when it has one) and returns its plan, or null.
 * `randomSeed()` supplies the seed of a setup whose seed mode is random.
 */
export function ApplyFightSetupEntry(params, randomSeed)
{
    const text = params.get(FightSetupParamName());
    if (text === null)
    {
        return null;
    }
    const parsed = ParseFightSetupParam(text, savedSetupById);
    const problems = parsed.problem
        ? [parsed.problem]
        : ValidateFightSetup(parsed.setup);
    if (problems.length > 0)
    {
        throw new Error(`?${FightSetupParamName()}: ${problems.join(PROBLEM_JOIN)}`);
    }
    const plan = FightSetupPlan(parsed.setup, { randomSeed });
    ApplyPlanToParams(params, plan);
    return plan;
}
