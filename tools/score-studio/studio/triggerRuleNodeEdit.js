// One row of the rule editor as text: the text of a row (an IF row together with the sub-group it
// opens), and the clauses after the text is read back in place of it. Pure: the text model is
// FormatRuleNode and ParseRuleNode, and the vocabulary comes from the caller. A target is
// { band, where }: where is the row's index, or for the IF band the row's path in the tree.
import config from './triggerRuleNodeEdit.json' with { type: 'json' };
import {
    FormatRuleNode,
    ParseRuleNode,
} from '../../../src/model/triggerRuleText.js';
import {
    ReadOdds,
    ReadTree,
    ReadWhens,
    TreeReplace,
    WithItem,
    WriteTree,
} from './triggerRuleModel.js';

const { bands: BANDS } = config;
const FIRST = 0;
const ONE = 1;
const START = 0;

function nodeAt(tree, path)
{
    return path.reduce((group, step) => group.children[step], tree);
}

/** The path a row edits: the row's own, or the largest sub-group the row opens (never the root). */
export function IfScopePath(path)
{
    let scope = path;
    while (scope.length > ONE && scope[scope.length - ONE] === FIRST)
    {
        scope = scope.slice(FIRST, -ONE);
    }
    return scope;
}

function clauseOf(node)
{
    const isGroup = node.kind === config.groupKind;
    return WriteTree(isGroup
        ? node
        : {
            kind: config.groupKind,
            children: [node],
            joiners: [],
        });
}

function nodeOfClause(clause)
{
    const group = ReadTree(clause);
    return group.children.length === ONE
        ? group.children[FIRST]
        : group;
}

/** The node a target holds, as the text model takes it. */
function storedNode(clauses, target)
{
    if (target.band === BANDS.tree)
    {
        return clauseOf(nodeAt(clauses.tree, IfScopePath(target.where)));
    }
    return clauses[target.band][target.where];
}

/** The text of the target row, with no lead word. */
export function NodeText(clauses, target, vocab)
{
    return FormatRuleNode(storedNode(clauses, target), config.kindOfBand[target.band], vocab);
}

function replacedWhens(whens, index, node)
{
    const events = ReadWhens(node);
    return events.length === START
        ? null
        : [...whens.slice(START, index), ...events, ...whens.slice(index + ONE)];
}

function replacedClauses(clauses, target, node)
{
    const { band, where } = target;
    if (band === BANDS.tree)
    {
        return {
            ...clauses,
            tree: TreeReplace(clauses.tree, IfScopePath(where), nodeOfClause(node)),
        };
    }
    if (band === BANDS.whens)
    {
        const whens = replacedWhens(clauses.whens, where, node);
        return whens && {
            ...clauses,
            whens,
        };
    }
    const next = band === BANDS.odds
        ? ReadOdds({ odds: [node] })[FIRST]
        : node;
    return next === undefined
        ? null
        : {
            ...clauses,
            [band]: WithItem(clauses[band], where, next),
        };
}

/**
 * Reads text in place of the target row: { ok: true, clauses }, or { ok: false, at, end, message }
 * when the text does not read (offsets are into the text).
 */
export function ApplyNodeText(clauses, target, text, vocab)
{
    const parsed = ParseRuleNode(text, config.kindOfBand[target.band], vocab);
    if (!parsed.ok)
    {
        return parsed;
    }
    const next = replacedClauses(clauses, target, parsed.node);
    return next
        ? {
            ok: true,
            clauses: next,
        }
        : {
            ok: false,
            at: START,
            end: text.length,
            message: config.messages.nothing,
        };
}
