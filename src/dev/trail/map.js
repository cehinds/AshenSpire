import { actTitle } from '../../ui/uiContent.js';
import { AvailableStops } from './rewards.js';

const places = { normal: 'monster', camp: 'shrine', elite: 'elite', boss: 'boss' };

// A Score column is one floor. Stops at the same height share a lane.
export function RoadMap(data, state, seat)
{
    const { route, rules, tiers, text, enemies } = data;
    const axis = key => [...new Set(route.map(node => node[key]))].sort((a, b) => a - b);
    const floors = axis('x');
    const lanes = axis('y');
    const bossIds = route.filter(node => node.tier === rules.end).map(node => node.id);
    const nodes = {};
    for (const node of route)
    {
        const { id, name, tier, foes } = node;
        const odds = tiers[tier];
        const lore = foes.length ? [
            foes.map(foe => enemies[foe].name).join(' + ') + ' — ' + enemies[foes[0]].hint,
            odds.gear + '% ' + text.chance + '  ·  ' + odds.card + '% ' + text.drop,
        ].join('  ·  ') : text.camp;
        nodes[id] = {
            id, name, lore, type: places[tier], next: node.to,
            floor: floors.indexOf(node.x) + 1, col: lanes.indexOf(node.y),
        };
    }
    return {
        theme: 'bell-road',
        title: actTitle(rules.act, seat),
        graph: {
            nodes, floors: floors.length, columns: lanes.length,
            startIds: [rules.opening], bossId: bossIds[0], bossIds,
        },
        current: state.path.at(-1) ?? null,
        path: state.path,
        reachable: AvailableStops(data, state),
        enterLabel: id => text.begin + ' ' + nodes[id].name,
        get viewState() { return state.view; },
        onViewStateChange(view) { state.view = view; },
    };
}
