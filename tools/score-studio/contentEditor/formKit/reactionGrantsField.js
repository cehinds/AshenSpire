// reactionGrants[] editor: each grant is a card condition, an optional state condition and a note,
// edited with the shared predicate editor (no raw JSON typing).
import { El } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { DomTag, InputType } from '../../studio/kit/dom.js';
import config from './reactionGrantsField.json' with { type: 'json' };
import { PredicateEditor } from './predicateEditor.js';
import { BlankLeaf, PredicateContext } from './predicateModel.js';

const CLASSES = config.classes;
const TEXT = config.text;

function firstKindOf(contextId)
{
    return PredicateContext(contextId).kinds[0];
}

function part(label, control)
{
    const caption = El(DomTag.Span, { className: CLASSES.label, text: label });
    return El(DomTag.Div, { className: CLASSES.part }, [caption, control]);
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

/** Renders reactionGrants[] as Cards · While · Note rows; the keys come from the field config. */
export class ReactionGrantsFieldRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const rows = Array.isArray(value) ? structuredClone(value) : [];
        const emit = () =>
        {
            context.onChange(rows.length
                ? structuredClone(rows)
                : (field.omitEmpty ? undefined : []));
        };
        const blankGrant = () => ({
            [field.cardsKey]: BlankLeaf(firstKindOf(config.cardsContext)),
        });
        const rowNodes = rows.map((grant, index) => this.Row(
            this.GrantParts(field, grant, emit, context),
            () =>
            {
                rows.splice(index, 1);
                emit();
                context.refresh();
            },
        ));
        return this.RowList(rowNodes, () =>
        {
            rows.push(blankGrant());
            emit();
            context.refresh();
        });
    }

    GrantParts(field, grant, emit, context)
    {
        const controlClass = this.classes.control;
        const cards = PredicateEditor({
            value: grant[field.cardsKey],
            contextId: config.cardsContext,
            controlClass,
            onChange: (next) =>
            {
                grant[field.cardsKey] = next || BlankLeaf(firstKindOf(config.cardsContext));
                emit();
                if (!next)
                {
                    context.refresh();
                }
            },
        });
        const state = PredicateEditor({
            value: grant[field.conditionKey],
            contextId: config.stateContext,
            controlClass,
            onChange: (next) =>
            {
                setOrDrop(grant, field.conditionKey, next);
                emit();
            },
        });
        const note = El(DomTag.Input, {
            className: `${controlClass} ${CLASSES.note}`,
            attributes: {
                type: InputType.text,
                placeholder: TEXT.notePlaceholder,
            },
            on: {
                input: () =>
                {
                    setOrDrop(grant, field.noteKey, note.value.trim());
                    emit();
                },
            },
        });
        note.value = String(grant[field.noteKey] || '');
        return [
            part(TEXT.cardsLabel, cards),
            part(TEXT.stateLabel, state),
            note,
        ];
    }
}
