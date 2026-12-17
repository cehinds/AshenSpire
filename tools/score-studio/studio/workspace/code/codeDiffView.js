// Renders changed-line background bands in the Code editor and the toggleable unified diff view.
import config from './codeDiffView.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { El } from '../kit/el.js';
import { DiffChangeKind, DiffHunkKind, DiffPrefixes } from './codeDiff.js';
import { LineHeightAt, LineTopOffset } from './codeWrap.js';
import { DomTag } from '../../kit/dom.js';

const { classes, textKeys, zero, one, unitPx } = config;

function lineKindClass(kind)
{
    if (kind === DiffHunkKind.add)
    {
        return classes.diffAdd;
    }
    if (kind === DiffHunkKind.del)
    {
        return classes.diffDel;
    }
    return classes.diffContext;
}

function buildDiffRow(entry)
{
    const row = El(DomTag.Div, classes.diffRow);
    row.classList.add(lineKindClass(entry.kind));
    row.append(
        El(DomTag.Span, classes.diffNum, entry.oldLine === null ? '' : String(entry.oldLine)),
        El(DomTag.Span, classes.diffNum, entry.newLine === null ? '' : String(entry.newLine)),
        El(DomTag.Span, classes.diffSign, DiffPrefixes[entry.kind] ?? ''),
        El(DomTag.Span, classes.diffText, entry.text),
    );
    return row;
}

function buildHunkElement(hunk)
{
    const box = El(DomTag.Div, classes.diffHunk);
    box.append(El(DomTag.Div, classes.diffHeader, hunk.header));
    hunk.lines.forEach((entry) => box.append(buildDiffRow(entry)));
    return box;
}

/** Builds the unified diff panel for `diff` (output of ComputeLineDiff). */
export function BuildUnifiedDiffView(diff)
{
    const panel = El(DomTag.Div, classes.diffView);
    if (!diff?.hasChanges)
    {
        panel.append(El(DomTag.Div, classes.diffEmpty, StudioText(textKeys.empty)));
        return panel;
    }
    diff.hunks.forEach((hunk) => panel.append(buildHunkElement(hunk)));
    return panel;
}

/** Creates the empty overlay container that holds changed-line highlight bands in edit mode. */
export function BuildDiffBandsLayer()
{
    return El(DomTag.Div, classes.bands);
}

/** Positions changed-line background tints aligned to the textarea's line metrics and scroll. */
export function PaintDiffBands(layer, diff, metrics)
{
    if (!layer)
    {
        return;
    }
    if (!diff?.hasChanges || !diff.changedLines?.size)
    {
        layer.replaceChildren();
        return;
    }
    const { paddingTop, scrollTop, viewportHeight } = metrics;
    const nodes = [];
    for (const [lineNumber, kind] of diff.changedLines.entries())
    {
        const lineHeight = LineHeightAt(metrics, lineNumber);
        const top = paddingTop + LineTopOffset(metrics, lineNumber) - scrollTop;
        if (top + lineHeight < zero || (viewportHeight > zero && top > viewportHeight))
        {
            continue;
        }
        const tone = kind === DiffChangeKind.added ? classes.bandAdded : classes.bandModified;
        const band = El(DomTag.Div, classes.band);
        band.classList.add(tone);
        band.style.top = `${top}${unitPx}`;
        band.style.height = `${lineHeight}${unitPx}`;
        nodes.push(band);
    }
    layer.replaceChildren(...nodes);
}

export const DiffViewTextKeys = textKeys;
