// reactionGrants[] rows, built from the card inspector's parts: each grant is its card condition
// as rows with + while / + note beside it, the state condition and the note indented under it.
import { FieldRenderer } from '../fieldRenderer.js';
import { DomEvent, DomTag, InputType } from '../../studio/kit/dom.js';
import { El } from '../../studio/workspace/kit/el.js';
import { BlankLeaf } from '../../studio/workspace/inspector/conditionModel.js';
import conditionRegistry from '../../studio/workspace/inspector/conditionRegistry.json' with { type: 'json' };
import { LoadInspectorParts } from './inspectorParts.js';
import config from './reactionGrantsField.json' with { type: 'json' };

const { text } = config;
const classes = {
    ...conditionRegistry.classes,
};

function firstLeaf(contextId)
{
    return BlankLeaf(conditionRegistry.contexts[contextId].kinds[0]);
}

function setOrDrop(grant, key, value)
{
    if (value)
    {
        grant[key] = value;
        return;
    }
    delete grant[key];
}

function noteRow(grant, field, emit)
{
    const row = El(DomTag.Div, classes.row);
    const input = El(DomTag.Input, classes.note);
    input.type = InputType.text;
    input.placeholder = text.notePlaceholder;
    input.value = String(grant[field.noteKey] || '');
    input.addEventListener(DomEvent.Input, () =>
    {
        setOrDrop(grant, field.noteKey, input.value.trim());
        emit();
    });
    row.append(input);
    return row;
}

function indented(nodes)
{
    const box = El(DomTag.Div, classes.children);
    box.append(...nodes);
    return box;
}

function grantLinks(parts, grant, field, redraw)
{
    const links = [];
    if (!grant[field.conditionKey])
    {
        links.push(parts.ui.AddLink(
            text.whileLink,
            text.whileTip,
            () =>
            {
                grant[field.conditionKey] = firstLeaf(config.stateContext);
                redraw();
            },
        ));
    }
    if (grant[field.noteKey] === undefined)
    {
        links.push(parts.ui.AddLink(
            text.noteLink,
            text.noteTip,
            () =>
            {
                grant[field.noteKey] = '';
                redraw();
            },
        ));
    }
    return links;
}

function cardRows(parts, grant, field, handlers)
{
    return parts.conditionTree.ConditionNodes(grant[field.cardsKey], {
        contextId: config.cardsContext,
        canWrap: true,
        extras: grantLinks(parts, grant, field, handlers.redraw),
        onChange: (next) =>
        {
            grant[field.cardsKey] = next || firstLeaf(config.cardsContext);
            handlers.redraw();
        },
        onRemove: handlers.onRemove,
    });
}

function stateRows(parts, grant, field, redraw)
{
    if (!grant[field.conditionKey])
    {
        return [];
    }
    return [indented(parts.conditionTree.ConditionNodes(grant[field.conditionKey], {
        contextId: config.stateContext,
        canWrap: true,
        onChange: (next) =>
        {
            setOrDrop(grant, field.conditionKey, next);
            redraw();
        },
        onRemove: () =>
        {
            delete grant[field.conditionKey];
            redraw();
        },
    }))];
}

function grantNodes(parts, grant, field, handlers)
{
    const nodes = [
        ...cardRows(parts, grant, field, handlers),
        ...stateRows(parts, grant, field, handlers.redraw),
    ];
    if (grant[field.noteKey] !== undefined)
    {
        nodes.push(indented([noteRow(grant, field, handlers.emit)]));
    }
    return nodes;
}

/** Renders reactionGrants[] as dense condition rows; the keys come from the field config. */
export class ReactionGrantsFieldRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const rows = Array.isArray(value) ? structuredClone(value) : [];
        const host = El(DomTag.Div, classes.tree);
        const emit = () =>
        {
            context.onChange(rows.length
                ? structuredClone(rows)
                : (field.omitEmpty ? undefined : []));
        };
        const draw = (parts) =>
        {
            const redraw = () =>
            {
                emit();
                draw(parts);
            };
            const addRow = parts.ui.AddLink(
                text.add,
                text.addTip,
                () =>
                {
                    rows.push({ [field.cardsKey]: firstLeaf(config.cardsContext) });
                    redraw();
                },
            );
            host.replaceChildren(addRow, ...rows.flatMap((grant, index) => grantNodes(
                parts,
                grant,
                field,
                {
                    redraw,
                    emit,
                    onRemove: () =>
                    {
                        rows.splice(index, 1);
                        redraw();
                    },
                },
            )));
        };
        LoadInspectorParts().then(draw).catch(() => undefined);
        return host;
    }
}
