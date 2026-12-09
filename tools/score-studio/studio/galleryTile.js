// The mockup's gallery tile: a kind chip, a name, a one-line subtitle and an art or preview area.
// The checkbox and the three-dot menu come from the shared tile kit; every gallery kind uses this.
import tileConfig from './galleryTile.json' with { type: 'json' };
import { StudioText } from '../studioText.js';
import { DecorateTile } from './kit/tileActions.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from './kit/dom.js';

const {
    classes,
    kindClasses,
    kindTextKeys,
    emptyTextKeys,
    dom,
} = tileConfig;

function withClasses(tag, classNames, text = '')
{
    const created = document.createElement(tag);
    created.classList.add(...classNames.split(dom.classSeparator));
    created.textContent = text;
    return created;
}

function kindBadge(kind)
{
    return withClasses(
        DomTag.Span,
        `${classes.badge} ${kindClasses[kind]}`,
        StudioText(kindTextKeys[kind]),
    );
}

function previewLines(kind, names)
{
    const preview = withClasses(DomTag.Div, classes.preview);
    const shown = names.length
        ? names.slice(0, tileConfig.previewLimit)
        : [StudioText(emptyTextKeys[kind])];
    for (const name of shown)
    {
        preview.append(withClasses(DomTag.Span, classes.previewLine, name));
    }
    return preview;
}

function artArea(spec)
{
    const art = withClasses(DomTag.Div, classes.art);
    art.classList.toggle(classes.artItem, Boolean(spec.itemArt));
    if (spec.artNode)
    {
        art.append(spec.artNode);
    }
    return art;
}

/** The subtitle parts joined the mockup's way: "Classless · Skill · CP 15". */
export function GalleryMetaText(parts)
{
    return parts.filter(Boolean).join(tileConfig.metaSeparator);
}

/** The name and subtitle nodes of a tile, as a fragment a card tile can redraw in place. */
export function BuildGalleryCaption(name, metaText)
{
    const caption = document.createDocumentFragment();
    const nameNode = withClasses(DomTag.Div, classes.name, name);
    nameNode.setAttribute(DomAttr.title, name);
    caption.append(
        nameNode,
        withClasses(DomTag.Div, classes.meta, metaText),
    );
    return caption;
}

function tileClassName(spec)
{
    return [
        classes.tile,
        spec.className,
    ].filter(Boolean).join(dom.classSeparator);
}

/**
 * One tile. spec: kind, id, name, metaText, plus artNode or itemArt (cards, equipment) or
 * previewNames (decks, loadouts), and optional className, captionClass, captionNodes and onOpen.
 */
export function BuildGalleryTile(spec)
{
    const tile = withClasses(DomTag.Div, tileClassName(spec));
    tile.tabIndex = tileConfig.tabIndex;
    if (spec.artNode || spec.itemArt)
    {
        tile.append(artArea(spec));
    }
    if (spec.previewNames)
    {
        tile.append(previewLines(spec.kind, spec.previewNames));
    }
    const captionClassNames = [
        classes.caption,
        spec.captionClass,
    ].filter(Boolean).join(dom.classSeparator);
    const caption = withClasses(DomTag.Div, captionClassNames);
    caption.append(spec.captionNodes || BuildGalleryCaption(spec.name, spec.metaText));
    tile.append(
        kindBadge(spec.kind),
        caption,
    );
    DecorateTile(
        tile,
        {
            kind: spec.kind,
            id: spec.id,
            name: spec.name,
        },
    );
    if (spec.onOpen)
    {
        tile.addEventListener(DomEvent.Click, spec.onOpen);
    }
    return tile;
}

/** The dashed "+ New" tile that opens a section: one button, one action. */
export function BuildNewTile(label, title, onNew)
{
    const tile = withClasses(DomTag.Div, classes.newTile);
    const stack = withClasses(DomTag.Div, classes.newStack);
    const button = withClasses(DomTag.Button, classes.newButton, label);
    button.type = InputType.button;
    button.setAttribute(DomAttr.title, title);
    button.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onNew();
    });
    stack.append(button);
    tile.append(stack);
    return tile;
}
