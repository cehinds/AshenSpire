// The toolbar's Select all box and batch bar, and the helpers they share.
// Split from galleryToolbar.js with no change in behaviour.
import toolbarConfig from './galleryToolbarConfig.js';
import { StudioText } from '../studioText.js';
import {
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';
import { FillConfigTemplate } from './kit/studioConfig.js';
import { ShownKinds, VisibleEntries } from './galleryContentKinds.js';
import { ClearSelectionOfKind, SelectAllOfKind, SelectionOf } from './gallerySelection.js';
import { node } from './galleryToolbarPickers.js';

const {
    css,
    textKeys,
    idTemplates,
} = toolbarConfig;

export function visibleEntries(galleryKey)
{
    return VisibleEntries(galleryKey);
}

export function idsByKind(entries)
{
    const byKind = new Map();
    for (const entry of entries)
    {
        byKind.set(entry.kind, [...(byKind.get(entry.kind) || []), entry.id]);
    }
    return byKind;
}

export function clearShownSelection(galleryKey)
{
    for (const kind of ShownKinds(galleryKey))
    {
        ClearSelectionOfKind(kind);
    }
}

export function pickedCount(galleryKey)
{
    return ShownKinds(galleryKey)
        .reduce((sum, kind) => sum + SelectionOf(kind).count(), 0);
}

export function buildSelectAll(galleryKey)
{
    const label = node(DomTag.Label, css.selectAllWrap);
    const box = document.createElement(DomTag.Input);
    box.type = InputType.checkbox;
    box.id = FillConfigTemplate(idTemplates.selectAll, { gallery: galleryKey });
    box.addEventListener(DomEvent.Change, () =>
    {
        if (!box.checked)
        {
            clearShownSelection(galleryKey);
            return;
        }
        for (const [kind, ids] of idsByKind(visibleEntries(galleryKey)))
        {
            SelectAllOfKind(kind, ids);
        }
    });
    const text = node(DomTag.Span);
    text.textContent = StudioText(textKeys.selectAll);
    label.append(
        box,
        text,
    );
    return {
        label,
        box,
    };
}

export function buildBatchBar(galleryKey)
{
    const bar = node(DomTag.Div, css.batchBar);
    bar.id = FillConfigTemplate(idTemplates.batchBar, { gallery: galleryKey });
    bar.hidden = true;
    const count = node(DomTag.Span);
    const hint = node(DomTag.Span, css.muted);
    hint.textContent = StudioText(textKeys.batchHint);
    const clear = node(DomTag.Button, css.batchButton);
    clear.type = InputType.button;
    clear.textContent = StudioText(textKeys.batchClear);
    clear.addEventListener(
        DomEvent.Click,
        () => clearShownSelection(galleryKey),
    );
    bar.append(
        count,
        hint,
        clear,
    );
    return {
        bar,
        count,
    };
}
