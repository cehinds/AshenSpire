// The view-size switcher in the Card preview toolbar: a select of the game's card views and a
// desktop/mobile choice. The choice is kept across redraws and applied to every preview face.
import config from './cardPreviewViewSwitcher.json' with { type: 'json' };
import previewConfig from '../config/cardPreview.json' with { type: 'json' };
import { gameBalance } from '../../../engineAdapter.js';
import { DomEvent, DomTag } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import {
    ApplyPreviewView,
    PreviewViewOptions,
} from './previewViews.js';

const choice = {
    viewId: config.defaultValue,
    device: config.defaultDevice,
};

function option(label, value)
{
    const node = El(DomTag.Option, undefined, label);
    node.value = value;
    return node;
}

function settings()
{
    return {
        cardViews: gameBalance.cardViews,
        viewId: choice.viewId,
        device: choice.device,
        defaultWidth: previewConfig.faceWidth,
        defaultMount: config.defaultMount,
    };
}

/** Puts the current choice on one preview face; the pane calls it as it draws each face. */
export function ApplyPreviewViewTo(face)
{
    ApplyPreviewView(face, settings());
}

function viewSelect(applyAll)
{
    const select = El(DomTag.Select, config.classes.view);
    select.title = config.text.viewTitle;
    select.append(option(config.text.defaultView, config.defaultValue));
    for (const row of PreviewViewOptions(gameBalance.cardViews, choice.device))
    {
        select.append(option(row.text, row.id));
    }
    select.value = choice.viewId;
    select.addEventListener(DomEvent.Change, () =>
    {
        choice.viewId = select.value;
        applyAll();
    });
    return select;
}

function deviceSelect(applyAll, onDevice)
{
    const select = El(DomTag.Select, config.classes.device);
    select.title = config.text.deviceTitle;
    for (const device of config.devices)
    {
        select.append(option(device.label, device.id));
    }
    select.value = choice.device;
    select.addEventListener(DomEvent.Change, () =>
    {
        choice.device = select.value;
        onDevice();
        applyAll();
    });
    return select;
}

/** Fills the toolbar slot; `faces()` lists the preview faces to restyle when the choice moves. */
export function MountViewSwitcher(slot, faces)
{
    const applyAll = () => faces().forEach(ApplyPreviewViewTo);
    const draw = () =>
    {
        slot.classList.add(config.classes.root);
        slot.replaceChildren(
            viewSelect(applyAll),
            deviceSelect(applyAll, draw),
        );
    };
    draw();
}
