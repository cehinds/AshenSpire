import { rogueTrail } from '../../content/generated/rogueTrail.js';
import { seedProblem } from '../../model/rng.js';
import { OpenRoad, RoadDecision, SettleRoad } from './rewards.js';
import { RoadRegistry, PrepareRoadFight } from './combat.js';
import { PaintRoad, WatchRoad } from './view.js';
import trailConfig from './trailConfig.json' with { type: 'json' };

const { actions } = trailConfig;

// Only the explicit in-memory Core shot may opt into this preview.
export function StartBellRoad({ run, registries, app, shotParams, shotState, start, mapControls })
{
    const data = rogueTrail;
    const { rules } = data;
    if (shotState !== rules.mode || !shotParams.has(rules.flag) ||
        run?.class !== rules.hero || run.actNumber !== rules.act ||
        run.gameProfile?.id !== rules.preview) return null;
    const requested = shotParams.get(rules.seedParam);
    const seed = requested && !seedProblem(requested) ? requested.toUpperCase() : rules.seed;
    const key = rules.storage + seed;
    let volatile = false;
    function load()
    {
        try { return JSON.parse(localStorage.getItem(key)); }
        catch { volatile = true; return null; }
    }
    let { state, fight } = load() || { state: OpenRoad(data, seed) };
    let disconnect;
    let lost = Boolean(state.lost);
    function persist(checkpoint = null)
    {
        fight = checkpoint;
        try { localStorage.setItem(key, JSON.stringify({ state, fight })); }
        catch { volatile = true; }
    }
    function decide(action, id)
    {
        if (action === actions.reset) state = OpenRoad(data, seed);
        else if (action === actions.retry) state.visit = null;
        else if (action === actions.practice && state.path.includes(rules.practice)) state.visit = rules.practice;
        else state = RoadDecision(data, state, action, id);
        state.lost = lost = false;
        persist();
        road.show();
    }
    const road = {
        run,
        show()
        {
            const scoped = RoadRegistry(registries, data, state);
            const visit = data.route.find(node => node.id === state.visit);
            if (!lost && visit?.foes.length)
            {
                road.fight = PrepareRoadFight(data, state, run, scoped, persist, fight);
                start(visit.id, road.fight, scoped);
                return;
            }
            PaintRoad({ app, data, state, scoped, decide, lost, volatile, run, mapControls, persist });
        },
        watch(combat)
        {
            disconnect = WatchRoad(app, data, combat, state);
        },
        finish(result, combat)
        {
            disconnect?.();
            const killed = combat.enemies.filter(enemy => !enemy.alive || enemy.hp <= 0).map(e => e.enemyId);
            const practice = state.path.includes(state.visit);
            state.lost = lost = !practice && result !== rules.result;
            if (practice) state.visit = null;
            else if (!lost) state = SettleRoad(data, state, state.visit, killed, combat.player.hp);
            road.fight = null;
            run.combatEntered = null;
            persist();
            road.show();
        },
    };
    return road;
}
