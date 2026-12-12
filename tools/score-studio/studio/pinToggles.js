// Pin edge toggles for the Rules text box, copied from Figma's constraints widget: click an edge
// to pin it to the pin target where it is now, click again to free it.
import config from './pinToggles.json' with { type: 'json' };
import { FillTemplate } from '../engineAdapter.js';
import { ResolvePartFrame, RoundPartValue, WritePartFrame } from './partFrameApi.js';

const { words, classes, attributes, tags } = config;

function edgeGap(edge, part, target, faceWidth)
{
    const gaps = {
        top: part.top - target.top,
        right: target.right - part.right,
        bottom: target.bottom - part.bottom,
        left: part.left - target.left,
    };

    return RoundPartValue(gaps[edge] / faceWidth * config.percent);
}

function targetRect(face, pinTo)
{
    const selector = FillTemplate(config.targetSelector, { target: pinTo });

    return face.querySelector(selector)?.getBoundingClientRect();
}

async function toggleEdge(edge, face)
{
    const { pin, clientRect } = ResolvePartFrame(face, config.boxPart);
    const edges = { ...pin.edges };
    const isPinned = edges[edge] !== config.blank && edges[edge] !== undefined;
    const target = targetRect(face, pin.to);
    edges[edge] = isPinned || !target
        ? config.blank
        : edgeGap(edge, clientRect, target, face.getBoundingClientRect().width);
    await WritePartFrame(config.boxPart, {
        pin: {
            ...pin,
            edges,
        },
    });
}

function edgeBar(edge, pin, face, onChange)
{
    const offset = pin.edges?.[edge];
    const isPinned = offset !== config.blank && offset !== undefined;
    const bar = document.createElement(tags.button);
    bar.classList.add(classes.bar, isPinned ? classes.on : classes.off);
    bar.setAttribute(attributes.edge, edge);
    bar.disabled = !pin.to;
    bar.title = pin.to
        ? FillTemplate(isPinned ? words.pinned : words.free, { edge, offset: RoundPartValue(offset) })
        : words.needTarget;
    bar.addEventListener(config.click, async () =>
    {
        await toggleEdge(edge, face);
        onChange();
    });

    return bar;
}

/**
 * The pin toggles row for the Rules text box.
 * @param {Element} face The card face the box is on.
 * @param {Function} onChange Called after an edge is toggled, to redraw the panel.
 * @returns {HTMLElement} The row.
 */
export function PinToggles(face, onChange)
{
    const { pin } = ResolvePartFrame(face, config.boxPart);
    const row = document.createElement(tags.div);
    row.className = classes.row;
    const label = document.createElement(tags.span);
    label.className = classes.label;
    label.textContent = words.label;
    const box = document.createElement(tags.div);
    box.classList.add(classes.box);
    box.classList.toggle(classes.disabled, !pin.to);
    box.append(...config.edges.map((edge) => edgeBar(edge, pin, face, onChange)));
    row.append(label, box);

    return row;
}
