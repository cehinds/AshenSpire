// tools/score-studio/studio/kit/components/field.js — standalone form controls (Input, Select,
// Option, Checkbox, Textarea, Field, FormGrid) backed by standalone `.html` partials.
import { EscapeHtml } from '../../studioCore.js';
import compConfig from './components.json' with { type: 'json' };
import { PARTIALS, RenderPartial } from '../partialView.js';
import {
    AttrHtml,
    BoolAttrHtml,
    ClassNames,
    CommonAttrsHtml,
    JoinHtml,
} from './attrUtils.js';

const {
    attrs: ATTRS,
    classes: CLS,
    inputTypes: TYPES,
    flags: FLAGS,
    tokens: TOKENS,
} = compConfig;

/** Standalone `<input>` partial backed by `_Input.html`. */
export function InputHtml({
    id = null,
    type = TYPES.text,
    value = TOKENS.empty,
    min = null,
    max = null,
    step = null,
    placeholder = null,
    className = null,
    style = null,
    title = null,
    checked = FLAGS.no,
    disabled = FLAGS.no,
    data = null,
} = {})
{
    const includeValue = type !== TYPES.checkbox && value !== null && value !== undefined;
    const valueAttr = includeValue
        ? `${TOKENS.space}${ATTRS.value}${TOKENS.equals}`
            + `${TOKENS.quote}${EscapeHtml(String(value))}${TOKENS.quote}`
        : TOKENS.empty;
    const attrs = JoinHtml([
        CommonAttrsHtml({
            id,
            className,
            title,
            style,
            data,
        }),
        AttrHtml(ATTRS.type, type),
        AttrHtml(ATTRS.min, min),
        AttrHtml(ATTRS.max, max),
        AttrHtml(ATTRS.step, step),
        AttrHtml(ATTRS.placeholder, placeholder),
        valueAttr,
        BoolAttrHtml(ATTRS.checked, checked),
        BoolAttrHtml(ATTRS.disabled, disabled),
    ]);
    return RenderPartial(PARTIALS.input, { attrs });
}

/** Standalone `<option>` partial backed by `_Option.html`. */
export function OptionHtml({
    value = TOKENS.empty,
    label = TOKENS.empty,
    selected = FLAGS.no,
} = {})
{
    const valueAttr = `${TOKENS.space}${ATTRS.value}${TOKENS.equals}`
        + `${TOKENS.quote}${EscapeHtml(String(value))}${TOKENS.quote}`;
    const attrs = JoinHtml([
        valueAttr,
        BoolAttrHtml(ATTRS.selected, selected),
    ]);
    return RenderPartial(PARTIALS.option, { attrs, label });
}

/** Standalone `<select>` partial backed by `_Select.html`. */
export function SelectHtml({
    id = null,
    options = [],
    optionsHtml = null,
    className = null,
    style = null,
    title = null,
    disabled = FLAGS.no,
    data = null,
} = {})
{
    const attrs = JoinHtml([
        CommonAttrsHtml({
            id,
            className,
            title,
            style,
            data,
        }),
        BoolAttrHtml(ATTRS.disabled, disabled),
    ]);
    const renderedOptions = optionsHtml !== null && optionsHtml !== undefined
        ? optionsHtml
        : JoinHtml(options.map(OptionHtml));
    return RenderPartial(PARTIALS.select, { attrs, options: renderedOptions });
}

/** Standalone labeled checkbox partial backed by `_Checkbox.html`. */
export function CheckboxHtml({
    id = null,
    label = TOKENS.empty,
    html = null,
    checked = FLAGS.no,
    title = null,
    className = null,
    data = null,
} = {})
{
    const labelAttrs = CommonAttrsHtml({
        className: ClassNames(CLS.checkboxLabel, className),
        title,
    });
    const inputAttrs = JoinHtml([
        CommonAttrsHtml({ id, data }),
        AttrHtml(ATTRS.type, TYPES.checkbox),
        BoolAttrHtml(ATTRS.checked, checked),
    ]);
    const content = html !== null && html !== undefined
        ? html
        : EscapeHtml(label);
    return RenderPartial(PARTIALS.checkbox, {
        labelAttrs,
        inputAttrs,
        content,
    });
}

/** Standalone `<textarea>` partial backed by `_Textarea.html`. */
export function TextareaHtml({
    id = null,
    value = TOKENS.empty,
    rows = null,
    className = null,
    style = null,
    placeholder = null,
    data = null,
} = {})
{
    const attrs = JoinHtml([
        CommonAttrsHtml({
            id,
            className,
            style,
            data,
        }),
        AttrHtml(ATTRS.rows, rows),
        AttrHtml(ATTRS.placeholder, placeholder),
    ]);
    return RenderPartial(PARTIALS.textarea, { attrs, value });
}

/** Standalone labeled form field (`<div class="sys-field">`) backed by `_Field.html`. */
export function FieldHtml({
    label = TOKENS.empty,
    labelHtml = null,
    control = TOKENS.empty,
    wide = FLAGS.no,
    className = null,
    style = null,
} = {})
{
    const attrs = CommonAttrsHtml({
        className: ClassNames(CLS.field, wide ? CLS.fieldWide : null, className),
        style,
    });
    const renderedLabel = labelHtml !== null && labelHtml !== undefined
        ? labelHtml
        : EscapeHtml(label);
    return RenderPartial(PARTIALS.field, {
        attrs,
        label: renderedLabel,
        control,
    });
}

/** Standalone responsive form grid (`<div class="sys-form-grid">`) backed by `_FormGrid.html`. */
export function FormGridHtml({
    fields = [],
    className = null,
    style = null,
    id = null,
} = {})
{
    const attrs = CommonAttrsHtml({
        id,
        className: ClassNames(CLS.formGrid, className),
        style,
    });
    return RenderPartial(PARTIALS.formGrid, {
        attrs,
        fields: JoinHtml(fields),
    });
}
