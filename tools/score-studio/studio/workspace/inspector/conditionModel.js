// Pure edits of a predicate tree ({ p, ...params } leaves and all/any groups) for the condition
// editor. Every function returns a new tree and leaves its input alone, so nested groups
// round-trip through load, edit and save untouched.
import registry from './conditionRegistry.json' with { type: 'json' };

const NONE = '';
const NO_PARAMS = [];

const predicateById = (id) => registry.predicates.find((row) => row.id === id);
const groupById = (id) => registry.groups.find((row) => row.id === id);

/** The context row (modifier, grantCards, grantState) a field names. */
export function PredicateContext(contextId)
{
    return registry.contexts[contextId];
}

/** The registry row of a group predicate (all, any), or undefined for a leaf. */
export function GroupOf(predicate)
{
    return groupById(predicate?.p);
}

/** The parameter rows a leaf predicate accepts, empty for an unknown kind. */
export function ParamsOf(predicate)
{
    return predicateById(predicate?.p)?.params || NO_PARAMS;
}

/** The kind choices a node offers: its context's predicates and groups, plus its own if unlisted. */
export function KindChoices(contextId, current)
{
    const context = PredicateContext(contextId);
    const choices = [
        ...(context.noneLabel === null ? [] : [{ value: NONE, label: context.noneLabel }]),
        ...context.kinds.map((id) => ({ value: id, label: predicateById(id).label })),
        ...context.groups.map((id) => ({ value: id, label: groupById(id).label })),
    ];
    const known = !current || choices.some((choice) => choice.value === current);
    return known
        ? choices
        : [{ value: current, label: current }, ...choices];
}

/** A new leaf of `kind` with every parameter blank. */
export function BlankLeaf(kind)
{
    const leaf = { p: kind };
    for (const param of predicateById(kind)?.params || NO_PARAMS)
    {
        leaf[param.key] = NONE;
    }
    return leaf;
}

function firstKind(contextId)
{
    return PredicateContext(contextId).kinds[0];
}

function withChildren(group, children)
{
    return { ...group, [GroupOf(group).childrenKey]: children };
}

/** The children of a group node, empty for a leaf. */
export function ChildrenOf(predicate)
{
    const group = GroupOf(predicate);
    return group
        ? predicate[group.childrenKey] || NO_PARAMS
        : NO_PARAMS;
}

/**
 * Switches a node to `kind`. A group keeps its children when switching group; a leaf wrapped into
 * a group becomes its first child; a group turned into a leaf keeps its first child when that is
 * the same kind. Choosing the none option returns undefined.
 */
export function ChangeKind(predicate, kind, contextId)
{
    if (!kind)
    {
        return undefined;
    }
    if (predicate?.p === kind)
    {
        return predicate;
    }
    const target = groupById(kind);
    if (target && GroupOf(predicate))
    {
        return { ...withChildren(predicate, ChildrenOf(predicate)), p: kind };
    }
    if (target)
    {
        const first = predicate || BlankLeaf(firstKind(contextId));
        return withChildren({ p: kind }, [first]);
    }
    const only = ChildrenOf(predicate).find((child) => child.p === kind);
    return only || BlankLeaf(kind);
}

/** One parameter of a leaf set to `value`. */
export function SetParam(predicate, key, value)
{
    return { ...predicate, [key]: value };
}

/** A group with one more blank child, of its last child's kind when that is a known leaf. */
export function AddChild(group, contextId)
{
    const last = ChildrenOf(group).at(-1);
    const kind = predicateById(last?.p)
        ? last.p
        : firstKind(contextId);
    return withChildren(group, [...ChildrenOf(group), BlankLeaf(kind)]);
}

/** A group with child `index` replaced; undefined when that leaves it empty. */
export function ReplaceChild(group, index, child)
{
    const children = [...ChildrenOf(group)];
    if (child === undefined)
    {
        children.splice(index, 1);
    }
    else
    {
        children[index] = child;
    }
    return children.length
        ? withChildren(group, children)
        : undefined;
}
