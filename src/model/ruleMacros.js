// src/model/ruleMacros.js — condition macros: named condition trees that rules reference as
// { p: 'macro', id }. They expand once at load, so a rule runs the plain tree; a macro that
// names itself, directly or through others, or names no macro, is refused there.
// Pure: no engine, no content.

const MACRO_CONDITION = 'macro';
const SUBCONDITION_LISTS = Object.freeze(['preds']);
const SUBCONDITION_SINGLES = Object.freeze(['pred']);

function isMacroReference(node)
{
    return node !== null && typeof node === 'object' && node.p === MACRO_CONDITION;
}

function expandNode(node, byId, trail)
{
    if (node === null || typeof node !== 'object')
    {
        return node;
    }
    if (isMacroReference(node))
    {
        return expandReference(node, byId, trail);
    }
    const expanded = { ...node };
    for (const key of SUBCONDITION_LISTS.filter((name) => Array.isArray(node[name])))
    {
        expanded[key] = node[key].map((part) => expandNode(part, byId, trail));
    }
    for (const key of SUBCONDITION_SINGLES.filter((name) => node[name] !== undefined))
    {
        expanded[key] = expandNode(node[key], byId, trail);
    }
    return expanded;
}

function expandReference(node, byId, trail)
{
    if (trail.includes(node.id))
    {
        throw new Error(`Condition macro cycle: ${[...trail, node.id].join(' -> ')}`);
    }
    if (!byId.has(node.id))
    {
        throw new Error(`Condition macro '${node.id}' does not exist`);
    }
    return expandNode(byId.get(node.id).body, byId, [...trail, node.id]);
}

/** A condition tree with every macro reference replaced by that macro's own expanded tree. */
export function ExpandMacroReferences(condition, macros)
{
    const byId = new Map(macros.map((macro) => [macro.id, macro]));
    return expandNode(condition, byId, []);
}

/** Macro id to its fully expanded tree; throws on a cycle or a reference to a missing macro. */
export function ExpandConditionMacros(macros)
{
    const byId = new Map(macros.map((macro) => [macro.id, macro]));
    return Object.freeze(Object.fromEntries(
        macros.map((macro) => [macro.id, expandNode(macro.body, byId, [macro.id])]),
    ));
}
