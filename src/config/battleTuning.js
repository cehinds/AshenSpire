import { ApplyWorldPreset, WorldTables } from './worldPresets.js';
// Bind the project tables once. The planner, simulator and renderer share these defaults.
import battlefield from '../../games/ashenspire/tuning/battlefield.json' with { type: 'json' };
import actShapes from '../../games/ashenspire/tuning/actShapes.json' with { type: 'json' };
import encounters from '../../games/ashenspire/tuning/encounterRules.json' with { type: 'json' };
import behavior from '../../games/ashenspire/tuning/enemyBehavior.json' with { type: 'json' };
import formationLayout from '../../games/ashenspire/tuning/formationLayout.json' with { type: 'json' };

const encounterRules = ApplyWorldPreset(WorldTables.encounterRules, encounters);
const enemyBehavior = ApplyWorldPreset(WorldTables.enemyBehavior, behavior);
const { tracking } = battlefield;

function checkRange(settings, minimum)
{
    for (const [name, value] of Object.entries(settings))
    {
        const valid = Number.isSafeInteger(value);
        if (!valid || value < minimum)
        {
            throw new RangeError(name);
        }
    }
}

checkRange({
    fallbackMoveSp: enemyBehavior.fallbackMoveSp,
    queueLimit: enemyBehavior.queueLimit,
    perspectiveLanes: formationLayout.perspectiveLanes,
    stableFrames: tracking.stableFrames,
    windowMs: tracking.windowMs,
}, 1);
checkRange({
    historyWindow: encounterRules.historyWindow,
    settleMs: tracking.settleMs,
}, 0);

export { actShapes, battlefield };
export { encounterRules, enemyBehavior };
export { formationLayout };
