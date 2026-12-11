// Draws the tag and stance tokens in card text ({chain}, {attack}) as chips: the name, the tag's
// glyph or the stance's mark, and the description as the hover tip.
import { FillTemplate } from '../../model/textTemplate.js';
import { TextChipWording, TextTokenEntry } from '../../model/cardTextTokens.js';
import { sigilHtml } from './combatSigilView.js';
import { esc } from './tooltip.js';

const NONE = '';

// A space written as an entity cannot be mistaken for a sentence break in the face's clause split.
function tipAttribute(tip, wording)
{
    return tip
        ? FillTemplate(
            wording.chipTip,
            { tip: esc(tip).replaceAll(wording.tipSpaceFrom, wording.tipSpace) },
        )
        : NONE;
}

function iconHtml(entry, wording)
{
    if (!wording.chipLook[entry.kind]?.showsGlyph)
    {
        return NONE;
    }

    return entry.kind === wording.stanceKind
        ? sigilHtml(entry.icon, wording.sigilKind, { tooltip: false })
        : esc(entry.glyph);
}

function styleAttribute(entry, wording)
{
    const color = wording.chipLook[entry.kind]?.color;

    return color
        ? FillTemplate(
            wording.chipStyle,
            { color: esc(color) },
        )
        : NONE;
}

function chipHtml(entry)
{
    const wording = TextChipWording();

    return FillTemplate(
        wording.chip,
        {
            kind: entry.kind,
            tip: tipAttribute(entry.tip, wording),
            style: styleAttribute(entry, wording),
            icon: iconHtml(entry, wording),
            label: esc(entry.label),
        },
    );
}

function chipOf(token)
{
    const entry = TextTokenEntry(token);

    return entry
        ? chipHtml(entry)
        : null;
}

function wordOf(token)
{
    return TextTokenEntry(token)?.label ?? null;
}

/** The html with each tag or stance token drawn as a chip; other tokens stay as written. */
export function CardTextChips(html)
{
    return FillTemplate(html, {}, { resolve: chipOf });
}

/** The text with each tag or stance token as its plain name, for labels and plain readers. */
export function CardTextWords(text)
{
    return FillTemplate(text, {}, { resolve: wordOf });
}
