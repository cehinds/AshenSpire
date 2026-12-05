// Draws the box art of a deck or loadout: a card's art part or a stored image, cover-fitted in
// its box, then enlarged and moved by the art's zoom and focus. Used by every gallery view.
import viewConfig from './boxArtView.json' with { type: 'json' };
import boxArtConfig from './boxArt.json' with { type: 'json' };
import galleryViews from '../workspace/config/galleryViews.json' with { type: 'json' };
import { CardFaceStage } from '../cardGalleryTiles.js';
import { El } from '../workspace/kit/el.js';
import { FillWhenNear } from '../workspace/gallery/galleryLazy.js';
import {
    CropPlacement,
    FacePlacement,
} from './boxArtModel.js';

const {
    tags,
    classes,
    properties,
    unit,
} = viewConfig;
const { sources, keys } = boxArtConfig;
const cardCrop = galleryViews.box.artCrop.card;

function percent(value)
{
    return `${value}${unit}`;
}

function setProperty(node, name, value)
{
    node.style.setProperty(name, value);
}

/** Writes the art's zoom and focus to the zoom node, so the art moves without a redraw. */
export function PlaceBoxArt(zoomNode, boxArt)
{
    const placement = CropPlacement(boxArt);
    setProperty(zoomNode, properties.zoom, String(placement.scale));
    setProperty(zoomNode, properties.shiftX, percent(placement.shiftX));
    setProperty(zoomNode, properties.shiftY, percent(placement.shiftY));
}

function imageContent(boxArt)
{
    const image = El(tags.block, classes.image);
    image.style.backgroundImage = `url(${JSON.stringify(boxArt[keys.asset])})`;
    return image;
}

function cardContent(boxArt, aspect)
{
    const face = El(tags.block, classes.face);
    const placement = FacePlacement(cardCrop, aspect);
    setProperty(face, properties.faceWidth, percent(placement.width));
    setProperty(face, properties.faceLeft, percent(placement.left));
    setProperty(face, properties.faceTop, percent(placement.top));
    FillWhenNear(face, () =>
    {
        face.append(CardFaceStage(boxArt.card));
    });
    return face;
}

/**
 * The node that holds the art inside a box: put it in any box that clips and is positioned.
 * boxArt: a resolved art (a card art carries its card). aspect: the box's height over width.
 */
export function BoxArtZoom(boxArt, aspect)
{
    const zoomNode = El(tags.block, classes.zoom);
    zoomNode.append(
        boxArt[keys.source] === sources.card
            ? cardContent(boxArt, aspect)
            : imageContent(boxArt),
    );
    PlaceBoxArt(zoomNode, boxArt);
    return zoomNode;
}

/** A box of its own for the art, shaped for the place it shows in (cards, thumb, modal). */
export function BoxArtFrame(boxArt, place)
{
    const frame = El(
        tags.block,
        `${classes.frame} ${classes.place[place]}`,
    );
    frame.append(BoxArtZoom(boxArt, boxArtConfig.aspects[place]));
    return frame;
}
