// A tile of the Boxes view: the art on top, then an info strip with the cost and name, a muted
// line of type, class and rarity, and the effect text. Every box is one size. A card's or gear's
// art is its face, cropped to the art; the other kinds show their icon.
import gallery from '../config/galleryConfig.js';
import galleryViews from '../config/galleryViews.json' with { type: 'json' };
import { El, Highlight } from '../kit/el.js';
import { BoxInfo, DetailsOf } from './galleryInfo.js';
import { FillWhenNear } from './galleryLazy.js';
import {
    CheckBox,
    HasFace,
    ActiveBadge,
    KindBadge,
    MoreButton,
    TileShell,
} from './galleryTileParts.js';
import { FaceFor } from './galleryFaces.js';
import { BoxArtZoom } from '../../boxArt/boxArtView.js';
import boxArtConfig from '../../boxArt/boxArt.json' with { type: 'json' };
import { AttachCharacterTileFallback } from '../character/characterUiHelpers.js';

const { tags } = gallery;
const { box } = galleryViews;

function cropStyle(artBox, kind)
{
    const crop = box.artCrop[kind];
    const properties = box.cropProperties;
    artBox.style.setProperty(properties.x, String(crop.x));
    artBox.style.setProperty(properties.y, String(crop.y));
    artBox.style.setProperty(properties.w, String(crop.w));
}

// A face with a crop in config is scaled to show that part; one without fills the box.
function faceArt(artBox, entry)
{
    if (box.artCrop[entry.kind])
    {
        cropStyle(artBox, entry.kind);
    }
    else
    {
        artBox.classList.add(box.classes.fill);
    }
    artBox.append(FaceFor(entry));
}

function artBoxOf(entry)
{
    const artBox = El(tags.div, box.classes.artBox);
    if (HasFace(entry))
    {
        faceArt(artBox, entry);
        return artBox;
    }
    if (entry.boxArt)
    {
        artBox.append(BoxArtZoom(entry.boxArt, boxArtConfig.aspects.boxes));
        AttachCharacterTileFallback(artBox, entry);
        return artBox;
    }
    artBox.append(El(tags.div, box.classes.icon, box.icons[entry.kind]));
    AttachCharacterTileFallback(artBox, entry);
    return artBox;
}

function nameLine(entry, view)
{
    const line = El(tags.div, box.classes.head);
    const name = El(tags.span, box.classes.name);
    name.append(Highlight(entry.name, view.query));
    line.append(
        El(tags.span, box.classes.cost),
        name,
    );
    return line;
}

// The cost and effect line wait for the box to near the viewport; the rest shows at once.
function infoNode(entry, view)
{
    const strip = El(tags.div, box.classes.info);
    strip.append(
        nameLine(entry, view),
        El(tags.div, box.classes.details, DetailsOf(entry)),
        El(tags.div, box.classes.effect),
    );
    return strip;
}

function fillInfo(tile, entry)
{
    const info = BoxInfo(entry);
    tile.querySelector(`.${box.classes.cost}`).textContent = info.cost;
    tile.querySelector(`.${box.classes.effect}`).textContent = info.effect;
    tile.title = info.tip;
}

function activeNodes(entry)
{
    const chip = ActiveBadge(entry);
    return chip
        ? [chip]
        : [];
}

/** The Boxes view's tile of one row; see RenderTile for the view's shape. */
export function RenderBoxTile(entry, view)
{
    const tile = TileShell(entry, view, [box.classes.tile]);
    tile.title = entry.name;
    tile.append(
        artBoxOf(entry),
        KindBadge(entry),
        ...activeNodes(entry),
        CheckBox(entry, view),
        MoreButton(entry, tile),
        infoNode(entry, view),
    );
    FillWhenNear(tile, () => fillInfo(tile, entry));
    return tile;
}
