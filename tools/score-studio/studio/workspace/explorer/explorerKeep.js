// Keeps the explorer's rows between redraws, as the Cards gallery keeps its tiles: a row is
// reused by its key while its signature is the same, and only patched; a changed or new row is
// built; rows gone are removed.
import explorer from '../config/explorerConfig.js';
import { DomTag } from '../../kit/dom.js';
import { PlaceTiles } from '../gallery/galleryTilesKeep.js';
import { El } from '../kit/el.js';

const {
    keys,
    classes,
    glyphs,
    patchSelectors,
    changedMarkText,
} = explorer;

/** The key of a row: its kind and its path or folder key. */
export function RowKey(type, id)
{
    return [type, id].join(keys.separator);
}

/** The signature of what a row builds in; a patch covers everything else. */
export function RowSignature(parts)
{
    return JSON.stringify(parts);
}

/**
 * Puts the rows of `entries` ({ key, signature, build, patch }) in the list after its head nodes:
 * a known key with the same signature keeps its row (patched), else the row is built. Returns the
 * records to pass to the next call.
 */
export function KeepRows(list, heads, records, entries)
{
    const next = new Map();
    const rows = entries.map((entry) =>
    {
        const known = records.get(entry.key);
        const isKept = known?.signature === entry.signature;
        const row = isKept
            ? known.row
            : entry.build();
        if (isKept)
        {
            entry.patch(row);
        }
        next.set(entry.key, {
            row,
            signature: entry.signature,
        });
        return row;
    });
    PlaceTiles(list, heads, rows);
    return next;
}

/** Shows a file row as active and modified, adding or removing its mark only when it differs. */
export function PatchFileRow(row, isActive, isChanged)
{
    row.classList.toggle(classes.active, isActive);
    row.classList.toggle(classes.changed, isChanged);
    const mark = row.querySelector(patchSelectors.changedMark);
    if (Boolean(mark) === isChanged)
    {
        return;
    }
    if (mark)
    {
        mark.remove();
        return;
    }
    const added = El(DomTag.Span, classes.changedMark, changedMarkText);
    const generated = row.querySelector(patchSelectors.generatedMark);
    if (generated)
    {
        generated.before(added);
        return;
    }
    row.append(added);
}

/** Shows a folder row as folded and holding changes, touching only what differs. */
export function PatchFolderRow(row, isFolded, hasChanged)
{
    const caret = row.querySelector(patchSelectors.caret);
    const glyph = isFolded
        ? glyphs.folded
        : glyphs.open;
    if (caret.textContent !== glyph)
    {
        caret.textContent = glyph;
    }
    if (row.classList.contains(classes.folderChanged) === hasChanged)
    {
        return false;
    }
    row.classList.toggle(classes.folderChanged, hasChanged);
    row.querySelectorAll(patchSelectors.folderMarks).forEach((mark) => mark.remove());
    if (hasChanged)
    {
        row.append(
            El(DomTag.Span, classes.grow),
            El(DomTag.Span, classes.folderDot),
        );
    }
    return true;
}
