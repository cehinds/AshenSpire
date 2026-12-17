import { UiPaint } from '../uiPaint.js';
import { playerPlacementRules as placementRules } from '../../content/generated/playerPlacementRules.js';
// Relationship-aware silhouette rendering for friendly card targets. The
// headless target rules live below UI in model/friendlyTargets.js so the
// authoritative engine never depends on DOM-facing modules.

import { OutlineTargetSilhouette } from '../performance.js';

const cleanups = new WeakMap();
const sourceCleanups = new WeakMap();

function copyCanvases(source, clone)
{
    const originals = source.matches?.(placementRules.canvasTag)
        ? [source]
        : [...(source.querySelectorAll?.(placementRules.canvasTag) || [])];
    const copies = clone.matches?.(placementRules.canvasTag)
        ? [clone]
        : [...(clone.querySelectorAll?.(placementRules.canvasTag) || [])];
    originals.forEach((canvas, index) =>
    {
        const copy = copies[index];
        if (!copy || !(canvas.width > 0 && canvas.height > 0))
        {
            return;
        }
        copy.width = canvas.width;
        copy.height = canvas.height;
        copy.getContext?.(placementRules.canvasContext)?.drawImage(canvas, 0, 0);
    });
}

export const TARGET_COLORS = Object.freeze({
    enemy: UiPaint.friendlyTargets.enemy,
    self: UiPaint.friendlyTargets.self,
    ally: UiPaint.friendlyTargets.ally,
});

function tintedClone(spriteWrap, color)
{
    const src = spriteWrap
        && [...spriteWrap.children].find(child =>
            !child.classList.contains(placementRules.targetHolderClass)
        );
    if (!src)
    {
        return null;
    }
    const clone = src.cloneNode(true);
    copyCanvases(src, clone);
    const svg = clone.matches && clone.matches('svg')
        ? clone
        : clone.querySelector && clone.querySelector('svg');
    if (svg)
    {
        svg.querySelectorAll('*').forEach((node) =>
        {
            const fill = node.getAttribute && node.getAttribute('fill');
            const stroke = node.getAttribute && node.getAttribute('stroke');
            if (fill && fill !== 'none')
            {
                node.setAttribute('fill', color);
            }
            if (stroke && stroke !== 'none')
            {
                node.setAttribute('stroke', color);
            }
        });
    }
    else if (clone.style)
    {
        const artwork = clone.matches?.('img,canvas')
            || clone.querySelector?.('img,canvas,.painted-stage');
        clone.style.background = artwork ? 'transparent' : color;
        clone.style.borderColor = artwork ? 'transparent' : color;
        clone.style.color = 'transparent';
        clone.style.boxShadow = 'none';
        // Rendered class art is an <img> inside a wrapper. Recolor the wrapper's
        // full composited pixels so this remains a silhouette rather than a tinted
        // rectangle hidden behind the opaque original.
        const filter = color === TARGET_COLORS.self
            ? 'brightness(0) saturate(100%) invert(55%) sepia(44%) saturate(1273%) hue-rotate(177deg) brightness(91%) contrast(89%)'
            : color === TARGET_COLORS.ally
            ? 'brightness(0) saturate(100%) invert(62%) sepia(44%) saturate(721%) hue-rotate(95deg) brightness(91%) contrast(86%)'
            : 'brightness(0) saturate(100%) invert(35%) sepia(77%) saturate(1314%) hue-rotate(330deg) brightness(94%) contrast(89%)';
        clone.style.filter = filter;
    }
    return clone;
}

export function clearTargetSilhouettes(root)
{
    if (!root)
    {
        return;
    }
    (root.querySelectorAll?.('.aim-silho') || []).forEach((node) =>
    {
        cleanups.get(node)?.();
        node.remove();
    });
    (root.querySelectorAll?.('.combatant.aiming') || []).forEach((node) =>
    {
        node.classList.remove('aiming', 'aim-enemy', 'aim-self', 'aim-ally');
    });
}

export function renderTargetSilhouette(combatantEl, relationship)
{
    const color = TARGET_COLORS[relationship];
    const spriteWrap = combatantEl && combatantEl.querySelector('.sprite');
    if (!color || !spriteWrap)
    {
        return false;
    }
    const source = [...spriteWrap.children].find(child =>
        !child.classList.contains(placementRules.targetHolderClass)
    );
    sourceCleanups.get(source)?.();
    clearTargetSilhouettes(combatantEl);
    const light = OutlineTargetSilhouette(); // Lite or Shadows forced Off: the outline keeps the relationship colour
    const clone = light ? null : tintedClone(spriteWrap, color);
    if (!light && !clone)
    {
        return false;
    }
    const holder = document.createElement('div');
    holder.className = placementRules.targetHolderClass;
    holder.dataset.targetRelationship = relationship;
    holder.style.setProperty('--target-color', color);
    if (clone)
    {
        const cleanup = () =>
        {
            source?.removeEventListener?.(placementRules.stagePaintEvent, refresh);
            source?.removeEventListener?.(placementRules.stageDisposeEvent, cleanup);
            cleanups.delete(holder);
            if (sourceCleanups.get(source) === cleanup)
            {
                sourceCleanups.delete(source);
            }
        };
        const refresh = () =>
        {
            if (!holder.isConnected)
            {
                cleanup();
                return;
            }
            const next = tintedClone(spriteWrap, color);
            if (next)
            {
                holder.replaceChildren(next);
                if (source.offsetWidth > 0)
                {
                    holder.style.width = `${source.offsetWidth}${placementRules.pixelUnit}`;
                }
                if (source.offsetHeight > 0)
                {
                    holder.style.height = `${source.offsetHeight}${placementRules.pixelUnit}`;
                }
            }
        };
        source?.addEventListener?.(placementRules.stagePaintEvent, refresh);
        source?.addEventListener?.(placementRules.stageDisposeEvent, cleanup);
        cleanups.set(holder, cleanup);
        sourceCleanups.set(source, cleanup);
        if (source.offsetWidth > 0)
        {
            holder.style.width = `${source.offsetWidth}${placementRules.pixelUnit}`;
        }
        if (source.offsetHeight > 0)
        {
            holder.style.height = `${source.offsetHeight}${placementRules.pixelUnit}`;
        }
    }
    if (clone)
    {
        holder.appendChild(clone);
    }
    else
    {
        holder.classList.add('aim-outline');
    }
    spriteWrap.insertBefore(holder, spriteWrap.firstChild);
    combatantEl.classList.add('aiming', `aim-${relationship}`);
    return true;
}

export function decorateFriendlyTarget(combatantEl, { relationship, label })
{
    combatantEl.dataset.friendlyTarget = relationship;
    combatantEl.dataset.focusable = '';
    combatantEl.tabIndex = -1;
    combatantEl.setAttribute('role', 'button');
    combatantEl.setAttribute('aria-label', `Target ${label} (${relationship})`);
    renderTargetSilhouette(combatantEl, relationship);
}
