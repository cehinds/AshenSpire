// A string-list field marked `kind: tags` is drawn as tag chips. The control itself needs Studio's
// pickers, so the host registers it; without one the list renderer draws its plain rows.
import words from './tagChipsField.json' with { type: 'json' };

let control = null;

/** True for a list field that asks for tag chips. */
export function IsTagsField(field)
{
    return field.kind === words.kind;
}

/** Registers `draw(items, change)`, which returns the chips control. */
export function RegisterTagChips(draw)
{
    control = draw;
}

/** The chips control for the items, or null when the host registered none. */
export function TagChipsControl(items, change)
{
    return control?.(items, change) ?? null;
}
