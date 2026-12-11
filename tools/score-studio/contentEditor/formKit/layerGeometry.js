// `layerGeometry`: a layer fitted to another layer by an inset on each side (a groupedSides),
// or placed by x, y, w, h. It is stored as { fitTo, inset, x, y, w, h }; blanks keep defaults.
import { DomEvent, DomTag } from '../../studio/kit/dom.js';
import { El, Option } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { GroupedSidesRenderer } from './groupedSides.js';
import words from './layerGeometry.json' with { type: 'json' };

const { classes, keys } = words;

export class LayerGeometryRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const stored = value instanceof Object
            ? value
            : {};
        const write = (next) =>
        {
            context.onChange(next);
            context.refresh();
        };
        const parts = [this.FitSelect(field, stored, write)];
        parts.push(stored[keys.fitTo]
            ? this.Inset(field, stored, context)
            : this.Rectangle(field, stored, write));

        return El(DomTag.Div, { className: classes.wrap }, parts);
    }

    FitSelect(field, stored, write)
    {
        const options = [Option(words.words.none, words.blank)]
            .concat(field.fitTargets.map((target) => Option(target, target)));
        const select = El(DomTag.Select, {
            className: this.classes.control,
            title: words.words.fitHint,
        }, options);
        select.value = stored[keys.fitTo] ?? words.blank;
        select.addEventListener(DomEvent.Change, () =>
        {
            write({
                ...stored,
                [keys.fitTo]: select.value,
            });
        });

        return this.Row(words.words.fitLabel, select);
    }

    Inset(field, stored, context)
    {
        const grouped = new GroupedSidesRenderer(this.ui, this.registry);
        const insetField = {
            path: [field.path, keys.inset].join(words.pathJoin),
            label: words.words.insetLabel,
            sides: field.sides,
            units: field.units,
        };
        const insetContext = {
            ...context,
            onChange: (inset) => context.onChange({
                ...stored,
                [keys.inset]: inset,
            }),
        };

        return this.Row(
            words.words.insetLabel,
            grouped.Control(insetField, stored[keys.inset], insetContext),
        );
    }

    Rectangle(field, stored, write)
    {
        const grouped = new GroupedSidesRenderer(this.ui, this.registry);
        const rows = field.rectKeys.map((key) =>
        {
            const input = grouped.NumberInput(
                stored[key],
                words.words.default,
                (next) => write({
                    ...stored,
                    [key]: next,
                }),
            );
            input.title = words.words.rectHint;

            return this.Row(words.rectLabels[key], input);
        });

        return El(DomTag.Div, { className: classes.wrap }, rows);
    }

    Row(label, control)
    {
        return El(DomTag.Label, { className: classes.row }, [
            El(DomTag.Span, {
                className: classes.rowLabel,
                text: label,
            }),
            control,
        ]);
    }
}
