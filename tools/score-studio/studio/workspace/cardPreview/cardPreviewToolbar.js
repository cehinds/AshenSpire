// The Card preview toolbar. It is built once for a pane and kept: each draw only brings its
// switches, zoom and card picker up to date, so nothing in it is thrown away and rebuilt.
import config from '../config/cardPreview.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import { state } from '../../studioState.js';
import { DomEvent, DomTag, InputType } from '../../kit/dom.js';
import { El } from '../kit/el.js';
import { SnapToolbar } from './snapToolbar.js';
import {
    ChooseZoom,
    CompareIsOn,
    CurrentZoomId,
    PickCard,
    SetCompare,
    SetStress,
    StressIsOn,
} from './cardPreviewSettings.js';

const { classes, text, zoom } = config;

function option(label, value)
{
    const node = El(DomTag.Option, undefined, label);
    node.value = value;
    return node;
}

function switchControl(labelKey, tipKey, onChange)
{
    const label = El(DomTag.Label, classes.stressToggle, StudioText(labelKey));
    label.title = StudioText(tipKey);
    const box = El(DomTag.Input);
    box.type = InputType.checkbox;
    box.addEventListener(DomEvent.Change, () => onChange(box.checked));
    label.prepend(box);
    return {
        label,
        box,
    };
}

function zoomControl(onChange)
{
    const picker = El(DomTag.Select, classes.zoom);
    picker.title = StudioText(text.zoomTip);
    zoom.options.forEach((entry) => picker.append(option(StudioText(entry.labelKey), entry.id)));
    picker.addEventListener(DomEvent.Change, () =>
    {
        ChooseZoom(picker.value);
        onChange();
    });
    return picker;
}

function pickerControl(onChange)
{
    const picker = El(DomTag.Select, classes.picker);
    picker.addEventListener(DomEvent.Change, () =>
    {
        if (picker.value)
        {
            PickCard(picker.value);
        }
        onChange();
    });
    return picker;
}

// The options are rewritten only when the cards on offer change.
function fillPicker(picker)
{
    const offered = state.cards.map((card) => [card.id, card.name]);
    const signature = JSON.stringify(offered);
    if (picker.dataset.offered === signature)
    {
        picker.value = String();
        return;
    }
    picker.dataset.offered = signature;
    picker.replaceChildren(
        option(StudioText(text.add), String()),
        ...offered.map(([id, name]) => option(name, id)),
    );
}

/**
 * Builds the toolbar for a pane root. `onChange` redraws the pane; the returned `Update` brings
 * the controls to the current settings and shows the card picker only when `canAdd`.
 */
export function BuildToolbar(root, onChange)
{
    const bar = El(DomTag.Div, classes.bar);
    const viewSlot = El(DomTag.Div, classes.viewSlot);
    const compare = switchControl(text.compare, text.compareTip, (on) =>
    {
        SetCompare(on);
        onChange();
    });
    const stress = switchControl(text.stress, text.stressTip, (on) =>
    {
        SetStress(on);
        onChange();
    });
    const zoomPicker = zoomControl(onChange);
    const addPicker = pickerControl(onChange);
    bar.append(viewSlot, compare.label, stress.label, SnapToolbar(root), zoomPicker, addPicker);
    return {
        bar,
        viewSlot,
        Update(canAdd)
        {
            compare.box.checked = CompareIsOn();
            stress.box.checked = StressIsOn();
            zoomPicker.value = CurrentZoomId();
            addPicker.hidden = !canAdd;
            if (canAdd)
            {
                fillPicker(addPicker);
            }
        },
    };
}
