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

function iconHtml(entry, wording, look)
{
    if (!look[entry.kind]?.showsGlyph)
    {
        return NONE;
    }

    return entry.kind === wording.stanceKind
        ? sigilHtml(entry.icon, wording.sigilKind, { tooltip: false })
        : esc(entry.glyph);
}

function styleAttribute(entry, wording, look)
{
    const color = look[entry.kind]?.color;

    return color
        ? FillTemplate(
            wording.chipStyle,
            { color: esc(color) },
        )
        : NONE;
}

function chipHtml(entry, look)
{
    const wording = TextChipWording();
    const shown = look ?? wording.chipLook;

    return FillTemplate(
        wording.chip,
        {
            kind: entry.kind,
            tip: tipAttribute(entry.tip, wording),
            style: styleAttribute(entry, wording, shown),
            icon: iconHtml(entry, wording, shown),
            label: esc(entry.label),
        },
    );
}

function chipOf(token, look)
{
    const entry = TextTokenEntry(token);

    return entry
        ? chipHtml(entry, look)
        : null;
}

function wordOf(token)
{
    return TextTokenEntry(token)?.label ?? null;
}

/**
 * The html with each tag or stance token drawn as a chip; other tokens stay as written.
 * @param {string} html The text.
 * @param {object} look A chipLook-shaped list that says which chips show a glyph or a colour.
 */
export function CardTextChips(html, look)
{
    return FillTemplate(html, {}, { resolve: (token) => chipOf(token, look) });
}

/** The text with each tag or stance token as its plain name, for labels and plain readers. */
export function CardTextWords(text)
{
    return FillTemplate(text, {}, { resolve: wordOf });
}
