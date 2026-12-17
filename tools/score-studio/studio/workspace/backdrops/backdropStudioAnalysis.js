// Stock-vs-live JSON diff builder and weighted rule-odds analyzer for Backdrop Studio V2.
// Zero magic strings, numbers, or boolean defaults — all keys come from backdropStudioConfig.json.
import { MatchAllBackdropRules } from '../../../../../src/model/combatBackdropOverrides.js';
import config from './backdropStudioConfig.json' with { type: 'json' };

const {
    diff: diffCfg,
    defaults,
    separators,
    strings,
} = config;

/** Compares stock vs. live combatBackdropOverrides tables and returns readable diff rows. */
export function BuildBackdropDiff(stockTable, liveTable)
{
    const rows = [];
    const sceneKeys = new Set([
        ...Object.keys(stockTable?.scenes ?? {}),
        ...Object.keys(liveTable?.scenes ?? {}),
    ]);
    for (const key of [...sceneKeys].sort())
    {
        const a = stockTable?.scenes?.[key];
        const b = liveTable?.scenes?.[key];
        const aText = a ? JSON.stringify(a) : strings.empty;
        const bText = b ? JSON.stringify(b) : strings.empty;
        if (aText === bText)
        {
            continue;
        }
        rows.push({
            kind: !a ? diffCfg.added : (!b ? diffCfg.removed : diffCfg.changed),
            path: [strings.scenesScope, key].join(separators.dot),
            before: aText,
            after: bText,
        });
    }
    const stockRules = new Map((stockTable?.rules ?? []).map((r) => [r.id, r]));
    const liveRules = new Map((liveTable?.rules ?? []).map((r) => [r.id, r]));
    const ruleIds = new Set([...stockRules.keys(), ...liveRules.keys()]);
    for (const id of [...ruleIds].sort())
    {
        const a = stockRules.get(id);
        const b = liveRules.get(id);
        const aText = a ? JSON.stringify(a) : strings.empty;
        const bText = b ? JSON.stringify(b) : strings.empty;
        if (aText === bText)
        {
            continue;
        }
        rows.push({
            kind: !a ? diffCfg.added : (!b ? diffCfg.removed : diffCfg.changed),
            path: [strings.rulesScope, id].join(separators.dot),
            before: aText,
            after: bText,
        });
    }
    return rows.slice(defaults.zero, diffCfg.maxLines);
}

/** Evaluates all matching Seat/Region/Node-Type/Node-Tag rules and their weighted % probabilities. */
export function AnalyzeBackdropRuleMatches(sim, table)
{
    return MatchAllBackdropRules(
        {
            seatId: sim.seatId,
            regionId: sim.regionId,
            nodeType: sim.nodeType,
            nodeTags: sim.nodeTag ? [sim.nodeTag] : [],
            terrain: sim.nodeTag,
            timeId: sim.timeId,
            weatherId: sim.weatherId,
            seedString: sim.seatId || sim.regionId,
            nodeId: sim.nodeType || sim.nodeTag,
        },
        table,
    );
}
