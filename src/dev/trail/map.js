import { actTitle } from '../../ui/uiContent.js';
import { AvailableStops } from './rewards.js';
import trailConfig from './trailConfig.json' with { type: 'json' };

const { map: cfg, space } = trailConfig;
const { places } = cfg;

// A Score column is one floor. Stops at the same height share a lane.
export function RoadMap(data, state, seat)
{
    const { route, rules, tiers, text, enemies } = data;
    const axis = key => [...new Set(route.map(node => node[key]))].sort((a, b) => a - b);
    const floors = axis(cfg.axisX);
    const lanes = axis(cfg.axisY);
    const bossIds = route.filter(node => node.tier === rules.end).map(node => node.id);
    const nodes = {};
    for (const node of route)
    {
        const { id, name, tier, foes } = node;
        const odds = tiers[tier];
        const lore = foes.length ? [
            foes.map(foe => enemies[foe].name).join(cfg.foeJoin) + cfg.hintSep + enemies[foes[0]].hint,
            odds.gear + cfg.percentSpace + text.chance + cfg.dotSep + odds.card + cfg.percentSpace + text.drop,
        ].join(cfg.dotSep) : text.camp;
        nodes[id] = {
            id, name, lore, type: places[tier], next: node.to,
            floor: floors.indexOf(node.x) + 1, col: lanes.indexOf(node.y),
        };
    }
    return {
        theme: cfg.theme,
        title: actTitle(rules.act, seat),
        graph: {
            nodes, floors: floors.length, columns: lanes.length,
            startIds: [rules.opening], bossId: bossIds[0], bossIds,
        },
        current: state.path.at(-1) ?? null,
        path: state.path,
        reachable: AvailableStops(data, state),
        enterLabel: id => text.begin + space + nodes[id].name,
        get viewState() { return state.view; },
        onViewStateChange(view) { state.view = view; },
    };
}
