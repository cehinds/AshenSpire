// The Art layers rows of a card: for each layer a grip to reorder it, a thumbnail that opens the
// asset list, its label and the Shown or Hidden toggle; then Reset to default layers. Plain
// element builders: the caller says what each action does (artSection.js).
import inspector from '../config/inspector.json' with { type: 'json' };
import kit from '../config/kit.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { DomEvent } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { MakeReorderable } from '../kit/reorder.js';
import { ValuePicker } from '../kit/valuePicker.js';
import { PickRowValue, RowFrame } from './choiceRows.js';
import { ExplainWhenDisabled } from './disabledFeedback.js';
import { ValueButton } from './inspectorUi.js';

const { tags, studioSections } = inspector;
const { art } = studioSections;
const SEARCH_TEXT = 'workspaceInspector.studio.art.assetSearch';
const state = { focusLayer: null };

function stepOf(event)
{
    return event.altKey
        ? art.stepKeys[event.key]
        : undefined;
}

function gripNode(row, handlers)
{
    const grip = El(
        tags.span,
        row.fixed
            ? art.gripFixedClass
            : art.gripClass,
    );
    grip.innerHTML = art.gripSvg;
    grip.title = row.gripTip;
    if (row.fixed)
    {
        return grip;
    }
    grip.tabIndex = art.gripTabIndex;
    grip.addEventListener(DomEvent.KeyDown, (event) =>
    {
        const step = stepOf(event);
        if (step === undefined)
        {
            return;
        }
        event.preventDefault();
        state.focusLayer = row.layerId;
        handlers.step(row, step);
    });
    return grip;
}

function thumbImage(row)
{
    const image = El(tags.image, art.thumbClass);
    image.alt = art.thumbAlt;
    image.style.width = `${art.thumbWidthPx}px`;
    image.style.height = `${art.thumbHeightPx}px`;
    image.style.objectFit = art.thumbFit;
    if (row.asset.thumbUrl)
    {
        image.src = row.asset.thumbUrl;
    }
    return image;
}

function assetButton(row, handlers)
{
    const open = (anchor) => ValuePicker(
        anchor,
        row.asset.choices,
        row.asset.value,
        (value) => handlers.asset(row, value),
        { placeholder: StudioText(SEARCH_TEXT) },
    );
    const button = ValueButton('', row.asset.tip, open);
    button.classList.add(art.assetClass);
    button.style.flex = art.assetButtonFlex;
    button.style.width = art.assetButtonWidth;
    button.append(thumbImage(row));
    return button;
}

function shownButton(row, handlers, cell)
{
    const open = (anchor) => PickRowValue(anchor, row, { apply: handlers.shown });
    const button = ValueButton(row.text, row.tip, open);
    if (row.locked)
    {
        ExplainWhenDisabled(button, cell, row.tip);
    }
    return button;
}

function layerNode(row, layout, handlers)
{
    const { line, cell } = RowFrame(layout, row.label, row.tip);
    if (!row.fixed)
    {
        line.classList.add(art.rowClass);
    }
    line.dataset[kit.reorder.itemKeyDataKey] = row.layerId;
    const grip = gripNode(row, handlers);
    cell.append(grip, assetButton(row, handlers), shownButton(row, handlers, cell));
    if (state.focusLayer === row.layerId)
    {
        state.focusLayer = null;
        requestAnimationFrame(() => grip.focus());
    }
    return line;
}

function resetNode(row, layout, handlers)
{
    const { line, cell } = RowFrame(layout, row.label, row.tip);
    const button = ValueButton(row.text, row.tip, () => handlers.reset(row));
    button.classList.add(art.resetClass);
    if (row.disabled)
    {
        ExplainWhenDisabled(button, cell, row.tip);
    }
    cell.append(button);
    return line;
}

/**
 * The rows of the section: one per layer, then the Reset row. layout is { columns, labelWidth };
 * handlers are { shown(row, value), asset(row, value), step(row, step), reset(row) }.
 */
export function ArtLayerNodes(rows, resetRow, layout, handlers)
{
    const layers = rows.map((row) => layerNode(row, layout, handlers));
    return [...layers, resetNode(resetRow, layout, handlers)];
}

function movedKeys(keys, from, to)
{
    const moved = [...keys];
    const [key] = moved.splice(from, 1);
    moved.splice(to, 0, key);
    return moved;
}

/** Lets the layer rows under the container be dragged by their grips; onOrder gets top-first ids. */
export function MakeArtLayersReorderable(container, onOrder)
{
    MakeReorderable(container, {
        itemSelector: art.rowSelector,
        handle: art.gripSelector,
        axis: art.axis,
        onMove: (from, to, keys) => onOrder(movedKeys(keys, from, to)),
    });
}
