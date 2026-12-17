// The linked text under the Card text box: the same words as the box, with each game term a
// link. Hover shows the term's Wording row; click opens the popover that edits it.
import cardTextLinks from '../config/cardTextLinks.json' with { type: 'json' };
import tooltip from '../config/tooltip.json' with { type: 'json' };
import {
    DomAttr,
    DomEvent,
    DomTag,
    KeyName,
} from '../../kit/dom.js';
import { CardTextWords } from '../../../engineAdapter.js';
import { El } from '../kit/el.js';
import { HasLinks, LinkSegments } from './cardTextTerms.js';
import { LinkWords } from './cardTextLinkWords.js';
import { OpenWordingPopover } from './wordingPopover.js';
import { WORDING_FORMS } from './wordingEdit.js';
import { LoadedWording, LoadWording } from './wordingAccess.js';

const {
    classes: CLASSES,
    link: LINK,
    textKeys: KEYS,
} = cardTextLinks;
const TIP_ATTR = tooltip.attributes.tip;
const ACTIVATE_KEYS = [KeyName.Enter, KeyName.Space];

function formLine(row, form)
{
    const { label } = form;
    const { text, from } = row.table.Resolved(row.id, form.column);
    if (!text)
    {
        return LinkWords(KEYS.hoverEmpty, { label });
    }
    const key = from === row.id
        ? KEYS.hoverForm
        : KEYS.hoverInherited;
    return LinkWords(key, {
        label,
        text,
        from,
    });
}

function tipText(row)
{
    const lines = [
        LinkWords(KEYS.hoverRow, { id: row.id }),
        ...WORDING_FORMS.map((form) => formLine(row, form)),
    ];
    return lines.join(LINK.tipLineSeparator);
}

// The hover card reads the attribute when it shows, so an edit only has to rewrite it here.
function refreshTips(line, table)
{
    for (const link of line.querySelectorAll(LINK.rowSelector))
    {
        const id = link.getAttribute(LINK.rowAttr);
        link.setAttribute(TIP_ATTR, tipText({
            table,
            id,
        }));
    }
}

// A Revert or reload replaces the store's wording, so the popover reads it afresh each time.
async function openEditor(link, line)
{
    const loaded = LoadedWording() ?? await LoadWording();
    if (!loaded)
    {
        return;
    }
    OpenWordingPopover(
        link,
        link.getAttribute(LINK.rowAttr),
        {
            loaded,
            onEdit: () => refreshTips(line, loaded.table),
        },
    );
}

function onKey(event, open)
{
    if (!ACTIVATE_KEYS.includes(event.key))
    {
        return;
    }
    event.preventDefault();
    open();
}

function buildLink(segment, line, loaded)
{
    const link = El(
        DomTag.Span,
        CLASSES.link,
        segment.text,
    );
    const row = {
        table: loaded.table,
        id: segment.rowId,
    };
    const open = () => openEditor(link, line);
    link.setAttribute(LINK.rowAttr, row.id);
    link.setAttribute(DomAttr.role, LINK.role);
    link.setAttribute(DomAttr.tabIndex, LINK.tabIndex);
    link.setAttribute(DomAttr.ariaLabel, LinkWords(KEYS.linkLabel, { id: row.id }));
    link.setAttribute(TIP_ATTR, tipText(row));
    link.addEventListener(DomEvent.Click, open);
    link.addEventListener(DomEvent.KeyDown, (event) => onKey(event, open));
    return link;
}

function buildLead()
{
    const lead = El(
        DomTag.Span,
        CLASSES.lead,
        LinkWords(KEYS.line),
    );
    lead.title = LinkWords(KEYS.lineTip);
    return lead;
}

function fillLine(line, text, loaded)
{
    const segments = LinkSegments(CardTextWords(text), new Set(loaded.table.Ids()));
    line.hidden = !HasLinks(segments);
    if (line.hidden)
    {
        return;
    }
    const parts = segments.map((segment) =>
    {
        return segment.rowId === null
            ? document.createTextNode(segment.text)
            : buildLink(segment, line, loaded);
    });
    line.replaceChildren(buildLead(), ...parts);
}

/** The linked-text line for a card's text; it stays hidden when no term links to a row. */
export function BuildLinkedLine(text)
{
    const line = El(DomTag.Div, CLASSES.line);
    line.hidden = true;
    const ready = LoadedWording();
    if (ready)
    {
        fillLine(line, text, ready);
        return line;
    }
    LoadWording().then((loaded) =>
    {
        if (loaded && line.isConnected)
        {
            fillLine(line, text, loaded);
        }
    });
    return line;
}
