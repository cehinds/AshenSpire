// How a label's key and name are read from its element: each part of a rule in labelRules.json
// names one of these readers. A reader returns text, or an empty string when it has none.
import rules from '../../config/labelRules.json' with { type: 'json' };

const { scan } = rules;
const BLANKS = /\s+/g;
const SINGLE_SPACE = ' ';

function tidy(text, limit = scan.nameMaxChars)
{
    const flat = (text ?? '').replace(BLANKS, SINGLE_SPACE).trim();
    return flat.length > limit
        ? flat.slice(0, limit)
        : flat;
}

// The element's own words: a check glyph, a shortcut hint or a remove button inside it are
// decoration that changes while the element stays the same, so they are left out.
function ownText(node)
{
    const copy = node.cloneNode(true);
    copy.querySelectorAll(scan.decorationSelector).forEach((extra) => extra.remove());
    return copy.textContent;
}

function nearestOwnerKey(node, context)
{
    for (let at = node.parentElement; at; at = at.parentElement)
    {
        const key = context.keyOf.get(at);
        if (key)
        {
            return key;
        }
    }
    return '';
}

const READERS = {
    literal: (node, part) => part.value,
    attribute: (node, part) => tidy(node.getAttribute(part.name)),
    dataset: (node, part) => tidy(node.dataset[part.name]),
    id: (node) => node.id,
    idOrClass: (node) => node.id || node.classList[0] || '',
    text: (node, part, context) => tidy(ownText(node), context.textLimit),
    title: (node) => tidy(node.title),
    child: (node, part, context) => tidy(
        node.querySelector(part.selector)?.textContent,
        context.textLimit,
    ),
    ownerKey: (node, part, context) => nearestOwnerKey(node, context),
    openMenuAnchor: (node, part, context) => tidy(context.openMenuAnchor()?.textContent),
};

function readPart(node, part, context, textLimit = scan.nameMaxChars)
{
    const reader = READERS[part.from];
    return reader
        ? reader(node, part, {
            ...context,
            textLimit,
        })
        : '';
}

/** The key from all its parts joined, or '' when any part is empty. Text is never cut short. */
export function ReadKey(node, parts, context)
{
    const texts = parts.map((part) => readPart(node, part, context, Infinity));
    return texts.every(Boolean)
        ? texts.join(rules.keys.partSeparator)
        : '';
}

/** The first non-empty name of a rule's name parts, or '' . */
export function ReadName(node, parts, context)
{
    for (const part of parts)
    {
        const text = readPart(node, part, context);
        if (text)
        {
            return text;
        }
    }
    return '';
}
