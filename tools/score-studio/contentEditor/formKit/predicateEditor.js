// Recursive condition editor: a predicate is one leaf (kind plus its parameters) or an all/any
// group of further predicates. Kinds, parameters and words come from predicateEditor.json.
import { Button, El, Option } from '../dom.js';
import { DomTag, InputType } from '../../studio/kit/dom.js';
import registry from './predicateEditor.json' with { type: 'json' };
import {
    AddChild,
    ChangeKind,
    ChildrenOf,
    GroupOf,
    KindChoices,
    ParamsOf,
    ReplaceChild,
    SetParam,
} from './predicateModel.js';

const NONE = '';
const CLASSES = registry.classes;
const TEXT = registry.text;

// A node reads its predicate fresh from the tree on every edit (`read`) and writes the new one
// back up the chain (`write(next, structural)`), so one edit never undoes another.
function kindSelect(node)
{
    const current = node.read()?.p || NONE;
    const select = El(DomTag.Select, {
        className: `${node.controlClass} ${CLASSES.kind}`,
        on: {
            change: () => node.write(ChangeKind(node.read(), select.value, node.contextId), true),
        },
    }, KindChoices(node.contextId, current).map((choice) => Option(choice.label, choice.value)));
    select.value = current;
    return select;
}

function paramInput(node, param)
{
    const input = El(DomTag.Input, {
        className: `${node.controlClass} ${CLASSES.param}`,
        attributes: {
            type: InputType.text,
            placeholder: param.placeholder,
        },
        on: {
            input: () => node.write(SetParam(node.read(), param.key, input.value.trim()), false),
        },
    });
    input.value = String(node.read()[param.key] ?? NONE);
    return input;
}

function childNode(node, index)
{
    return {
        contextId: node.contextId,
        controlClass: node.controlClass,
        read: () => ChildrenOf(node.read())[index],
        write: (next, structural) => node.write(
            ReplaceChild(node.read(), index, next),
            structural || next === undefined,
        ),
    };
}

function childRows(node)
{
    return ChildrenOf(node.read()).map((child, index) =>
    {
        const remove = Button(
            TEXT.removeCondition,
            CLASSES.remove,
            () => node.write(ReplaceChild(node.read(), index, undefined), true),
            TEXT.removeConditionTitle,
        );
        return El(DomTag.Div, { className: CLASSES.node }, [
            buildNode(childNode(node, index)),
            remove,
        ]);
    });
}

function groupBody(node)
{
    const add = Button(
        TEXT.addCondition,
        CLASSES.add,
        () => node.write(AddChild(node.read(), node.contextId), true),
    );
    return El(DomTag.Div, { className: CLASSES.children }, [...childRows(node), add]);
}

function buildNode(node)
{
    const parts = [kindSelect(node)];
    const isGroup = Boolean(GroupOf(node.read()));
    if (isGroup)
    {
        parts.push(groupBody(node));
    }
    else
    {
        parts.push(...ParamsOf(node.read()).map((param) => paramInput(node, param)));
    }
    const className = isGroup
        ? `${CLASSES.node} ${CLASSES.group}`
        : CLASSES.node;
    return El(DomTag.Div, { className }, parts);
}

/**
 * The condition editor for one predicate (or none) of `contextId`: a kind dropdown, the kind's
 * parameter inputs, and for an all/any group its children, each edited the same way. `onChange`
 * gets the whole new predicate, or undefined when the none option is chosen. The returned host
 * redraws itself after an edit that changes the tree's shape.
 */
export function PredicateEditor({ value, contextId, controlClass, onChange })
{
    const host = El(DomTag.Div, { className: CLASSES.node });
    let root = value;
    const node = {
        contextId,
        controlClass,
        read: () => root,
        write: (next, structural) =>
        {
            root = next;
            onChange(next);
            if (structural)
            {
                draw();
            }
        },
    };
    const draw = () => host.replaceChildren(buildNode(node));
    draw();
    return host;
}
