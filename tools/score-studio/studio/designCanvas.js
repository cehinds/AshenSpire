import { SelectedCardDef, MutateSelectedCard } from './cardEdit.js';
import { studioRegistries } from './studioCore.js';
import { RenderCardWithLayers } from './cardFace.js';
import { LayerSelection, SaveTransform, IsLayerLocked } from './designLayerState.js';
import ui from './designCanvas.json' with { type: 'json' };

const editOptions = { autoName: false, autoText: false };

function button(label, action, glyph = label)
{
    const control = document.createElement('button');
    control.type = 'button';
    control.className = ui.classes.button;
    control.textContent = glyph;
    control.title = label;
    control.setAttribute('aria-label', label);
    control.addEventListener('click', action);
    return control;
}

function transformFor(card, selection)
{
    return selection.region === 'layer'
        ? card.art?.layers?.transforms?.[selection.active] || {}
        : card.art?.layout?.[selection.region] || {};
}

export function DesignTransformControls(card)
{
    const host = document.createElement('div');
    host.className = ui.classes.transforms;
    const selection = LayerSelection(card);
    const select = document.createElement('select');
    select.className = ui.classes.control;
    select.setAttribute('aria-label', ui.target);
    for (const [value, label] of Object.entries(ui.regions))
    {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        select.append(option);
    }
    select.value = selection.region;
    select.addEventListener('change', () =>
    {
        selection.region = select.value;
        host.replaceWith(DesignTransformControls(card));
    });
    host.append(select);
    const values = transformFor(card, selection);
    for (const [key, labelText] of Object.entries(ui.labels))
    {
        const label = document.createElement('label');
        label.textContent = labelText;
        label.title = ui.hints[key];
        const input = document.createElement('input');
        input.type = 'number';
        input.className = ui.classes.control;
        input.min = ui.limits[key][0];
        input.max = ui.limits[key][1];
        input.step = ui.step[key];
        input.value = values[key] ?? (key === 'scale' ? 1 : 0);
        input.disabled = selection.region === 'layer'
            && (!selection.active || IsLayerLocked(card.art?.layers, selection.active));
        const commit = () =>
        {
            if (!input.checkValidity())
            {
                input.reportValidity();
                return;
            }
            const current = SelectedCardDef();
            const target = { ...LayerSelection(current) };
            const next = { ...transformFor(current, target), [key]: input.valueAsNumber };
            if (transformFor(current, target)[key] === next[key])
            {
                return;
            }
            MutateSelectedCard(def => SaveTransform(def, target, next), editOptions);
        };
        input.addEventListener('change', commit);
        input.addEventListener('blur', commit);
        input.addEventListener('keydown', event =>
        {
            if (event.key === 'Enter')
            {
                event.preventDefault();
                commit();
            }
        });
        label.append(input);
        host.append(label);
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
    document.addEventListener('pointerdown', event =>
    {
        const sprite = event.target.closest?.('[data-art-layer]');
        if (!sprite?.closest('#' + ui.preview))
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
            { ids: [sprite.dataset.artLayer], active: sprite.dataset.artLayer, region: 'layer' });
        pointerGesture(event, false);
    });
    new MutationObserver(() => RefreshDesignCanvasHandles())
        .observe(document.body, { childList: true, subtree: true });
    document.addEventListener('dragover', event =>
    {
        if (event.target.closest?.('#' + ui.preview)
            && [...event.dataTransfer.types].includes(ui.mime))
        {
            event.preventDefault();
        }
    });
    document.addEventListener('drop', event =>
    {
        if (!event.target.closest?.('#' + ui.preview))
        {
            return;
        }
        const asset = event.dataTransfer.getData(ui.mime);
        if (asset)
        {
            event.preventDefault();
            addLayer(asset);
        }
    });
}

function pointerGesture(event, rotate)
{
    const card = SelectedCardDef();
    const selection = card && LayerSelection(card);
    if (!selection || selection.region !== 'layer' || !selection.active
        || IsLayerLocked(card.art?.layers, selection.active))
    {
        return;
    }
    event.preventDefault();
    const preview = document.getElementById(ui.preview);
    const sprite = [...preview.querySelectorAll('[data-art-layer]')]
        .find(node => node.dataset.artLayer === selection.active);
    const bounds = (sprite?.parentElement || preview).getBoundingClientRect();
    const initial = { ...transformFor(card, selection) };
    const target = { ...selection };
    const startAngle = Math.atan2(event.clientY - bounds.top - bounds.height / 2,
        event.clientX - bounds.left - bounds.width / 2);
    let values = initial;
    const move = next =>
    {
        const angle = Math.atan2(next.clientY - bounds.top - bounds.height / 2,
            next.clientX - bounds.left - bounds.width / 2);
        values = rotate
            ? { ...initial, rotation: (initial.rotation || 0)
                + (angle - startAngle) * ui.degreesPerRadian }
            : { ...initial, x: (initial.x || 0)
                + (next.clientX - event.clientX) / bounds.width * ui.percent,
                y: (initial.y || 0)
                + (next.clientY - event.clientY) / bounds.height * ui.percent };
        const copy = structuredClone(card);
        SaveTransform(copy, target, values);
        RenderCardWithLayers(copy, preview);
    };
    const end = next =>
    {
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', end);
        document.removeEventListener('pointercancel', end);
        document.removeEventListener('keydown', cancel);
        if (next.type !== 'pointercancel' && next.key !== 'Escape')
        {
            MutateSelectedCard(def => SaveTransform(def, target, values), editOptions);
        }
        else
        {
            RenderCardWithLayers(card, preview);
        }
    };
    const cancel = next =>
    {
        if (next.key === 'Escape')
        {
            end(next);
        }
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
    document.addEventListener('keydown', cancel);
}

export function DesignGestureControls(host)
{
    const move = button(ui.moveHandle, () => {}, ui.glyphs.move);
    const rotate = button(ui.rotateHandle, () => {}, ui.glyphs.rotate);
    move.addEventListener('pointerdown', event => pointerGesture(event, false));
    rotate.addEventListener('pointerdown', event => pointerGesture(event, true));
    host.append(move, rotate);
}

export function RefreshDesignCanvasHandles()
{
    const preview = document.getElementById(ui.preview);
    if (!preview || preview.querySelector('.' + ui.classes.overlay))
    {
        return;
    }
    const card = SelectedCardDef();
    if (!card)
    {
        return;
    }
    const selection = LayerSelection(card);
    for (const sprite of preview.querySelectorAll('[data-art-layer]'))
    {
        const locked = sprite.dataset.artLayer === studioRegistries.balance.cardArt.fixedLayer
            || IsLayerLocked(card.art?.layers, sprite.dataset.artLayer);
        sprite.style.pointerEvents = locked ? 'none' : 'auto';
        sprite.style.touchAction = 'none';
        sprite.style.cursor = locked ? 'default' : 'move';
    }
    if (!selection.active || IsLayerLocked(card.art?.layers, selection.active))
    {
        return;
    }
    const sprite = [...preview.querySelectorAll('[data-art-layer]')]
        .find(node => node.dataset.artLayer === selection.active);
    if (!sprite)
    {
        return;
    }
    const bounds = sprite.getBoundingClientRect();
    const container = preview.getBoundingClientRect();
    const handle = button(ui.rotateHandle, () => {}, ui.glyphs.rotate);
    handle.className = ui.classes.overlay;
    handle.style.left = (bounds.right - container.left) + 'px';
    handle.style.top = (bounds.top - container.top) + 'px';
    handle.addEventListener('pointerdown', event => pointerGesture(event, true));
    preview.append(handle);
}
