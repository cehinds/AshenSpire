// The attribute editor that opens under a list row: its fields, built from the config's field
// list, and the changes each one makes. Redrawing and the Governs picker come in through `context`.
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import {
    attributeMigrationConfig,
} from '../../../src/content/generated/attributeMigrationConfig.js';
import { SystemsText } from './kit/systemsText.js';
import {
    CodeInlineHtml,
    DivHtml,
    FieldHtml,
    InputHtml,
    JoinHtml,
    SpanHtml,
    StrongHtml,
} from './kit/components/index.js';
import { DomEvent } from './kit/dom.js';
import { SanitizedId } from './attributeListModel.js';

const DEFAULTS = systemsConfig.attributeDefaults;
const FORM = DEFAULTS.editorForm;
const NAMES = FORM.names;
const GOVERNS = DEFAULTS.governs;
const BOUNDS = DEFAULTS.inputBounds;
const NO_TEXT = '';

function formText(name)
{
    return SystemsText([FORM.textPath, name].join(FORM.pathJoin));
}

function inputId(name)
{
    return FORM.inputIdPrefix + name;
}

function fieldValue(attribute, name)
{
    const defaultColor = attributeMigrationConfig.palette[attributeMigrationConfig.firstSliceIndex];
    const values = {
        [NAMES.id]: attribute.id,
        [NAMES.label]: attribute.label,
        [NAMES.short]: attribute.shortLabel,
        [NAMES.start]: attribute.startingValue ?? attributeMigrationConfig.startingValue,
        [NAMES.icon]: attribute.icon || NO_TEXT,
        [NAMES.color]: attribute.color || defaultColor,
        [NAMES.sense]: attribute.sense || NO_TEXT,
    };
    return values[name];
}

function fieldHtml(attribute, field)
{
    const isNumber = field.type === FORM.numberType;
    return FieldHtml({
        label: formText(field.text),
        wide: Boolean(field.wide),
        control: InputHtml({
            id: inputId(field.name),
            type: field.type,
            value: fieldValue(attribute, field.name),
            min: isNumber
                ? BOUNDS.startingMin
                : null,
            max: isNumber
                ? BOUNDS.startingMax
                : null,
            placeholder: field.placeholderText
                ? formText(field.placeholderText)
                : null,
        }),
    });
}

function titleHtml(attribute)
{
    const tokens = FORM.titleTokens;
    return DivHtml({
        className: FORM.classes.title,
        content: [
            StrongHtml({
                text: SystemsText(
                    [FORM.textPath, FORM.titleText].join(FORM.pathJoin),
                    {
                        [tokens.label]: attribute.label,
                        [tokens.short]: attribute.shortLabel,
                    },
                ),
            }),
            SpanHtml({
                className: FORM.classes.idChip,
                content: CodeInlineHtml(attribute.id),
            }),
        ],
    });
}

/** The editor's html for one attribute: its title and id chip, its fields, the Governs host. */
export function EditorFormHtml(attribute)
{
    return DivHtml({
        className: FORM.classes.editor,
        content: [
            titleHtml(attribute),
            DivHtml({
                className: FORM.classes.fields,
                content: JoinHtml([
                    ...FORM.fields.map(field => fieldHtml(attribute, field)),
                    FieldHtml({
                        label: formText(FORM.governsText),
                        wide: true,
                        control: DivHtml({ id: GOVERNS.hostId }),
                    }),
                ]),
            }),
        ],
    });
}

function renameAttribute(state, attribute, value)
{
    const clean = SanitizedId(value.trim());
    if (!clean || clean === attribute.id || state.attributes.some(item => item.id === clean))
    {
        return;
    }
    const oldId = attribute.id;
    attribute.id = clean;
    state.selectedId = clean;
    state.openId = clean;
    for (const row of Object.values(state.derivedStatRules?.rules || {}))
    {
        if (Object.hasOwn(row, oldId))
        {
            row[clean] = row[oldId];
            delete row[oldId];
        }
    }
    state.calcAttrs[clean] = state.calcAttrs[oldId] ?? attribute.startingValue ?? 1;
    delete state.calcAttrs[oldId];
}

function setShortLabel(attribute, value)
{
    const fallback = attribute.id.slice(0, attributeMigrationConfig.shortLabelLength);
    attribute.shortLabel = (value.trim() || fallback).toUpperCase();
}

function fieldSetters(state)
{
    return {
        [NAMES.id]: (attribute, value) => renameAttribute(state, attribute, value),
        [NAMES.label]: (attribute, value) =>
        {
            attribute.label = value.trim() || attribute.id;
        },
        [NAMES.short]: setShortLabel,
        [NAMES.start]: (attribute, value) =>
        {
            attribute.startingValue = Number(value) || 0;
        },
        [NAMES.icon]: (attribute, value) =>
        {
            attribute.icon = value.trim();
        },
        [NAMES.color]: (attribute, value) =>
        {
            attribute.color = value;
        },
        [NAMES.sense]: (attribute, value) =>
        {
            attribute.sense = value.trim();
        },
    };
}

/** Each field writes its change into the attribute, one undo step per change, then redraws. */
export function BindEditorForm(container, attribute, context)
{
    const setters = fieldSetters(context.state);
    Object.values(NAMES).forEach((name) =>
    {
        const input = container.querySelector(FORM.selectorPrefix + inputId(name));
        input?.addEventListener(DomEvent.Change, (event) =>
        {
            context.pushUndo();
            setters[name](attribute, event.target.value);
            context.render();
        });
    });
    context.mountGoverns(container, attribute);
}
