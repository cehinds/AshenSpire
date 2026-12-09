// The change list: one group per changed file, one dense row per change (entry, field, old, new).
// The full change sentence shows on hover; words and classes come from changeListUi.json.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { El } from './dom.js';
import { DomTag } from '../studio/kit/dom.js';

const COLUMN_KEYS = [
    'entry',
    'field',
    'before',
    'after',
];

function cell(className, text)
{
    return El(DomTag.Span, {
        className,
        text,
        title: text,
    });
}

export class ChangeList
{
    constructor(shipUi)
    {
        this.text = shipUi.text;
        this.classes = shipUi.classes;
        this.count = El(DomTag.Span, { className: this.classes.count });
        const heading = El(
            DomTag.Span,
            {
                className: this.classes.heading,
                text: this.text.heading,
            },
        );
        this.head = El(DomTag.Div, { className: this.classes.head }, [
            heading,
            this.count,
        ]);
        this.files = El(DomTag.Div, { className: this.classes.files });
        this.element = El(DomTag.Div, {}, [
            this.head,
            this.files,
        ]);
    }

    ColumnsRow()
    {
        const cells = COLUMN_KEYS.map((key) => cell(this.classes[key], this.text.columns[key]));
        return El(DomTag.Div, { className: this.classes.columnsRow }, cells);
    }

    Row(row)
    {
        const cells = COLUMN_KEYS.map((key) => cell(this.classes[key], row[key]));
        return El(DomTag.Div, {
            className: this.classes.row,
            title: row.line,
        }, cells);
    }

    PathLine(file)
    {
        const state = this.text.states[file.state] || '';
        return El(DomTag.Div, { className: this.classes.path }, [
            El(DomTag.Span, { text: file.path }),
            El(DomTag.Span, { className: this.classes.state, text: state }),
        ]);
    }

    FileGroup(file)
    {
        const body = file.error
            ? [El(DomTag.Div, {
                className: this.classes.fileError,
                text: FillTemplate(this.text.fileError, { error: file.error }),
            })]
            : file.rows.map((row) => this.Row(row));
        return El(DomTag.Div, { className: this.classes.file }, [
            this.PathLine(file),
            ...body,
        ]);
    }

    ShowLoading()
    {
        this.count.textContent = this.text.loading;
    }

    /** Draws a { files } change list; an empty list says so. */
    Show(changes)
    {
        const files = changes.files;
        const rowCount = files.reduce((total, file) => total + file.rows.length, 0);
        this.count.textContent = files.length
            ? FillTemplate(this.text.count, {
                files: files.length,
                rows: rowCount,
            })
            : this.text.none;
        const groups = files.map((file) => this.FileGroup(file));
        const columns = files.length
            ? this.ColumnsRow()
            : null;
        this.files.replaceChildren(...[columns, ...groups].filter(Boolean));
    }

    ShowError(message)
    {
        this.count.textContent = message;
        this.files.replaceChildren();
    }
}
