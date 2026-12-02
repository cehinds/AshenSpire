import { SelectedCardDef, MutateSelectedCard } from './cardEdit.js';
import { RenderCardWithLayers } from './cardFace.js';
import { LayerSelection, SaveTransform, IsLayerLocked } from './designLayerState.js';
import ui from './designCanvas.json' with { type: 'json' };

const editOptions = { autoName: false, autoText: false };

function button(label, action)
{
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = label;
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
        const input = document.createElement('input');
        input.type = 'number';
        input.min = ui.limits[key][0];
        input.max = ui.limits[key][1];
        input.step = ui.step[key];
        input.value = values[key] ?? (key === 'scale' ? 1 : 0);
        input.disabled = selection.region === 'layer'
            && (!selection.active || IsLayerLocked(card.art?.layers, selection.active));
        input.addEventListener('change', () =>
        {
            if (input.checkValidity())
            {
                MutateSelectedCard(def => SaveTransform(def, selection,
                    { ...values, [key]: input.valueAsNumber }), editOptions);
            }
            else
            {
                input.reportValidity();
            }
        });
        label.append(input);
        host.append(label);
    }
    DesignGestureControls(host);
    host.append(button(ui.reset, () =>
    {
        MutateSelectedCard(def => SaveTransform(def, selection, {}), editOptions);
    }));
    return host;
}

export function WireDesignCanvas(addLayer)
{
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
    const bounds = preview.getBoundingClientRect();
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
    const move = button(ui.moveHandle, () => {});
    const rotate = button(ui.rotateHandle, () => {});
    move.addEventListener('pointerdown', event => pointerGesture(event, false));
    rotate.addEventListener('pointerdown', event => pointerGesture(event, true));
    host.append(move, rotate);
}
