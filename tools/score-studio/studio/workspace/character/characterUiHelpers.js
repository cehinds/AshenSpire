// Shared UI primitives for the Character Inspector: collapsible sections, searchable dropdowns,
// image file dropzones, sprite preview modal, and direct Code tab navigation.
import config from './characterConfig.json' with { type: 'json' };
import textKeys from './characterTextKeys.json' with { type: 'json' };
import classesData from '../../../../../games/ashenspire/content/classes.json' with { type: 'json' };
import { StudioText } from '../../../studioText.js';
import {
    DomAttr,
    DomEvent,
    DomTag,
    InputType,
} from '../../kit/dom.js';
import { CreateSearchableDropdown } from '../../kit/searchableDropdown.js';
import { El } from '../kit/el.js';
import { CustomModal } from '../kit/modal.js';

const {
    numbers: ciNums,
    flags: ciFlags,
    attributes,
    dragMime,
    dragActiveBodyClasses,
    fallbackAvatar,
    classes,
    glyphs,
    endpoints,
    http,
    separators,
    strings,
} = config;
const collapsedSections = new Set();
const classById = new Map((classesData ?? []).map((row) => [row.id, row]));

/** Opens a section by id (so sticky jump-nav always reveals its body). */
export function OpenSection(sectionId)
{
    collapsedSections.delete(sectionId);
}

/** Expands or collapses every given section id at once. */
export function SetAllSectionsCollapsed(sectionIds, collapsed)
{
    for (const id of sectionIds)
    {
        if (collapsed)
        {
            collapsedSections.add(id);
        }
        else
        {
            collapsedSections.delete(id);
        }
    }
}

/** Looks up a localized Character Inspector string by sub-key. */
export function TextOf(subKey, tokens)
{
    const full = [config.textPrefix, subKey].join(separators.dot);
    return StudioText(full, tokens);
}

/** Creates a button element with type="button", class, label, and click handler. */
export function ActionButton(
    label,
    className,
    onClick,
    title = strings.empty,
)
{
    const btn = El(DomTag.Button, className, label);
    btn.type = InputType.button;
    if (title)
    {
        btn.title = title;
    }
    btn.addEventListener(DomEvent.Click, (event) =>
    {
        event.stopPropagation();
        onClick(event);
    });
    return btn;
}

/** Builds a collapsible accordion section whose open/closed state persists across redraws. */
export function SectionCard(
    sectionId,
    title,
    metaText,
    bodyNodes,
)
{
    const isOpen = !collapsedSections.has(sectionId);
    const section = El(DomTag.Section, classes.section);
    section.dataset[attributes.sectionData] = sectionId;
    section.classList.toggle(classes.sectionOpen, isOpen);
    const chevron = El(
        DomTag.Span,
        classes.sectionChevron,
        isOpen
            ? glyphs.open
            : glyphs.closed,
    );
    const head = El(DomTag.Button, classes.sectionHead);
    head.type = InputType.button;
    head.setAttribute(DomAttr.ariaExpanded, String(isOpen));
    head.append(chevron, El(DomTag.Span, classes.sectionTitle, title));
    if (metaText)
    {
        head.append(El(DomTag.Span, classes.sectionMeta, metaText));
    }
    const body = El(DomTag.Div, classes.sectionBody);
    body.hidden = !isOpen;
    body.append(...bodyNodes);
    head.addEventListener(DomEvent.Click, () =>
    {
        const nextOpen = collapsedSections.has(sectionId);
        if (nextOpen)
        {
            collapsedSections.delete(sectionId);
        }
        else
        {
            collapsedSections.add(sectionId);
        }
        section.classList.toggle(classes.sectionOpen, nextOpen);
        head.setAttribute(DomAttr.ariaExpanded, String(nextOpen));
        chevron.textContent = nextOpen
            ? glyphs.open
            : glyphs.closed;
        body.hidden = !nextOpen;
    });
    section.append(head, body);
    return section;
}

/** Ensures a collapsible Character Inspector section is expanded both in memory and live DOM. */
export function ExpandSection(sectionId, sectionEl)
{
    collapsedSections.delete(sectionId);
    if (!sectionEl)
    {
        return;
    }
    sectionEl.classList.add(classes.sectionOpen);
    const head = sectionEl.firstElementChild;
    const body = sectionEl.lastElementChild;
    if (head)
    {
        head.setAttribute(DomAttr.ariaExpanded, String(ciFlags.yes));
        if (head.firstElementChild)
        {
            head.firstElementChild.textContent = glyphs.open;
        }
    }
    if (body)
    {
        body.hidden = ciFlags.no;
    }
}

/** Mounts Studio's reusable single-select CreateSearchableDropdown in a container element. */
export function SearchablePicker({
    placeholder,
    items,
    value,
    onPick,
    ariaLabel,
})
{
    const host = El(DomTag.Div, strings.empty);
    const api = CreateSearchableDropdown({
        doc: document,
        items,
        initialIds: value
            ? [value]
            : [],
        config: {
            behavior: {
                multiSelect: ciFlags.no,
                showSelectAll: ciFlags.no,
                closeOnSelect: ciFlags.yes,
            },
        },
        texts: {
            searchPlaceholder: placeholder,
            placeholder,
            ariaLabel: ariaLabel || placeholder,
            emptyText: placeholder,
        },
        onSelectionChange: (ids) =>
        {
            const picked = ids[ciNums.zero] ?? strings.empty;
            onPick(picked);
        },
    });
    host.append(api.node);
    return host;
}

/** Reads an uploaded or dropped File object into a base64 data URL. */
export function ReadImageFileAsDataUrl(file)
{
    return new Promise((resolve, reject) =>
    {
        const reader = new FileReader();
        reader.addEventListener(
            DomEvent.Load,
            () => resolve(String(reader.result || strings.empty)),
        );
        reader.addEventListener(DomEvent.Error, () => reject(reader.error));
        reader.readAsDataURL(file);
    });
}

/** Uploads a dropped image data URL to assets-display/custom-characters when Studio is writable. */
export async function UploadCharacterArtAsset(characterId, slot, dataUrl)
{
    if (typeof fetch !== 'function' || !dataUrl)
    {
        return null;
    }
    try
    {
        const res = await fetch(endpoints.artUpload, {
            method: http.post,
            headers: { [http.contentTypeHeader]: http.jsonMime },
            body: JSON.stringify({ characterId, slot, dataUrl }),
        });
        const payload = await res.json();
        return payload?.ok && payload.path
            ? payload.path
            : null;
    }
    catch
    {
        return null;
    }
}

function isImageFile(file)
{
    return Boolean(file && (!file.type || file.type.startsWith(strings.imagePrefix)));
}

function handlePickedFiles(files, onImage, onInvalid)
{
    const file = files?.[ciNums.zero];
    if (!file)
    {
        return;
    }
    if (!isImageFile(file))
    {
        onInvalid?.();
        return;
    }
    ReadImageFileAsDataUrl(file)
        .then((dataUrl) => onImage({
            dataUrl,
            name: file.name,
        }))
        .catch(() => onInvalid?.());
}

/** Wires drag-and-drop AND click-to-pick image file handling onto a dropzone element. */
export function BindImageDropzone(zone, onImage, onInvalid)
{
    const picker = El(DomTag.Input, classes.hiddenInput);
    picker.type = InputType.file;
    picker.setAttribute(attributes.accept, attributes.imageAccept);
    picker.addEventListener(DomEvent.Change, () =>
    {
        handlePickedFiles(picker.files, onImage, onInvalid);
        picker.value = strings.empty;
    });
    zone.append(picker);
    zone.addEventListener(DomEvent.Click, (event) =>
    {
        if (event.target.closest?.(DomTag.Button))
        {
            return;
        }
        picker.click();
    });
    zone.addEventListener(DomEvent.DragOver, (event) =>
    {
        event.preventDefault();
        if (event.dataTransfer)
        {
            event.dataTransfer.dropEffect = dragMime.copyEffect;
        }
        zone.classList.add(classes.dropHover);
    });
    zone.addEventListener(DomEvent.DragLeave, () => zone.classList.remove(classes.dropHover));
    zone.addEventListener(DomEvent.Drop, (event) =>
    {
        event.preventDefault();
        zone.classList.remove(classes.dropHover);
        handlePickedFiles(event.dataTransfer?.files, onImage, onInvalid);
    });
}

/** Opens a crisp lightbox modal showing the sprite asset, path, source, and natural size. */
export function OpenSpriteViewerModal({
    label,
    src,
    file,
    sourceLabel,
})
{
    const wrap = El(DomTag.Div, classes.viewerWrap);
    const dims = El(DomTag.Div, classes.muted, strings.empty);
    if (src)
    {
        const img = El(DomTag.Image, classes.viewerImg);
        img.src = src;
        img.alt = label;
        img.addEventListener(DomEvent.Load, () =>
        {
            dims.textContent = TextOf(textKeys.sprites.spriteDimensions, {
                width: img.naturalWidth,
                height: img.naturalHeight,
            });
        });
        wrap.append(img);
    }
    const meta = El(DomTag.Div, classes.viewerMeta);
    meta.append(
        El(DomTag.Div, strings.empty, [
            TextOf(textKeys.sprites.spritePathLabel),
            file || src || TextOf(textKeys.sprites.missingSprite),
        ].join(separators.colon + separators.space)),
        El(DomTag.Div, strings.empty, [
            TextOf(textKeys.sprites.spriteSourceLabel),
            sourceLabel || strings.empty,
        ].join(separators.colon + separators.space)),
        dims,
    );
    wrap.append(meta);
    CustomModal({
        title: TextOf(textKeys.sprites.spriteViewerTitle, { label }),
        confirm: TextOf(textKeys.sprites.spriteClose),
        fill: (box) =>
        {
            box.append(wrap);
            return {
                read: () => ciFlags.yes,
                focus: (confirm) => confirm?.focus(),
                enterConfirms: ciFlags.yes,
            };
        },
    });
}

/** Attaches HTML5 dragstart payload data and body drag-glow classes to a gallery tile. */
export function BindTileDragPayload(tile, entry)
{
    const mime = config.dragKindMimes[entry?.kind];
    if (!mime)
    {
        return;
    }
    const bodyClass = dragActiveBodyClasses[entry.kind];
    tile.draggable = ciFlags.yes;
    tile.addEventListener(DomEvent.DragStart, (event) =>
    {
        if (bodyClass)
        {
            document.body?.classList.add(bodyClass);
        }
        if (!event.dataTransfer)
        {
            return;
        }
        event.dataTransfer.setData(mime, entry.id);
        event.dataTransfer.setData(dragMime.text, entry.id);
    });
    tile.addEventListener(DomEvent.DragEnd, () =>
    {
        if (bodyClass)
        {
            document.body?.classList.remove(bodyClass);
        }
    });
}

function monogramOf(entry)
{
    const pres = entry.def?.presentation ?? entry.presentation ?? {};
    const rawGlyph = pres.glyph || strings.empty;
    if (rawGlyph && rawGlyph.length <= fallbackAvatar.maxShortGlyph)
    {
        return rawGlyph;
    }
    const words = String(entry.name || entry.id || strings.empty)
        .trim()
        .split(separators.space)
        .filter(Boolean);
    const initials = words
        .slice(ciNums.zero, fallbackAvatar.maxInitials)
        .map((word) => word[ciNums.zero]?.toUpperCase() || strings.empty)
        .join(strings.empty);
    return initials || glyphs.missing;
}

function tintOf(entry)
{
    const def = entry.def ?? entry ?? {};
    const cls = classById.get(entry.classId || def.classId);
    const defaultTint = def.enemy
        ? fallbackAvatar.enemyTint
        : fallbackAvatar.playerTint;
    return def.presentation?.tint || cls?.cardTint || defaultTint;
}

/** Builds a tinted glyph/monogram fallback emblem node for a Character tile or portrait box. */
export function BuildCharacterEmblemNode(entry)
{
    const emblem = El(DomTag.Div, classes.glyphFallback);
    emblem.style.setProperty(fallbackAvatar.tintVar, tintOf(entry));
    const subLabel = entry.cls
        || classById.get(entry.classId)?.name
        || entry.typeText
        || entry.kind
        || strings.empty;
    emblem.append(
        El(DomTag.Span, classes.glyphFallbackMark, monogramOf(entry)),
        El(DomTag.Span, classes.glyphFallbackSub, subLabel),
    );
    return emblem;
}

/**
 * Adds a tinted glyph/monogram fallback emblem inside a Character gallery tile art container
 * whenever the portrait asset is unset or fails to load (hides itself if the portrait loads).
 */
export function AttachCharacterTileFallback(container, entry)
{
    if (!container || entry?.kind !== config.kindId)
    {
        return;
    }
    const emblem = BuildCharacterEmblemNode(entry);
    container.prepend(emblem);
    const asset = entry.boxArt?.asset;
    if (!asset || !globalThis.Image)
    {
        return;
    }
    const probe = new globalThis.Image();
    probe.addEventListener(DomEvent.Load, () =>
    {
        emblem.hidden = ciFlags.yes;
    });
    probe.src = asset;
}
