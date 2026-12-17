import { combatExpansionMatchups } from './combatMatchups.js';
import { preventionTooltips } from './generated/preventionTooltips.js';
import statusConfig from '../../games/ashenspire/tuning/combatStatusRules.json' with { type: 'json' };

// Prevention tooltips depend on whether the status is spent per action or per hit.
const spend = combatExpansionMatchups.prevention.spend;

export const combatStatusRules = statusConfig.rules;
export const expansionStatuses = statusConfig.expansionStatuses.map(status =>
{
    if (!Object.hasOwn(spend, status.id))
    {
        return status;
    }
    const tooltip = preventionTooltips[status.id][spend[status.id]];
    return { ...status, tooltip };
});
