// The Wording form for one row: a text box per form with a live token preview, the copy rules it
// breaks, and what code passes it. Typing redraws only the notes, so the box keeps its focus.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { LintCopy } from './copyLint.js';
import { El } from './dom.js';
import { TokenPicker } from './formKit/tokenInputs.js';
import { RenderTokenPreview, TemplateTokens } from './tokenPreview.js';
import { ApplyControlSizes } from './formKit/controlSizes.js';
import { WORDING_FLAGS } from './wordingModel.js';
import { DomTag } from '../studio/kit/dom.js';

const SPELLCHECK_ON = 'true';
const TEXT_ROWS = '1';

function note(className, text)
{
    return El(DomTag.Div, { className, text });
}

export class WordingForm
{
    // `view` is { table, base, id, usage, usageError }; `onEdit(form, text)` runs on typing.
    constructor({
        config,
        ui,
        view,
        onEdit,
    })
    {
        this.config = config;
        this.classes = config.classes;
        this.text = config.text;
        this.ui = ui;
        this.view = view;
        this.onEdit = onEdit;
        this.blocks = config.forms.map((form) => this.Block(form));
        this.code = El(DomTag.Div, { className: this.classes.formLine });
    }

    // The head and body to put in the form pane.
    Elements()
    {
        const fields = this.blocks.map((block) => block.field);
        const body = El(
            DomTag.Div,
            { className: `${this.ui.classes.formBody} ${this.classes.form}` },
            [
                ...fields,
                this.CodeField(),
            ],
        );
        ApplyControlSizes(body, this.ui);
        this.Refresh();
        return [
            this.Head(),
            body,
        ];
    }

    Head()
    {
        const { classes } = this.ui;
        const { table, id } = this.view;
        const parent = table.Parent(id);
        const extendsNote = parent
            ? FillTemplate(this.text.extends, { parent })
            : '';
        return El(
            DomTag.Div,
            { className: classes.formHead },
            [
                El(DomTag.Span, {
                    className: classes.formTitle,
                    text: id,
                }),
                El(DomTag.Span, {
                    className: classes.formKey,
                    text: extendsNote,
                }),
            ],
        );
    }

    CodeField()
    {
        return El(
            DomTag.Div,
            { className: this.ui.classes.field },
            [
                El(DomTag.Span, {
                    className: this.classes.formLabel,
                    text: this.text.codeLabel,
                }),
                this.code,
            ],
        );
    }

    TextBox(form)
    {
        const { table, id } = this.view;
        const box = El(DomTag.TextArea, {
            className: this.classes.text,
            attributes: {
                rows: TEXT_ROWS,
                spellcheck: SPELLCHECK_ON,
                'aria-label': form.label,
            },
            on: {
                input: () => this.onEdit(form.column, box.value),
            },
        });
        box.value = table.Cell(id, form.column);
        return box;
    }

    // The text box with a picker of the row's {tokens} beside it, when it has any.
    Editor(form, box)
    {
        const {
            table,
            id,
            usage,
        } = this.view;
        const names = table.TokenChoices(
            id,
            form.column,
            usage,
        );
        if (names.length === 0)
        {
            return box;
        }
        const picker = TokenPicker({
            kit: this.ui.formKit,
            controlClass: this.ui.classes.control,
            editor: box,
            tokens: names.map((name) => `{${name}}`),
            onInsert: () => this.onEdit(form.column, box.value),
        });
        return El(
            DomTag.Div,
            { className: this.classes.editor },
            [
                box,
                picker,
            ],
        );
    }

    Block(form)
    {
        const box = this.TextBox(form);
        const notes = El(DomTag.Div);
        const line = El(
            DomTag.Div,
            { className: this.classes.formLine },
            [
                this.Editor(form, box),
                notes,
            ],
        );
        const label = El(DomTag.Span, {
            className: this.classes.formLabel,
            text: form.label,
            title: form.hint,
        });
        const field = El(
            DomTag.Div,
            { className: this.ui.classes.field },
            [
                label,
                line,
            ],
        );
        return {
            form,
            field,
            notes,
        };
    }

    // Redraws every preview and note from the table as it is now.
    Refresh()
    {
        const flags = this.view.table.Flags(this.view.id, this.view.usage);
        for (const block of this.blocks)
        {
            block.notes.replaceChildren(...this.BlockNotes(block.form, flags));
        }
        this.code.replaceChildren(...this.CodeNotes(flags));
    }

    BlockNotes(form, flags)
    {
        const {
            table,
            base,
            id,
        } = this.view;
        const own = table.Cell(id, form.column);
        const resolved = table.Resolved(id, form.column);
        const notes = [this.Source(
            form,
            own,
            resolved,
        )];
        const pattern = this.config.tokenPattern;
        if (TemplateTokens(resolved.text, pattern).length > 0)
        {
            notes.push(this.Preview(resolved.text));
        }
        if (own !== base.Cell(id, form.column))
        {
            notes.push(...this.LintNotes(form, own));
        }
        notes.push(...this.MissingNotes(form, flags));
        return notes.filter(Boolean);
    }

    LintNotes(form, own)
    {
        const broken = LintCopy(
            own,
            form.column,
            this.config.lint,
        );
        return broken.map((message) => note(this.classes.lint, message));
    }

    MissingNotes(form, flags)
    {
        const missing = flags.filter((flag) =>
        {
            return flag.kind === WORDING_FLAGS.missing && flag.form === form.column;
        });
        return missing.map((flag) =>
            this.FlagNote(
                this.text.missingToken,
                this.classes.problem,
                flag,
                form,
            )
        );
    }

    // Where a blank cell's words come from, or that the form does not exist.
    Source(
        form,
        own,
        resolved,
    )
    {
        if (own)
        {
            return null;
        }
        if (resolved.text)
        {
            const values = {
                parent: resolved.from,
                text: resolved.text,
            };
            return note(this.classes.note, FillTemplate(this.text.inherits, values));
        }
        return note(this.classes.note, FillTemplate(this.text.noForm, { form: form.label }));
    }

    Preview(text)
    {
        const preview = RenderTokenPreview(text, {
            samples: this.config.samples,
            pattern: this.config.tokenPattern,
            classes: this.classes,
            noSampleText: this.text.noSample,
        });
        preview.title = this.text.previewTitle;
        return preview;
    }

    FlagNote(
        template,
        className,
        flag,
        form,
    )
    {
        const values = {
            token: `{${flag.token}}`,
            form: form?.label ?? '',
        };
        return note(className, FillTemplate(template, values));
    }

    CodeNotes(flags)
    {
        const {
            usage,
            usageError,
            id,
        } = this.view;
        if (usageError)
        {
            const failed = FillTemplate(this.text.usageFailed, { error: usageError });
            return [note(this.classes.problem, failed)];
        }
        const forms = usage?.ids?.[id];
        if (!forms)
        {
            return [note(this.classes.note, this.text.usageNone)];
        }
        const calls = Object.values(forms);
        const sites = calls.reduce((total, call) => total + call.sites, 0);
        const notes = [note(this.classes.note, FillTemplate(this.text.usage, { sites }))];
        notes.push(...Object.entries(forms).map(([column, call]) => this.Passes(column, call)));
        if (calls.some((call) => call.open))
        {
            notes.push(note(this.classes.note, this.text.usageOpen));
        }
        const unused = flags.filter((flag) => flag.kind === WORDING_FLAGS.unused);
        const unusedText = this.text.unusedToken;
        notes.push(...unused.map((flag) =>
            this.FlagNote(
                unusedText,
                this.classes.lint,
                flag,
            )
        ));
        return notes;
    }

    Passes(column, call)
    {
        const form = this.config.forms.find((candidate) => candidate.column === column);
        const tokens = call.tokens.map((token) => `{${token}}`).join(this.text.tokenSeparator);
        const values = {
            tokens: tokens || this.text.noTokens,
            form: form?.label ?? column,
        };
        return note(this.classes.note, FillTemplate(this.text.passes, values));
    }
}
