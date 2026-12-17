// The attribute editor that opens under a list row: its fields, built from the config's field
// list, and the changes each one makes. Redrawing and the Governs picker come in through `context`.
import systemsConfig from './kit/systemsStudio.json' with { type: 'json' };
import {
    attributeMigrationConfig,
} from '../../../src/content/generated/attributeMigrationConfig.js';
import { SystemsText } from './kit/systemsText.js';
import { StatLabels } from './attributeStatPresentation.js';
import {
    DivHtml,
    FieldHtml,
    InputHtml,
    JoinHtml,
    ButtonHtml,
    SpanHtml,
    TextareaHtml,
} from './kit/components/index.js';
import { DomEvent } from './kit/dom.js';
import { CreateColorField } from './kit/components/colorField.js';
import { BindAutoGrowTextarea } from './kit/autoGrowTextarea.js';
import { CodeToggleHtml } from './kit/sectionCode.js';
import { EscapeHtml } from './studioCore.js';
import { SanitizedId } from './attributeListModel.js';
import {
    AutoSenseText,
    SavedSense,
} from './attributeSense.js';

const DEFAULTS = systemsConfig.attributeDefaults;
const FORM = DEFAULTS.editorForm;
const NAMES = FORM.names;
const GOVERNS = DEFAULTS.governs;
const SENSE = DEFAULTS.sense;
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

function senseButtonHtml(action, glyph, tip)
{
    return ButtonHtml({
        variant: DEFAULTS.listView.iconVariant,
        label: SystemsText([FORM.textPath, glyph].join(FORM.pathJoin)),
        title: SystemsText([FORM.textPath, tip].join(FORM.pathJoin)),
        data: { [DEFAULTS.listView.dataKeys.action]: action },
    });
}

function senseControlHtml(attribute, field)
{
    const names = SENSE.textNames;
    return DivHtml({
        className: SENSE.classes.control,
        content: [
            TextareaHtml({
                id: inputId(field.name),
                value: fieldValue(attribute, field.name),
                rows: SENSE.rows,
            }),
            DivHtml({
                className: SENSE.classes.actions,
                content: [
                    senseButtonHtml(SENSE.actions.auto, names.autoGlyph, names.autoTip),
                    senseButtonHtml(SENSE.actions.undo, names.undoGlyph, names.undoTip),
                ],
            }),
        ],
    });
}

function fieldHtml(attribute, field)
{
    if (field.type === FORM.textareaType)
    {
        return FieldHtml({
            label: formText(field.text),
            wide: Boolean(field.wide),
            control: senseControlHtml(attribute, field),
        });
    }
    if (field.type === FORM.colorType)
    {
        return FieldHtml({
            label: formText(field.text),
            wide: Boolean(field.wide),
            control: DivHtml({
                className: FORM.classes.colorHost,
                data: { [FORM.colorHostKey]: true },
            }),
        });
    }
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

// The row above names the attribute, so the editor shows only its code toggle, in its corner.
function codeCornerHtml()
{
    return SpanHtml({
        className: FORM.classes.titleActions,
        content: CodeToggleHtml(DEFAULTS.codeSectionIds.editor),
    });
}

/** The editor's html for one attribute: its code toggle, its fields, the Governs host. */
export function EditorFormHtml(attribute)
{
    return DivHtml({
        className: FORM.classes.editor,
        content: [
            DivHtml({
                className: FORM.classes.fields,
                content: JoinHtml([
                    codeCornerHtml(),
                    ...FORM.fields.map(field => fieldHtml(attribute, field)),
                    FieldHtml({
                        labelHtml: [
                            EscapeHtml(formText(FORM.governsText)),
                            CodeToggleHtml(DEFAULTS.codeSectionIds.governs),
                        ].join(NO_TEXT),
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

function writeSense(attribute, context, text)
{
    context.pushUndo();
    attribute.sense = text;
    context.render();
}

function bindSense(container, attribute, context)
{
    const { state } = context;
    const textarea = container.querySelector(FORM.selectorPrefix + inputId(NAMES.sense));
    BindAutoGrowTextarea(textarea, SENSE.maxHeightPx);
    container.querySelector(SENSE.selectors.auto).addEventListener(DomEvent.Click, () =>
    {
        writeSense(attribute, context, AutoSenseText({
            attributeId: attribute.id,
            rules: state.derivedStatRules?.rules,
            statLabels: StatLabels(state.derivedStatRules),
        }));
    });
    const undoButton = container.querySelector(SENSE.selectors.undo);
    const saved = SavedSense(state.baseline, attribute.id);
    undoButton.disabled = saved === null || saved === attribute.sense;
    undoButton.addEventListener(DomEvent.Click, () => writeSense(attribute, context, saved));
}

function colorTexts()
{
    const names = FORM.colorText;
    return {
        placeholder: formText(names.placeholder),
        swatchTip: formText(names.swatchTip),
        emptyText: formText(names.emptyText),
        formatCreate: id => SystemsText(
            [FORM.textPath, names.create].join(FORM.pathJoin),
            { id },
        ),
    };
}

function bindColor(container, attribute, context, setters)
{
    const host = container.querySelector(FORM.colorHostSelector);
    host.append(CreateColorField({
        doc: document,
        value: fieldValue(attribute, NAMES.color),
        texts: colorTexts(),
        onChange: (hex) =>
        {
            context.pushUndo();
            setters[NAMES.color](attribute, hex);
            context.render();
        },
    }));
}

/** Each field writes its change into the attribute, one undo step per change, then redraws. */
export function BindEditorForm(container, attribute, context)
{
    const setters = fieldSetters(context.state);
    bindColor(container, attribute, context, setters);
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
    bindSense(container, attribute, context);
    context.mountGoverns(container, attribute);
}
