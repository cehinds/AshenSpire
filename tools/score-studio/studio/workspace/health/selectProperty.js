import author from '../authoring.json' with { type: 'json' };

/**
 * Focus a top-level JSON property without matching a similarly named nested value.
 * @param {HTMLTextAreaElement} area JSON display.
 * @param {string} property Property to reveal, if known.
 * @param {number} indent JSON indentation width.
 */
export function SelectProperty(
    area,
    property,
    indent = author.indent,
)
{
    area.focus();
    const prefix = author.line + author.space.repeat(indent);
    const field = JSON.stringify(property);
    const position = property
        ? area.value.indexOf(prefix + field)
        : -1;
    if (position >= 0)
    {
        const start = position + prefix.length;
        area.setSelectionRange?.(start, start + field.length);
    }
    area.scrollIntoView?.();
}
