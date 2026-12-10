// Moves the rows of one rule card: drag a row by its grip, Alt+Up and Alt+Down on the grip, and
// Tab and Shift+Tab to indent and outdent a condition. WHEN, LIMIT, ODDS and DO rows reorder
// within their band; IF rows reorder, move into or out of groups, or (dropped on a row's right
// half) nest under it. Every move is one edit(change) of the rule, so it is one undo step.
import rbConfig from './ruleBuilder.json' with { type: 'json' };
import { WireDragList } from './dragList.js';
import { MoveItem } from './listOrder.js';
import {
    ReadClauses,
    TreeIndent,
    TreeMerge,
    TreeMove,
    TreeOutdent,
} from '../triggerRuleModel.js';

const {
    attributes,
    bandKeys,
    classes,
    pathJoin,
    selectors,
} = rbConfig;
const FIRST = 0;
const ONE = 1;
const NO_DELAY = 0;

// Where the focus goes once the rule is drawn again: a grip does not survive its own move.
let pendingFocus = null;

function rowsOf(list)
{
    return [...list.children].filter(child => child.matches(selectors.row));
}

function pathOf(row)
{
    return row.getAttribute(attributes.path).split(pathJoin).map(Number);
}

function sameGroup(left, right)
{
    return left.length === right.length
        && left.every((step, position) => step === right[position]);
}

function sameTree(left, right)
{
    return JSON.stringify(left) === JSON.stringify(right);
}

function bandOf(list)
{
    return list.getAttribute(attributes.band);
}

function movedTree(tree, move, rows)
{
    const fromPath = pathOf(rows[move.fromIndex]);
    if (!move.overItem)
    {
        return TreeMove(tree, fromPath, [], tree.children.length);
    }
    const overPath = pathOf(move.overItem);
    if (move.onto)
    {
        return TreeMerge(tree, fromPath, overPath);
    }
    const groupPath = overPath.slice(FIRST, -ONE);
    const slot = overPath[overPath.length - ONE] + (move.after ? ONE : FIRST);
    const isSameGroup = sameGroup(groupPath, fromPath.slice(FIRST, -ONE));
    const fromLast = fromPath[fromPath.length - ONE];
    const index = isSameGroup && fromLast < slot
        ? slot - ONE
        : slot;
    return TreeMove(tree, fromPath, groupPath, index);
}

// Leaves keep their order in the flat list, so the moved row's new place is a slot arithmetic.
function flatIndexAfter(move, rows)
{
    const overFlat = move.overItem
        ? rows.indexOf(move.overItem)
        : rows.length - ONE;
    const after = move.overItem
        ? move.after
        : true;
    const slot = overFlat + (after ? ONE : FIRST);
    return move.fromIndex < slot
        ? slot - ONE
        : slot;
}

function moveRow(ctx, move)
{
    const band = bandOf(move.fromList);
    const rows = rowsOf(move.fromList);
    if (band !== bandKeys.if)
    {
        pendingFocus = {
            ruleId: ctx.rule.id,
            band,
            index: move.toIndex,
        };
        ctx.edit(change => (
            {
                ...change,
                [band]: MoveItem(change[band], move.fromIndex, move.toIndex),
            }
        ));
        return;
    }
    pendingFocus = {
        ruleId: ctx.rule.id,
        band,
        index: flatIndexAfter(move, rows),
    };
    ctx.edit(change => (
        {
            ...change,
            tree: movedTree(change.tree, move, rows),
        }
    ));
}

function indentRow(ctx, grip, isOutdent)
{
    const row = grip.closest(selectors.row);
    const list = row.parentElement;
    if (bandOf(list) !== bandKeys.if)
    {
        return false;
    }
    const path = pathOf(row);
    const change = isOutdent
        ? TreeOutdent
        : TreeIndent;
    const { tree } = ReadClauses(ctx.rule);
    if (sameTree(change(tree, path), tree))
    {
        return false;
    }
    pendingFocus = {
        ruleId: ctx.rule.id,
        band: bandKeys.if,
        index: rowsOf(list).indexOf(row),
    };
    ctx.edit(clauses => (
        {
            ...clauses,
            tree: change(clauses.tree, path),
        }
    ));
    return true;
}

function restoreFocus(card, ruleId)
{
    if (!pendingFocus || pendingFocus.ruleId !== ruleId)
    {
        return;
    }
    const target = pendingFocus;
    pendingFocus = null;
    card.ownerDocument.defaultView.setTimeout(() =>
    {
        const list = [...card.querySelectorAll(selectors.rows)]
            .find(entry => bandOf(entry) === target.band);
        const row = list
            ? rowsOf(list)[target.index]
            : null;
        row?.querySelector(selectors.rowGrip)?.focus();
    }, NO_DELAY);
}

function acceptsDrop({ fromList, toList })
{
    return fromList === toList;
}

function allowsNest(fromItem, overItem)
{
    return bandOf(overItem.parentElement) === bandKeys.if;
}

/** Wires the row moves of a rule card. edit(change) writes the rule after change(clauses). */
export function WireBandDrag({
    card,
    rule,
    edit,
})
{
    const ctx = {
        rule,
        edit,
    };
    WireDragList({
        root: card,
        listSelector: selectors.rows,
        itemSelector: selectors.row,
        gripClass: classes.rowGrip,
        onMove: move => moveRow(ctx, move),
        accepts: acceptsDrop,
        allowOnto: allowsNest,
        onIndent: (grip, isOutdent) => indentRow(ctx, grip, isOutdent),
    });
    restoreFocus(card, rule.id);
}
