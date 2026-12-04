// The toolbar's Select all box and batch bar, and the helpers they share.
// Split from galleryToolbar.js with no change in behaviour.
import toolbarConfig from './galleryToolbar.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { DomEvent } from './kit/dom.js';
import { FillConfigTemplate } from './kit/studioConfig.js';
import { ShownKinds, VisibleEntries } from './galleryContentKinds.js';
import { ClearSelectionOfKind, SelectAllOfKind, SelectionOf } from './gallerySelection.js';
import { node } from './galleryToolbarPickers.js';

const {
    css,
    dom,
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
    const label = node(dom.label, css.selectAllWrap);
    const box = document.createElement(dom.input);
    box.type = dom.checkbox;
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
    const text = node(dom.span);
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
    const bar = node(dom.div, css.batchBar);
    bar.id = FillConfigTemplate(idTemplates.batchBar, { gallery: galleryKey });
    bar.hidden = true;
    const count = node(dom.span);
    const hint = node(dom.span, css.muted);
    hint.textContent = StudioText(textKeys.batchHint);
    const clear = node(dom.button, css.batchButton);
    clear.type = dom.buttonType;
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
