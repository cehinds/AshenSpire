import { t } from '../strings.js';
import { anchorLocalBox, uiZoom } from '../fx.js';
import { CanvasBox, viewViewportBox } from '../viewViewport.js';
import { UI_COMPONENTS as UI, markUiComponent } from './uiComponents.js';
import { combatRangeActionPlan } from '../models/CombatRangeActionModel.js';
import rangeLayout from './combatRangeAction.json' with { type: 'json' };

// A temporary action attachment, never an authored card or a second price rule.
export function combatRangeAction(preview, { onChoose, onCancel, disabled = false, ...options } = {}) {
  const plan = combatRangeActionPlan(preview, options);
  if (!plan) return null;
  const root = document.createElement('div');
  root.className = 'combat-range-action';
  markUiComponent(root, UI.combatRangeAction);
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', t('combat.range.approach'));
  // Native controls own their keyboard, including co-op's seat-switch Tab key.
  for (const type of ['pointerdown', 'pointerup', 'click', 'keydown']) root.addEventListener(type, event => event.stopPropagation());
  root.addEventListener('keydown', event => { if (event.key === 'Escape' && onCancel) { event.preventDefault(); onCancel(); } });
  const choices = document.createElement('div'); choices.className = 'combat-range-choices';
  for (const route of plan.routes) {
    const button = document.createElement('button'); button.type = 'button';
    button.dataset.rangeRoute = route.id;
    button.setAttribute('aria-pressed', String(route.selected));
    button.disabled = disabled || !route.available;
    button.textContent = [route.label, route.total, route.reason].filter(Boolean).join(' · ');
    button.addEventListener('click', () => { if (!button.disabled) onChoose?.(route.id); });
    choices.append(button);
  }
  root.append(choices);
  const selected = plan.routes.find(route => route.selected);
  if (selected) {
    const odds = document.createElement('div'); odds.className = 'combat-range-odds';
    odds.setAttribute('aria-live', 'polite');
    for (const target of selected.odds)
    {
        const row = document.createElement('div');
        row.textContent = target.text;
        row.dataset.compact = target.compact;
        row.title = target.text;
        row.setAttribute(rangeLayout.ariaLabelAttr, target.text);
        odds.append(row);
    }
    root.append(odds);
  }
  return root;
}

// Keep physical targets outside the scaled/rotated card face and its scroller.
// Reposition only for layout/selection changes, never on a playback frame loop.
export function mountCombatRangeAction(card, preview, options) {
  const node = combatRangeAction(preview, options);
  const host = card?.closest('.hand-overlay');
  if (!node || !host) return () => {};
  host.append(node);
  let queued = null;
  const place = () => {
    queued = null;
    if (!card.isConnected || !node.isConnected) return;
    const zoom = uiZoom();
    const box = card.getBoundingClientRect(), parent = host.getBoundingClientRect();
    // 360 / 16 / 8 are canvas px and the clamp is the canvas's box, not the real window (owner, 2026-11-14).
    const fit = CanvasBox().scale, frame = viewViewportBox();
    const width = Math.min(360 * fit, frame.width - 16 * fit);
    const margin = rangeLayout.marginPx * fit;
    const half = rangeLayout.halfDivisor;
    const px = value => String(value) + rangeLayout.pxUnit;
    const clamp = x => Math.max(frame.left + margin + width / half,
        Math.min(frame.right - margin - width / half, x));
    const center = clamp(box.left + box.width / half);
    const sized = anchorLocalBox(parent, { left: 0, top: 0, width, height: 0 }, { zoom });
    node.style.width = px(sized.width);
    const combat = host.closest(rangeLayout.combatSelector);
    const compact = combat?.dataset.compactCombat === rangeLayout.trueFlag;
    for (const row of node.querySelectorAll(rangeLayout.oddsRowSelector))
    {
        row.textContent = compact ? row.dataset.compact : row.title;
    }
    const height = node.getBoundingClientRect().height + margin;
    const boxes = Array.from(combat?.querySelectorAll(rangeLayout.avoidSelector) || [])
        .filter(item => item.checkVisibility?.({ checkOpacity: true }) !== false)
        .map(item => item.getBoundingClientRect())
        .filter(rect => rect.width && rect.height);
    const player = combat?.querySelector(rangeLayout.playerSpriteSelector)?.getBoundingClientRect();
    if (player)
    {
        // The top of the sprite includes transparent headroom. Leave the
        // middle and lower body free when the quote spans the phone.
        boxes.push({
            left: player.left,
            right: player.right,
            top: compact ? player.top + player.height / half : player.top,
            bottom: player.bottom,
        });
    }
    const fieldTop = combat?.querySelector(rangeLayout.fieldSelector)?.getBoundingClientRect().top;
    const candidates = [center];
    for (const rect of boxes)
    {
        candidates.push(clamp(rect.right + margin + width / half));
        candidates.push(clamp(rect.left - margin - width / half));
    }
    // When the panel spans a narrow screen, move it up into the gap between rows.
    const bottoms = [box.top, ...boxes.map(rect => rect.top - margin)]
        .filter(y => y <= box.top && y - height >= (fieldTop ?? frame.top))
        .sort((a, b) => b - a);
    let best = Infinity;
    let chosenLeft = center;
    let chosenTop = box.top;
    for (const bottom of bottoms)
    {
        for (const x of candidates)
        {
            let score = Math.abs(x - center) + box.top - bottom;
            for (const rect of boxes)
            {
                if (rect.left < x + width / half && rect.right > x - width / half
                    && rect.top < bottom && rect.bottom > bottom - height)
                {
                    score += frame.width + frame.height;
                }
            }
            if (score < best)
            {
                best = score;
                chosenLeft = x;
                chosenTop = bottom;
            }
        }
    }
    const local = anchorLocalBox(parent, { left: chosenLeft, top: chosenTop, width, height: 0 }, { zoom });
    node.style.left = px(local.left);
    node.style.top = px(local.top);
  };
  const schedule = () => { if (queued == null) queued = requestAnimationFrame(place); };
  const resize = globalThis.ResizeObserver && new ResizeObserver(schedule);
  resize?.observe(host); resize?.observe(card);
  const changes = globalThis.MutationObserver && new MutationObserver(schedule);
  changes?.observe(card, { attributes: true, attributeFilter: ['style', 'class'] });
  window.addEventListener('resize', schedule);
  card.addEventListener('transitionend', schedule);
  schedule();
  return () => {
    if (queued != null) cancelAnimationFrame(queued);
    resize?.disconnect(); changes?.disconnect();
    window.removeEventListener('resize', schedule);
    card.removeEventListener('transitionend', schedule);
    node.remove();
  };
}
