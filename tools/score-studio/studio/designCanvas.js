import { SelectedCardDef, MutateSelectedCard } from './cardEdit.js';
import { studioRegistries } from './studioCore.js';
import { RenderCardWithLayers } from './cardFace.js';
import { LayerSelection, SaveTransform, IsLayerLocked } from './designLayerState.js';
import { ApplyDesignDrop, ParseDesignDragPayload } from './designDrag.js';
import { ApplyDesignTrim } from './cardTrimPicker.js';
import { CardTrimCatalog } from '../../../src/ui/components/cardTrim.js';
import { Toast } from './toast.js';
import ui from './designCanvas.json' with { type: 'json' };

const editOptions = { autoName: false, autoText: false };

function button(label, action, glyph = label)
{
    const control = document.createElement(ui.tokens.button);
    control.type = ui.tokens.button;
    control.className = ui.classes.button;
    control.textContent = glyph;
    control.title = label;
    control.setAttribute(ui.tokens.ariaLabel, label);
    control.addEventListener(ui.tokens.click, action);
    return control;
}

function transformFor(card, selection)
{
    return selection.region === ui.tokens.layer
        ? card.art?.layers?.transforms?.[selection.active] || {}
        : card.art?.layout?.[selection.region] || {};
}

function regionPicker(host, card, selection)
{
    const select = document.createElement(ui.tokens.select);
    select.className = ui.classes.control;
    select.setAttribute(ui.tokens.ariaLabel, ui.target);
    for (const [value, label] of Object.entries(ui.regions))
    {
        const option = document.createElement(ui.tokens.option);
        option.value = value;
        option.textContent = label;
        select.append(option);
    }
    select.value = selection.region;
    select.addEventListener(ui.tokens.change, () =>
    {
        selection.region = select.value;
        host.replaceWith(DesignTransformControls(card));
    });
    return select;
}

function commitTransformInput(input, key)
{
    if (!input.checkValidity())
    {
        input.reportValidity();
        return;
    }
    const current = SelectedCardDef();
    const target = { ...LayerSelection(current) };
    const next = { ...transformFor(current, target), [key]: input.valueAsNumber };
    if (transformFor(current, target)[key] !== next[key])
    {
        MutateSelectedCard(def => SaveTransform(def, target, next), editOptions);
    }
}

function transformField(card, selection, key, labelText)
{
    const label = document.createElement(ui.tokens.label);
    label.textContent = labelText;
    label.title = ui.hints[key];
    const input = document.createElement(ui.tokens.input);
    input.type = ui.tokens.number;
    input.className = ui.classes.control;
    input.min = ui.limits[key][0];
    input.max = ui.limits[key][1];
    input.step = ui.step[key];
    input.value = transformFor(card, selection)[key] ?? (key === ui.tokens.scale ? 1 : 0);
    input.disabled = selection.region === ui.tokens.layer
        && (!selection.active || IsLayerLocked(card.art?.layers, selection.active));
    const commit = () => commitTransformInput(input, key);
    input.addEventListener(ui.tokens.change, commit);
    input.addEventListener(ui.tokens.blur, commit);
    input.addEventListener(ui.tokens.keydown, event =>
    {
        if (event.key === ui.tokens.Enter)
        {
            event.preventDefault();
            commit();
        }
    });
    label.append(input);
    return label;
}

export function DesignTransformControls(card)
{
    const host = document.createElement(ui.tokens.div);
    host.className = ui.classes.transforms;
    const selection = LayerSelection(card);
    host.append(regionPicker(host, card, selection));
    for (const [key, label] of Object.entries(ui.labels))
    {
        host.append(transformField(card, selection, key, label));
    }
    DesignGestureControls(host);
    host.append(button(ui.reset, () =>
    {
        MutateSelectedCard(def => SaveTransform(def, selection, {}), editOptions);
    }, ui.glyphs.reset));
    return host;
}

export function WireDesignCanvas(addLayer)
{
    document.addEventListener(ui.tokens.pointerdown, event =>
    {
        const sprite = event.target.closest?.(ui.tokens.dataArtLayer);
        if (!sprite?.closest(ui.tokens.separator + ui.preview))
        {
            return;
        }
        const card = SelectedCardDef();
        if (!card || sprite.dataset.artLayer === studioRegistries.balance.cardArt.fixedLayer
            || IsLayerLocked(card.art?.layers, sprite.dataset.artLayer))
        {
            return;
        }
        Object.assign(LayerSelection(card),
            { ids: [sprite.dataset.artLayer], active: sprite.dataset.artLayer, region: ui.tokens.layer });
        pointerGesture(event, false);
    });
    new MutationObserver(() => RefreshDesignCanvasHandles())
        .observe(document.body, { childList: true, subtree: true });
    document.addEventListener(ui.tokens.dragover, event =>
    {
        if (event.target.closest?.(ui.tokens.separator + ui.preview)
            && [...event.dataTransfer.types].includes(ui.mime))
        {
            event.preventDefault();
        }
    });
    document.addEventListener(ui.pointerDropEvent, event =>
    {
        applyDroppedComponent(event.detail, addLayer);
    });
    document.addEventListener(ui.tokens.drop, event =>
    {
        if (!event.target.closest?.(ui.tokens.separator + ui.preview))
        {
            return;
        }
        const payload = ParseDesignDragPayload(event.dataTransfer.getData(ui.mime));
        if (!payload)
        {
            return;
        }
        event.preventDefault();
        applyDroppedComponent(payload, addLayer);
    });
}

function applyDroppedComponent(payload, addLayer)
{
    const applied = ApplyDesignDrop(payload, {
        art: id => addLayer(id),
        trim: id =>
        {
            if (!SelectedCardDef() || !Object.hasOwn(CardTrimCatalog(studioRegistries), id))
            {
                return false;
            }
            ApplyDesignTrim(id);
            return true;
        },
    });
    const message = applied
        ? payload.kind === ui.dragKinds.trim ? ui.dropTrimSuccess : ui.dropArtSuccess
        : ui.dropFailed;
    Toast(message, applied ? ui.outcomes.success : ui.outcomes.error);
}

function pointerAngle(event, bounds)
{
    return Math.atan2(
        event.clientY - bounds.top - bounds.height / ui.centerDivisor,
        event.clientX - bounds.left - bounds.width / ui.centerDivisor,
    );
}

function gestureValues(gesture, event)
{
    const { initial, bounds, origin, rotate } = gesture;
    if (rotate)
    {
        return {
            ...initial,
            rotation: (initial.rotation || 0)
                + (pointerAngle(event, bounds) - pointerAngle(origin, bounds)) * ui.degreesPerRadian,
        };
    }
    return {
        ...initial,
        x: (initial.x || 0) + (event.clientX - origin.clientX) / bounds.width * ui.percent,
        y: (initial.y || 0) + (event.clientY - origin.clientY) / bounds.height * ui.percent,
    };
}

function beginGesture(event, rotate)
{
    const card = SelectedCardDef();
    const selection = card && LayerSelection(card);
    if (!selection || selection.region !== ui.tokens.layer || !selection.active
        || IsLayerLocked(card.art?.layers, selection.active))
    {
        return null;
    }
    event.preventDefault();
    const preview = document.getElementById(ui.preview);
    const sprite = [...preview.querySelectorAll(ui.tokens.dataArtLayer)]
        .find(node => node.dataset.artLayer === selection.active);
    return {
        card,
        preview,
        target: { ...selection },
        initial: { ...transformFor(card, selection) },
        bounds: (sprite?.parentElement || preview).getBoundingClientRect(),
        origin: event,
        rotate,
    };
}

function pointerGesture(event, rotate)
{
    const gesture = beginGesture(event, rotate);
    if (!gesture)
    {
        return;
    }
    let values = gesture.initial;
    const move = next =>
    {
        values = gestureValues(gesture, next);
        const copy = structuredClone(gesture.card);
        SaveTransform(copy, gesture.target, values);
        RenderCardWithLayers(copy, gesture.preview);
    };
    const end = next =>
    {
        document.removeEventListener(ui.tokens.pointermove, move);
        document.removeEventListener(ui.tokens.pointerup, end);
        document.removeEventListener(ui.tokens.pointercancel, end);
        document.removeEventListener(ui.tokens.keydown, cancel);
        if (next.type !== ui.tokens.pointercancel && next.key !== ui.tokens.Escape)
        {
            MutateSelectedCard(def => SaveTransform(def, gesture.target, values), editOptions);
        }
        else
        {
            RenderCardWithLayers(gesture.card, gesture.preview);
        }
    };
    const cancel = next =>
    {
        if (next.key === ui.tokens.Escape)
        {
            end(next);
        }
    };
    document.addEventListener(ui.tokens.pointermove, move);
    document.addEventListener(ui.tokens.pointerup, end);
    document.addEventListener(ui.tokens.pointercancel, end);
    document.addEventListener(ui.tokens.keydown, cancel);
}

export function DesignGestureControls(host)
{
    const move = button(ui.moveHandle, () => {}, ui.glyphs.move);
    const rotate = button(ui.rotateHandle, () => {}, ui.glyphs.rotate);
    move.addEventListener(ui.tokens.pointerdown, event => pointerGesture(event, false));
    rotate.addEventListener(ui.tokens.pointerdown, event => pointerGesture(event, true));
    host.append(move, rotate);
}

export function RefreshDesignCanvasHandles()
{
    const preview = document.getElementById(ui.preview);
    if (!preview || preview.querySelector(ui.tokens.separatorText + ui.classes.overlay))
    {
        return;
    }
    const card = SelectedCardDef();
    if (!card)
    {
        return;
    }
    const selection = LayerSelection(card);
    for (const sprite of preview.querySelectorAll(ui.tokens.dataArtLayer))
    {
        const locked = sprite.dataset.artLayer === studioRegistries.balance.cardArt.fixedLayer
            || IsLayerLocked(card.art?.layers, sprite.dataset.artLayer);
        sprite.style.pointerEvents = locked ? ui.tokens.none : ui.tokens.auto;
        sprite.style.touchAction = ui.tokens.none;
        sprite.style.cursor = locked ? ui.tokens.default : ui.tokens.move;
    }
    if (!selection.active || IsLayerLocked(card.art?.layers, selection.active))
    {
        return;
    }
    const sprite = [...preview.querySelectorAll(ui.tokens.dataArtLayer)]
        .find(node => node.dataset.artLayer === selection.active);
    if (!sprite)
    {
        return;
    }
    const bounds = sprite.getBoundingClientRect();
    const container = preview.getBoundingClientRect();
    const handle = button(ui.rotateHandle, () => {}, ui.glyphs.rotate);
    handle.className = ui.classes.overlay;
    handle.style.left = (bounds.right - container.left) + ui.tokens.px;
    handle.style.top = (bounds.top - container.top) + ui.tokens.px;
    handle.addEventListener(ui.tokens.pointerdown, event => pointerGesture(event, true));
    preview.append(handle);
}
