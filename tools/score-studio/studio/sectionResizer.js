// The line under a section: drag it to give the section a fixed height, which snaps back to
// fitting the content when it is close to that, and double-click it to fit. Heights are kept by
// section name through the `store` the caller gives (read, write). SECTION_SIZE is in
// sectionOrder.json.
import orderConfig from './sectionOrder.json' with { type: 'json' };
import {
    ContainerElement,
    SectionName,
    SectionsOf,
} from './sectionOrderModel.js';
import { BeginPointerDrag } from './kit/pointerDrag.js';
import { StudioText } from '../studioText.js';
import { DomEvent } from './kit/dom.js';

/** SECTION_SIZE: the smallest height, the snap distance, and the storage and class names. */
export const SECTION_SIZE = orderConfig.sectionSize;
const RESIZER = SECTION_SIZE.resizer;
const NO_THRESHOLD = 0;

/** The fixed height for a requested one, or null to fit the content (a snap or a short section). */
export function SnapSectionHeight(requested, natural)
{
    if (natural <= SECTION_SIZE.minPx || requested >= natural - SECTION_SIZE.snapPx)
    {
        return null;
    }
    return Math.max(Math.round(requested), SECTION_SIZE.minPx);
}

function applyHeight(section, height)
{
    section.style.height = height === null
        ? ''
        : `${height}${SECTION_SIZE.unit}`;
    section.classList.toggle(SECTION_SIZE.fixedClass, height !== null);
}

// What the content needs: measured with the fixed height lifted, then put back.
function naturalHeight(section)
{
    const fixed = section.style.height;
    section.style.height = '';
    const natural = section.getBoundingClientRect().height;
    section.style.height = fixed;
    return natural;
}

function remember(store, section, height)
{
    const heights = store.read();
    if (height === null)
    {
        delete heights[SectionName(section)];
    }
    else
    {
        heights[SectionName(section)] = height;
    }
    store.write(heights);
}

function dragLine(event, section, store)
{
    event.preventDefault?.();
    const start = section.getBoundingClientRect().height;
    const natural = naturalHeight(section);
    const hadHeight = section.style.height;
    BeginPointerDrag({
        event,
        thresholdPx: NO_THRESHOLD,
        onMove: (point) =>
        {
            applyHeight(section, SnapSectionHeight(start + point.y - event.clientY, natural));
        },
        onCommit: () =>
        {
            const fixed = section.style.height;
            remember(store, section, fixed
                ? parseFloat(fixed)
                : null);
        },
        onCancel: () => applyHeight(section, hadHeight
            ? parseFloat(hadHeight)
            : null),
    });
}

function addResizer(section, store)
{
    if (section.querySelector(`.${RESIZER.className}`))
    {
        return;
    }
    const line = document.createElement(RESIZER.tag);
    line.className = RESIZER.className;
    line.setAttribute('role', RESIZER.role);
    line.setAttribute('aria-orientation', RESIZER.orientation);
    line.title = StudioText(RESIZER.tipKey);
    line.addEventListener(DomEvent.PointerDown, event => dragLine(event, section, store));
    line.addEventListener(DomEvent.DoubleClick, () =>
    {
        applyHeight(section, null);
        remember(store, section, null);
    });
    section.append(line);
}

/** Puts the line under every section of the Properties containers, with the saved heights. */
export function WireSectionResizers(store)
{
    const saved = store.read();
    const containers = orderConfig.containers
        .filter(container => SECTION_SIZE.containerIds.includes(container.id))
        .map(ContainerElement)
        .filter(Boolean);
    for (const section of containers.flatMap(SectionsOf))
    {
        addResizer(section, store);
        const height = saved[SectionName(section)];
        if (Number.isFinite(height))
        {
            applyHeight(section, height);
        }
    }
}
