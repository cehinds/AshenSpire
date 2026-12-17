// The pure side of section folding: which sections are folded, and the glyph each head shows.
import config from './sectionFold.json' with { type: 'json' };

const GLYPHS = config.glyphs;

/** The fold map with one section flipped; the map it was given is not changed. */
export function ToggledFold(folds, id)
{
    return {
        ...folds,
        [id]: !folds?.[id],
    };
}

/** The glyph for a section: folded or open. */
export function FoldGlyph(isFolded)
{
    return isFolded
        ? GLYPHS.folded
        : GLYPHS.open;
}
