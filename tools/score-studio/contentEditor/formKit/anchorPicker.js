// `anchorPicker`: a 3x3 grid of points, the common design-tool picker. A click stores the
// cell's { x, y } names (the field's `columns` and `rows`); the chosen cell again, or Off, clears
// them. Other keys of the stored object (such as typed percents) are kept.
import { El } from '../dom.js';
import { FieldRenderer } from '../fieldRenderer.js';
import { DomTag } from '../../studio/kit/dom.js';
import { FillTemplate } from '../../../../src/model/textTemplate.js';
import words from './anchorPicker.json' with { type: 'json' };

const { classes, keys } = words;

export class AnchorPickerRenderer extends FieldRenderer
{
    Control(field, value, context)
    {
        const stored = value instanceof Object
            ? value
            : {};
        const write = (x, y) =>
        {
            context.onChange({
                ...stored,
                [keys.column]: x,
                [keys.row]: y,
            });
            context.refresh();
        };
        const cells = field.rows.flatMap((row) => field.columns.map((column) =>
        {
            const isChosen = stored[keys.row] === row && stored[keys.column] === column;

            return this.Cell({ row, column, isChosen, write });
        }));
        const clear = El(DomTag.Button, {
            className: classes.clear,
            text: words.words.clear,
            title: words.words.clearHint,
            attributes: { type: words.buttonType },
            on: { click: () => write(words.blank, words.blank) },
        });

        return El(DomTag.Div, { className: classes.grid }, [...cells, clear]);
    }

    Cell({ row, column, isChosen, write })
    {
        const hint = FillTemplate(words.words.cellHint, { row, column });

        return El(DomTag.Button, {
            className: isChosen
                ? [classes.cell, classes.selected].join(words.classJoin)
                : classes.cell,
            text: isChosen
                ? words.words.cellMark
                : words.blank,
            title: hint,
            attributes: {
                type: words.buttonType,
                [words.pressed]: String(isChosen),
            },
            on: {
                click: () => (isChosen
                    ? write(words.blank, words.blank)
                    : write(column, row)),
            },
        });
    }
}
