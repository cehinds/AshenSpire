// Draws the box art of a deck or loadout: a card's art part or a stored image, cover-fitted in
// its box, then enlarged and moved by the art's zoom and focus. Used by every gallery view.
import viewConfig from './boxArtView.json' with { type: 'json' };
import boxArtConfig from './boxArt.json' with { type: 'json' };
import galleryViews from '../workspace/config/galleryViews.json' with { type: 'json' };
import { CardFaceStage } from '../cardGalleryTiles.js';
import { El } from '../workspace/kit/el.js';
import { FillWhenNear } from '../workspace/gallery/galleryLazy.js';
import { GatedImageUrl } from '../imageGate.js';
import {
    ArtAspect,
    BoxArtWithSize,
    FacePlacement,
    ImagePlacement,
} from './boxArtModel.js';

const {
    tags,
    classes,
    properties,
    unit,
} = viewConfig;
const { sources, keys } = boxArtConfig;
const SPACE = ' ';
const imageFallback = viewConfig.imageFallback;
const cardCrop = galleryViews.box.artCrop.card;

function percent(value)
{
    return `${value}${unit}`;
}

function setProperty(node, name, value)
{
    node.style.setProperty(name, value);
}

function setImagePlacement(node, boxArt, aspect)
{
    const placement = ImagePlacement(boxArt, aspect);
    if (!placement)
    {
        node.style.backgroundSize = imageFallback.size;
        node.style.backgroundPosition = imageFallback.position;
        return;
    }
    const size = [placement.sizeX, placement.sizeY].map(percent).join(SPACE);
    const position = [placement.positionX, placement.positionY].map(percent).join(SPACE);
    node.style.backgroundSize = size;
    node.style.backgroundPosition = position;
}

function setFacePlacement(face, boxArt, aspect)
{
    const placement = FacePlacement(cardCrop, aspect, boxArt);
    setProperty(face, properties.faceWidth, percent(placement.width));
    setProperty(face, properties.faceLeft, percent(placement.left));
    setProperty(face, properties.faceTop, percent(placement.top));
}

/** Writes the art's placement to the node BoxArtZoom made, so it moves without a redraw. */
export function PlaceBoxArt(zoomNode, boxArt, aspect)
{
    const content = zoomNode?.firstElementChild;
    if (!content || !boxArt)
    {
        return;
    }
    if (boxArt[keys.source] === sources.card)
    {
        setFacePlacement(content, boxArt, aspect);
        return;
    }
    setImagePlacement(content, boxArt, aspect);
}

function imageContent(boxArt)
{
    const image = El(tags.block, classes.image);
    image.style.backgroundImage = `url(${JSON.stringify(GatedImageUrl(boxArt[keys.asset]))})`;
    return image;
}

// An art stored without its size is drawn cover-fitted until the image says how big it is.
export function LoadNaturalSize(boxArt)
{
    return new Promise((resolve) =>
    {
        const image = new Image();
        image.onload = () => resolve(BoxArtWithSize(boxArt, image) ?? boxArt);
        image.onerror = () => resolve(boxArt);
        image.src = boxArt[keys.asset];
    });
}

function cardContent(boxArt)
{
    const face = El(tags.block, classes.face);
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
            ? cardContent(boxArt)
            : imageContent(boxArt),
    );
    PlaceBoxArt(zoomNode, boxArt, aspect);
    if (boxArt[keys.source] === sources.image && !ArtAspect(boxArt))
    {
        LoadNaturalSize(boxArt).then((sized) => PlaceBoxArt(zoomNode, sized, aspect));
    }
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
