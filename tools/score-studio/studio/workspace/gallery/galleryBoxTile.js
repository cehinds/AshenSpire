// A tile of the Boxes view: the art on top, then an info strip with the cost and name, a muted
// line of type, class and rarity, and the effect text. Every box is one size. A card's or gear's
// art is its face, cropped to the art; the other kinds show their icon.
import gallery from '../config/gallery.json' with { type: 'json' };
import galleryViews from '../config/galleryViews.json' with { type: 'json' };
import { El, Highlight } from '../kit/el.js';
import { BoxInfo } from './galleryInfo.js';
import {
    CheckBox,
    HasFace,
    KindBadge,
    MoreButton,
    TileShell,
} from './galleryTileParts.js';
import { FaceFor } from './galleryFaces.js';

const { tags } = gallery;
const { box } = galleryViews;
const BOX_CLASS = 'box-tile';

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
    artBox.append(El(tags.div, box.classes.icon, box.icons[entry.kind]));
    return artBox;
}

function nameLine(info, view)
{
    const line = El(tags.div, box.classes.head);
    if (info.cost)
    {
        line.append(El(tags.span, box.classes.cost, info.cost));
    }
    const name = El(tags.span, box.classes.name);
    name.append(Highlight(info.name, view.query));
    line.append(name);
    return line;
}

function infoNode(info, view)
{
    const strip = El(tags.div, box.classes.info);
    strip.append(
        nameLine(info, view),
        El(tags.div, box.classes.details, info.details),
        El(tags.div, box.classes.effect, info.effect),
    );
    return strip;
}

/** The Boxes view's tile of one row; see RenderTile for the view's shape. */
export function RenderBoxTile(entry, view)
{
    const tile = TileShell(entry, view, [BOX_CLASS]);
    const info = BoxInfo(entry);
    tile.title = info.tip;
    tile.append(
        artBoxOf(entry),
        KindBadge(entry),
        CheckBox(entry, view),
        MoreButton(entry, tile),
        infoNode(info, view),
    );
    return tile;
}
