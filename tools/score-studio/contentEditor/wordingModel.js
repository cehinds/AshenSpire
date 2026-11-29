// The uiStrings table as the Wording section sees it: rows, key groups, inherited cells and the
// rows whose {tokens} no longer match what code passes. No DOM, so tests can load it directly.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { TemplateTokens } from './tokenPreview.js';

const MISSING_FLAG = 'missing';
const UNUSED_FLAG = 'unused';

function columnIndex(
    columns,
    name,
    message,
)
{
    const index = columns.indexOf(name);
    if (index < 0)
    {
        throw new Error(FillTemplate(message, { column: name }));
    }
    return index;
}

function flag(
    kind,
    form,
    token,
)
{
    return {
        kind,
        form,
        token,
    };
}

export class WordingTable
{
    // `table` is { columns, rows } from ParseCsvTable; `config` is wording.json.
    constructor(table, config)
    {
        this.table = table;
        this.config = config;
        const column = (name) =>
            columnIndex(
                table.columns,
                name,
                config.text.noColumn,
            );
        this.idColumn = column(config.columns.id);
        this.extendsColumn = column(config.columns.extends);
        const formEntries = config.forms.map((form) => [form.column, column(form.column)]);
        this.formColumns = new Map(formEntries);
        this.byId = new Map(table.rows.map((cells) => [cells[this.idColumn], cells]));
    }

    Ids()
    {
        return this.table.rows.map((cells) => cells[this.idColumn]);
    }

    Group(id)
    {
        return id.split(this.config.groupSeparator)[0];
    }

    Parent(id)
    {
        return this.byId.get(id)?.[this.extendsColumn] || '';
    }

    Cell(id, form)
    {
        return this.byId.get(id)?.[this.formColumns.get(form)] ?? '';
    }

    SetCell(
        id,
        form,
        text,
    )
    {
        this.byId.get(id)[this.formColumns.get(form)] = text;
    }

    // { text, from }: the row's own cell, else the nearest `extends` ancestor's; from is its id.
    Resolved(
        id,
        form,
        seen = [],
    )
    {
        const own = this.Cell(id, form);
        const parent = this.Parent(id);
        const canInherit = parent && !seen.includes(id) && this.byId.has(parent);
        if (own || !canInherit)
        {
            return {
                text: own,
                from: id,
            };
        }
        return this.Resolved(
            parent,
            form,
            [...seen, id],
        );
    }

    // True when the query is in the id or in any form's own text.
    Matches(id, query)
    {
        if (!query)
        {
            return true;
        }
        const forms = [...this.formColumns.keys()].map((form) => this.Cell(id, form));
        return [id, ...forms].some((text) => text.toLowerCase().includes(query));
    }

    // The token names to offer for one form: those its calls pass, then any other form uses.
    TokenChoices(
        id,
        form,
        usage,
    )
    {
        const passed = usage?.ids?.[id]?.[form]?.tokens ?? [];
        const pattern = this.config.tokenPattern;
        const used = [...this.formColumns.keys()].flatMap((column) =>
        {
            return TemplateTokens(this.Resolved(id, column).text, pattern);
        });
        return [...new Set([
            ...passed,
            ...used,
        ])];
    }

    // [{ kind, form, token }]: a token a form uses that a call to it does not pass, and a token
    // code passes that no form uses. Forms whose calls pass unreadable tokens are skipped.
    Flags(id, usage)
    {
        const forms = usage?.ids?.[id];
        if (!forms)
        {
            return [];
        }
        const pattern = this.config.tokenPattern;
        const tokensOf = (form) => TemplateTokens(this.Resolved(id, form).text, pattern);
        const usedAnywhere = [...this.formColumns.keys()].flatMap(tokensOf);
        const flags = [];
        const unused = new Set();
        for (const [form, calls] of Object.entries(forms))
        {
            if (calls.open)
            {
                continue;
            }
            const missing = tokensOf(form).filter((token) => !calls.always.includes(token));
            flags.push(...missing.map((token) =>
                flag(
                    MISSING_FLAG,
                    form,
                    token,
                )
            ));
            const notUsed = calls.tokens.filter((token) => !usedAnywhere.includes(token));
            notUsed.forEach((token) => unused.add(token));
        }
        flags.push(...[...unused].map((token) =>
            flag(
                UNUSED_FLAG,
                '',
                token,
            )
        ));
        return flags;
    }
}

export const WORDING_FLAGS = {
    missing: MISSING_FLAG,
    unused: UNUSED_FLAG,
};
