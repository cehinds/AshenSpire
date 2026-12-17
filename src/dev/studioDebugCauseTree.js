// The cause chain view, the game's half: describes cause records for the Causes pane and answers
// its two questions, the path from the root command to an event and one page of a record's
// children. It only reads the engine's debug-only cause records.
import { studioDebugProtocol as protocol } from '../content/generated/studioDebugProtocol.js';
import { studioDebugCauseNodes as config } from '../content/generated/studioDebugCauseNodes.js';
import { CauseChain, CauseChildren, CauseRecord } from '../engine/causeTracking.js';
import { RowAncestor } from './studioDebugCauses.js';
import { CombatIdOf } from './studioDebugCombatId.js';
import { DescribeTarget } from './studioDebugInspect.js';
import { FillValues } from './studioDebugPath.js';

const { toGame, toStudio } = protocol.inspectMessages;
const { causeRef } = protocol;
const NO_ITEMS = 0;
const NO_VALUE = null;
const NOT_FOUND = -1;

function targetOf(record)
{
    const rule = config.targets[record.kind];
    if (!rule)
    {
        return NO_VALUE;
    }
    const target = {
        kind: rule.kind ?? record.label?.[rule.kindFrom] ?? NO_VALUE,
        id: record.label?.[rule.id] ?? NO_VALUE,
        instance: record.label?.[rule.instance] ?? NO_VALUE,
        owner: NO_VALUE,
    };
    return target.kind && (target.id || target.instance)
        ? target
        : NO_VALUE;
}

function summaryOf(record, name)
{
    const scope = {
        ...record.label,
        name,
    };
    for (const template of config.summaries[record.kind] ?? [])
    {
        const text = FillValues(template, scope);
        if (text !== NO_VALUE)
        {
            return text;
        }
    }
    return record.kind;
}

/** One cause record as a node of the Causes pane. */
export function CauseNode(combat, record)
{
    const target = targetOf(record);
    const hit = target
        ? DescribeTarget(combat, target).hit
        : NO_VALUE;
    return {
        id: record.id,
        kind: record.kind,
        summary: summaryOf(record, hit?.name),
        rowId: RowAncestor(combat, record)?.id ?? NO_VALUE,
        childCount: record.children.length,
        target: hit
            ? {
                kind: hit.kind,
                id: hit.id,
                name: hit.name,
            }
            : NO_VALUE,
    };
}

function pageOf(requested)
{
    return Math.max(NO_ITEMS, Math.min(requested ?? config.page.max, config.page.max));
}

// A page that has to reach the child Studio is following may be longer, up to untilMax.
function pageEnd(records, payload, offset)
{
    const reach = payload.until === undefined
        ? NOT_FOUND
        : records.findIndex((record) => record.id === payload.until);
    const plain = offset + pageOf(payload.limit);
    return reach === NOT_FOUND
        ? plain
        : Math.min(Math.max(plain, reach + 1), offset + config.page.untilMax);
}

function pathReply(combat, payload)
{
    const chain = CauseChain(combat, payload.id);
    return {
        requestId: payload.requestId,
        id: payload.id,
        nodes: chain.map((record) => CauseNode(combat, record)),
        truncated: chain.length > NO_ITEMS && chain[NO_ITEMS].causedBy !== NO_VALUE,
    };
}

function childrenReply(combat, payload)
{
    const records = CauseChildren(combat, payload.id);
    const offset = payload.offset ?? NO_ITEMS;
    const page = records.slice(offset, pageEnd(records, payload, offset));
    return {
        requestId: payload.requestId,
        id: payload.id,
        offset,
        total: records.length,
        nodes: page.map((record) => CauseNode(combat, record)),
    };
}

/** The handlers for the two cause requests; `combat()` is the fight now, or null. */
export function CreateCauseTree({ post, combat })
{
    const reply = (kind, build) => (payload) =>
    {
        const fight = combat();
        const sameCombat = payload?.[causeRef.combatField] === CombatIdOf(fight);
        if (fight && sameCombat && CauseRecord(fight, payload?.id))
        {
            post(kind, build(fight, payload));
            return;
        }
        post(kind, {
            requestId: payload?.requestId,
            id: payload?.id,
            nodes: [],
            total: NO_ITEMS,
            offset: NO_ITEMS,
            truncated: false,
            [causeRef.staleField]: !sameCombat,
        });
    };
    return {
        handlers: {
            [toGame.causePath]: reply(toStudio.causePath, pathReply),
            [toGame.causeChildren]: reply(toStudio.causeChildren, childrenReply),
        },
    };
}
