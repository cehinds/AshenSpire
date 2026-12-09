// The Adjust art modal: a live preview at box size. Drag it to move the art, use the wheel or the
// slider to zoom; Save sets the art as one undo step, Cancel leaves it as it was.
import boxArtConfig from './boxArt.json' with { type: 'json' };
import viewConfig from './boxArtView.json' with { type: 'json' };
import galleryViews from '../workspace/config/galleryViews.json' with { type: 'json' };
import { state } from '../studioState.js';
import { StudioText } from '../../studioText.js';
import { Toast } from '../toast.js';
import { recordOf } from '../tileActionShared.js';
import {
    ArtAspect,
    BoxArtOf,
    MoveFocus,
    ResolveBoxArt,
    WithView,
} from './boxArtModel.js';
import {
    BoxArtFrame,
    LoadNaturalSize,
    PlaceBoxArt,
} from './boxArtView.js';
import { SetBoxArt } from './boxArtActions.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../kit/dom.js';

const { modal } = viewConfig;
const { classes, values } = modal;
const MODAL_PLACE = 'modal';
const cardCrop = galleryViews.box.artCrop.card;
const CARD_CROP_ASPECT = cardCrop.w / (cardCrop.h * boxArtConfig.faceFraction.heightOverWidth);
const ZOOM_KEY = boxArtConfig.keys.zoom;

function say(key, tokens)
{
    return StudioText(`${boxArtConfig.textPath}.${key}`, tokens);
}

function makeSlider(initial)
{
    const slider = document.createElement(DomTag.Input);
    slider.type = InputType.range;
    slider.className = classes.slider;
    slider.min = String(boxArtConfig.zoom.min);
    slider.max = String(boxArtConfig.zoom.max);
    slider.step = String(boxArtConfig.zoom.step);
    slider.value = String(initial);
    return slider;
}

function makeButton(text, className, value)
{
    const button = document.createElement(DomTag.Button);
    button.value = value;
    button.className = className;
    button.textContent = text;
    return button;
}

function bindDrag(preview, working, place)
{
    let last = null;
    const release = () =>
    {
        last = null;
        preview.classList.remove(classes.dragging);
    };
    preview.addEventListener(DomEvent.PointerDown, (event) =>
    {
        last = {
            x: event.clientX,
            y: event.clientY,
        };
        preview.setPointerCapture?.(event.pointerId);
        preview.classList.add(classes.dragging);
    });
    preview.addEventListener(DomEvent.PointerMove, (event) =>
    {
        if (!last)
        {
            return;
        }
        const moved = {
            x: event.clientX - last.x,
            y: event.clientY - last.y,
        };
        working.art = MoveFocus(
            working.art,
            moved,
            preview.getBoundingClientRect(),
            CARD_CROP_ASPECT,
        );
        last = {
            x: event.clientX,
            y: event.clientY,
        };
        place();
    });
    preview.addEventListener(DomEvent.PointerUp, release);
    preview.addEventListener(DomEvent.PointerCancel, release);
}

function bindZoom(preview, slider, working, place)
{
    preview.addEventListener(DomEvent.Wheel, (event) =>
    {
        event.preventDefault();
        const notch = event.deltaY < 0
            ? modal.wheelStepsPerNotch
            : -modal.wheelStepsPerNotch;
        const zoom = working.art[ZOOM_KEY] + notch * boxArtConfig.zoom.step;
        working.art = WithView(working.art, { zoom });
        place();
    });
    slider.addEventListener(DomEvent.Input, () =>
    {
        working.art = WithView(working.art, { zoom: Number(slider.value) });
        place();
    });
}

// The working art lives here; every control reads and writes it, then the preview is placed.
function bindControls({ preview, zoomNode, slider, working })
{
    const place = () =>
    {
        PlaceBoxArt(zoomNode, working.art, boxArtConfig.aspects[MODAL_PLACE]);
        slider.value = String(working.art[ZOOM_KEY]);
    };
    bindDrag(preview, working, place);
    bindZoom(preview, slider, working, place);
}

function buildBody(working)
{
    const preview = BoxArtFrame(working.art, MODAL_PLACE);
    preview.setAttribute(DomAttr.ariaLabel, say('modal.previewLabel'));
    const zoomNode = preview.firstElementChild;
    const slider = makeSlider(working.art[ZOOM_KEY]);
    const row = document.createElement(DomTag.Label);
    row.className = classes.row;
    row.append(
        say('modal.zoomLabel'),
        slider,
    );
    bindControls({
        preview,
        zoomNode,
        slider,
        working,
    });
    return {
        preview,
        row,
    };
}

function buildForm(name, parts)
{
    const form = document.createElement(DomTag.Form);
    form.method = values.formMethod;
    const heading = document.createElement(DomTag.Heading3);
    heading.textContent = say('modal.heading', { name });
    const note = document.createElement(DomTag.Paragraph);
    note.className = classes.note;
    note.textContent = say('modal.hint');
    const actions = document.createElement(DomTag.Div);
    actions.className = classes.actions;
    actions.append(
        makeButton(say('modal.cancel'), classes.button, values.cancel),
        makeButton(say('modal.save'), classes.primary, values.save),
    );
    form.append(
        heading,
        parts.preview,
        parts.row,
        note,
        actions,
    );
    return form;
}

/** Opens the modal for a deck or loadout tile; Save sets the adjusted art. */
export async function OpenAdjustArtModal({ kind, id })
{
    const record = recordOf(kind, id);
    const art = ResolveBoxArt(BoxArtOf(record), state.cards);
    if (!art)
    {
        Toast(say('toast.noArt', { name: record?.name ?? id }));
        return;
    }
    const isUnsized = art[boxArtConfig.keys.source] === boxArtConfig.sources.image
        && !ArtAspect(art);
    const working = {
        art: isUnsized
            ? await LoadNaturalSize(art)
            : art,
    };
    const dialog = document.createElement(DomTag.Dialog);
    dialog.className = classes.dialog;
    dialog.append(buildForm(record.name, buildBody(working)));
    dialog.addEventListener(DomEvent.Close, () =>
    {
        const saved = dialog.returnValue === values.save;
        dialog.remove();
        if (saved)
        {
            SetBoxArt({ kind, id }, working.art);
        }
    });
    document.body.append(dialog);
    dialog.showModal();
}
