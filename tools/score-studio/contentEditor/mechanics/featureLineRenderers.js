// Dense label-left, value-right lines for a feature's `values` and its engine `parts`; the keys
// and words come from the entry (its `values` and its `fields` hints), never from code.
import { El } from '../dom.js';
import { GetFieldValue, SetFieldValue } from '../fieldPaths.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { ChildPath } from '../formKit/fieldProblems.js';
import {
    BlankValue,
    KeepsShape,
    PartLines,
    ValueLines,
} from './featureForm.js';
import { DomTag, DomAttr } from '../../studio/kit/dom.js';

const UNIMPLEMENTED_LINES = 'FeatureLinesRenderer.Lines';

// Shared by every dense-lines field type; a subclass names its lines and may widen LineField.
export class FeatureLinesRenderer extends FieldRenderer
{
    Lines()
    {
        throw new Error(UNIMPLEMENTED_LINES);
    }

    Control(field, value, context)
    {
        const classes = this.ui.mechanics.classes;
        const container = value !== null && typeof value === 'object'
            ? value
            : {};
        const lines = this.Lines(field, context.entryValue(), context).map((spec) =>
        {
            return this.Line(spec, container, context);
        });
        return El(DomTag.Div, { className: classes.lines }, lines);
    }

    LineField(spec)
    {
        return {
            type: spec.type,
            itemType: spec.itemType,
            label: spec.label,
            options: spec.options,
            ...BlankValue(spec),
        };
    }

    Line(spec, container, context)
    {
        const classes = this.ui.mechanics.classes;
        const lineContext = {
            ...context,
            path: ChildPath(context.path, spec.relativePath),
            onChange: (lineValue) =>
            {
                if (!KeepsShape(GetFieldValue(container, spec.relativePath), lineValue))
                {
                    return;
                }
                SetFieldValue(container, spec.relativePath, lineValue);
                context.onChange(container);
            },
        };
        const lineField = this.LineField(spec);
        const control = this.registry[spec.type].Control(lineField, spec.value, lineContext);
        control.setAttribute(DomAttr.ariaLabel, spec.label);
        context.slots.Add({
            path: lineContext.path,
            control,
        });
        const label = El(DomTag.Span, { className: classes.lineLabel, text: spec.label });
        const children = [
            label,
            control,
        ];
        return El(DomTag.Div, { className: classes.line, title: spec.hint }, children);
    }
}

// `values`: one number line per key the entry holds.
export class FeatureValuesRenderer extends FeatureLinesRenderer
{
    Lines(field, entryValue)
    {
        return ValueLines(entryValue, field.path, field.specsPath);
    }
}

// `parts`: one line per `fields` path under the parts, typed by its options or stored value.
export class FeaturePartsRenderer extends FeatureLinesRenderer
{
    Lines(field, entryValue)
    {
        return PartLines(entryValue, field.path, field.specsPath);
    }
}
