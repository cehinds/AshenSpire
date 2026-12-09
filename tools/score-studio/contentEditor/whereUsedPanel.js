// The "Where used" panel beside an entry's form: every saved entry that names its id.
// Words and class names come from whereUsed.json; clicking a use opens it when a section has it.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { El } from './dom.js';
import { DomTag } from '../studio/kit/dom.js';

const OPTION_ROLE = 'option';
const FOCUSABLE = '0';
const OPEN_KEY = 'Enter';
const NO_COUNT = '';

// One line naming the users of an entry, at most `maxNamesInRefusal` of them, for a refusal.
export function UsersSummary(uses, panelSettings)
{
    const { text, maxNamesInRefusal } = panelSettings;
    const names = uses.slice(0, maxNamesInRefusal).map((use) =>
    {
        return FillTemplate(text.userName, use);
    });
    const hidden = uses.length - names.length;
    if (hidden > 0)
    {
        names.push(FillTemplate(text.moreUsers, { count: hidden }));
    }
    return names.join(text.userSeparator);
}

export class WhereUsedPanel
{
    // `canOpen(use)` says whether a use has a section; `onOpen(use)` opens it.
    constructor({
        api,
        settings,
        canOpen,
        onOpen,
    })
    {
        this.api = api;
        this.text = settings.text;
        this.classes = settings.classes;
        this.canOpen = canOpen;
        this.onOpen = onOpen;
        this.shownId = null;
        this.shownEntry = null;
        this.request = 0;
        this.count = El(DomTag.Span, { className: this.classes.count });
        this.rows = El(DomTag.Div, { className: this.classes.rows });
        const children = [
            this.Head(),
            this.rows,
        ];
        this.element = El(
            'aside',
            { className: this.classes.panel },
            children,
        );
    }

    Head()
    {
        const title = El(DomTag.Span, { className: this.classes.title, text: this.text.title });
        const options = {
            className: this.classes.head,
            title: this.text.titleTitle,
        };
        return El(
            DomTag.Div,
            options,
            [
                title,
                this.count,
            ],
        );
    }

    // Looks the entry up only when it changed, so edits to the same entry do not refetch.
    Show(entry)
    {
        if (!entry?.hasId)
        {
            this.element.hidden = true;
            this.shownId = null;
            return Promise.resolve();
        }
        this.element.hidden = false;
        const usageId = entry.UsageId();
        const sameEntry = usageId === this.shownId && entry.file === this.shownEntry?.file;
        if (sameEntry)
        {
            return Promise.resolve();
        }
        this.shownId = usageId;
        this.shownEntry = entry;
        return this.Refresh();
    }

    // Asks again for the shown entry; a reply to an older request is dropped.
    async Refresh()
    {
        if (this.shownId === null)
        {
            return;
        }
        this.request += 1;
        const request = this.request;
        this.ShowMessage(this.text.loading, NO_COUNT);
        try
        {
            const uses = await this.api.WhereUsed(this.shownId, this.shownEntry);
            if (request === this.request)
            {
                this.ShowUses(uses);
            }
        }
        catch (error)
        {
            if (request === this.request)
            {
                const message = FillTemplate(this.text.failed, { error: error.message });
                this.ShowMessage(message, NO_COUNT);
            }
        }
    }

    ShowMessage(message, count)
    {
        this.count.textContent = count;
        this.rows.replaceChildren(El(DomTag.Div, { className: this.classes.empty, text: message }));
    }

    ShowUses(uses)
    {
        const count = FillTemplate(this.text.count, { count: uses.length });
        if (uses.length === 0)
        {
            this.ShowMessage(this.text.none, count);
            return;
        }
        this.count.textContent = count;
        this.rows.replaceChildren(...uses.map((use) => this.Row(use)));
    }

    RowTitle(use)
    {
        const words = {
            file: use.file,
            fields: use.fields.join(this.text.fieldSeparator),
        };
        return FillTemplate(this.text.rowTitle, words);
    }

    RowOptions(use)
    {
        const options = {
            className: this.classes.row,
            title: this.RowTitle(use),
        };
        if (!this.canOpen(use))
        {
            return options;
        }
        const open = () => this.onOpen(use);
        const openOnKey = (event) =>
        {
            if (event.key === OPEN_KEY)
            {
                open();
            }
        };
        return {
            ...options,
            className: `${this.classes.row} ${this.classes.link}`,
            attributes: {
                role: OPTION_ROLE,
                tabindex: FOCUSABLE,
            },
            on: {
                click: open,
                keydown: openOnKey,
            },
        };
    }

    Row(use)
    {
        return El(
            DomTag.Div,
            this.RowOptions(use),
            [
                El(DomTag.Span, { className: this.classes.kind, text: use.kind }),
                El(DomTag.Span, { className: this.classes.name, text: use.name }),
            ],
        );
    }
}
