// A condition tree as dense inspector rows: a leaf is one line (kind chip, value chips, × on
// hover), a group is one line whose ALL/ANY is a small picker chip, with its children indented
// under it. Shared by every field that edits an all/any predicate; what each field offers comes
// from conditionRegistry.json.
import inspector from '../config/inspector.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { CombatStanceChoices } from '../../dynamicChoices.js';
import { DomAttr, DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { ChoiceChip } from './choiceChip.js';
import {
    AddChild,
    ChangeKind,
    ChildrenOf,
    GroupOf,
    KindChoices,
    ParamsOf,
    ReplaceChild,
    SetParam,
} from './conditionModel.js';
import registry from './conditionRegistry.json' with { type: 'json' };
import {
    TagCreateRow,
    TagPickerChoices,
} from './tagPickerSource.js';

const { classes: inspectorClasses, triggersSection } = inspector;
const { text, classes } = registry;
const CARD_TYPE_TEXT = [triggersSection.textPath, triggersSection.subPaths.cardTypes];
const PATH_SEPARATOR = triggersSection.pathSeparator;
const GROW_CLASS = inspectorClasses.grow;
const REMOVE_CLASS = inspectorClasses.remove;

const CHOICE_SOURCES = Object.freeze({
    stances: () => CombatStanceChoices(),
    tags: () => TagPickerChoices(),
    cardTypes: () => triggersSection.cardTypes.map((type) => (
        {
            value: type,
            label: StudioText([...CARD_TYPE_TEXT, type].join(PATH_SEPARATOR)),
        }
    )),
});

function removeButton(onRemove)
{
    const remove = El(DomTag.Button, REMOVE_CLASS, text.remove);
    remove.title = text.removeTip;
    remove.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onRemove();
    });
    return remove;
}

// A real button, so it takes keyboard focus and has the same hit size as the × beside it.
function addButton(label, title, onClick)
{
    const button = El(DomTag.Button, classes.addButton, label);
    button.type = DomTag.Button;
    button.title = title;
    button.setAttribute(DomAttr.ariaLabel, text.addChildLabel);
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onClick();
    });
    return button;
}

function kindChip(node, nodeProps)
{
    return ChoiceChip({
        choices: KindChoices(nodeProps.contextId, node?.p),
        current: node?.p || '',
        shown: '',
        tip: text.kindTip,
        placeholder: text.searchKind,
        withCaret: true,
        onPick: (picked) => nodeProps.onChange(ChangeKind(node, picked, nodeProps.contextId)),
    });
}

// Only the tag picker can make what it lists; each such param names its creator by its choices.
const CREATE_ROWS = Object.freeze({
    tags: (onCreated) => TagCreateRow(onCreated, registry.tagCreateContext),
});

function paramChip(node, param, nodeProps)
{
    const pickParam = (picked) => nodeProps.onChange(SetParam(node, param.key, picked));
    const chip = ChoiceChip({
        choices: CHOICE_SOURCES[param.choices](),
        current: node[param.key] || '',
        shown: param.placeholder,
        tip: text.paramTip,
        placeholder: text.searchValue,
        blankClass: classes.placeholder,
        create: CREATE_ROWS[param.choices]?.(pickParam),
        onPick: pickParam,
    });
    chip.classList.add(classes.param);
    return chip;
}

function lineOf(...parts)
{
    const line = El(DomTag.Div, classes.row);
    line.append(...parts);
    return line;
}

function withRemove(line, nodeProps)
{
    line.append(...(nodeProps.extras || []));
    if (nodeProps.onRemove)
    {
        line.append(removeButton(nodeProps.onRemove));
    }
    return line;
}

function flagIncomplete(line, node)
{
    const missing = ParamsOf(node).some((param) => !node[param.key]);
    if (!missing)
    {
        return;
    }
    line.classList.add(classes.incomplete);
    line.title = text.incompleteTip;
}

// A root leaf offers "+": it wraps the leaf in the default group with one more child.
function wrapLink(node, nodeProps)
{
    return addButton(
        text.addChild,
        text.wrapTip,
        () => nodeProps.onChange(AddChild(
            ChangeKind(node, registry.defaultGroup, nodeProps.contextId),
            nodeProps.contextId,
        )),
    );
}

function leafRow(node, nodeProps)
{
    const line = lineOf(
        kindChip(node, nodeProps),
        ...ParamsOf(node).map((param) => paramChip(node, param, nodeProps)),
        El(DomTag.Span, GROW_CLASS),
    );
    flagIncomplete(line, node);
    if (nodeProps.canWrap)
    {
        line.append(wrapLink(node, nodeProps));
    }
    return withRemove(line, nodeProps);
}

function childProps(group, index, nodeProps)
{
    return {
        contextId: nodeProps.contextId,
        onChange: (child) => nodeProps.onChange(ReplaceChild(group, index, child)),
        onRemove: () => nodeProps.onChange(ReplaceChild(group, index, undefined)),
    };
}

function groupNodes(group, nodeProps)
{
    const addChild = addButton(
        text.addChild,
        text.addChildTip,
        () => nodeProps.onChange(AddChild(group, nodeProps.contextId)),
    );
    const line = withRemove(
        lineOf(
            kindChip(group, nodeProps),
            El(DomTag.Span, GROW_CLASS),
            addChild,
        ),
        nodeProps,
    );
    line.classList.add(classes.group);
    const children = El(DomTag.Div, classes.children);
    ChildrenOf(group).forEach((child, index) =>
    {
        children.append(...ConditionNodes(child, childProps(group, index, nodeProps)));
    });
    return [line, children];
}

/**
 * The rows of one condition node: [row] for a leaf, [row, indented children] for a group.
 * nodeProps: { contextId, onChange(next | undefined), onRemove?, extras?, canWrap? }; extras are
 * nodes the root row shows before its ×; canWrap adds a + that wraps a root leaf in a group.
 */
export function ConditionNodes(node, nodeProps)
{
    return GroupOf(node)
        ? groupNodes(node, nodeProps)
        : [leafRow(node, nodeProps)];
}
