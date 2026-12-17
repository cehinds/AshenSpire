import { viewViewportBox } from '../viewViewport.js';
import { anchorLocalBox } from '../fx.js';
import { inspectControlRisePx } from '../models/InspectControlModel.js';
import { handInfoPosition } from '../models/HandLayout.js';

// Focus cannot reveal an absolute control on the outside card of a fitted fan.
// Prefer its scroller; an overflow-visible hand translates only its active
// owning face. Keep the chooser beneath the card that owns its rank.
export function revealHandUpcastControl(hand, control, viewportWidth = viewViewportBox().right) {
  const card = control.classList?.contains('card') ? control : control.parentElement;
  const port = hand.getBoundingClientRect();
  if (!control.getBoundingClientRect().width) return;
  const measure = () => {
    const boxes = [control.getBoundingClientRect(), card?.getBoundingClientRect?.(),
      ...[...(control.querySelectorAll?.('button,select') || [])].map(node => node.getBoundingClientRect())]
      .filter(box => box?.width && box?.height !== 0);
    return { left: Math.min(...boxes.map(box => box.left)), right: Math.max(...boxes.map(box => box.right)),
      top: Math.min(...boxes.map(box => box.top ?? Infinity)), bottom: Math.max(...boxes.map(box => box.bottom ?? -Infinity)),
      width: Math.max(...boxes.map(box => box.right)) - Math.min(...boxes.map(box => box.left)) };
  };
  let box = measure();
  if (!hand.clientWidth || !port.width || !box.width) return;
  const left = Math.max(viewViewportBox().left, port.left);
  const right = Math.min(viewportWidth, port.right);
  if (right <= left) return;
  const scale = port.width / hand.clientWidth;
  const outside = bounds => bounds.left < left ? bounds.left - left : bounds.right > right ? bounds.right - right : 0;
  // Measure from the authored position. An earlier correction must not hide an
  // overflow or keep a card offset after a resize or rotation makes it fit.
  card?.style?.setProperty?.('--hand-upcast-shift', '0px');
  box = measure();
  const delta = outside(box);
  if (delta) hand.scrollLeft += delta / scale;
  box = measure();
  const remaining = outside(box);
  if (remaining && card) card.style.setProperty('--hand-upcast-shift', `${-remaining / scale}px`);
  else card?.style?.removeProperty?.('--hand-upcast-shift');
  // Fit the complete selected face and its controls into the clipped port.
  // Capacity is reserved by HandLayout; translation only reconciles edges.
  if (control !== card && card && Number.isFinite(port.bottom)) {
    box = measure();
    const rise = parseFloat(card.style.getPropertyValue('--hand-upcast-rise')) || 0;
    const top = Math.max(viewViewportBox().top, port.top ?? 0) + 1;
    const bottom = Math.min(viewViewportBox().bottom, port.bottom) - 1;
    // Never fix a bottom overflow by clipping the face above the port.
    const lower = top - box.top, upper = bottom - box.bottom;
    const deltaY = lower <= upper ? Math.max(lower, Math.min(upper, 0)) : 0;
    if (Number.isFinite(deltaY) && deltaY) {
      card.style.setProperty('--hand-upcast-rise', `${rise + deltaY / scale}px`);
    }
  } else if (control === card && card.style.getPropertyValue('--hand-upcast-rise')) {
    card.style.removeProperty('--hand-upcast-rise');
  }
}

// The hand is the only horizontal scroller. Its inspection control lives in
// the enclosing overlay so clipping the fan cannot clip the reading door.
export function mountHandInspectionOverlay(hand) {
  let owner = null;
  let control = null;
  let request = 0;
  const pointers = new Set();
  let awaitingClick = false;
  let revealOwner = null;
  // What the last reveal measured against (and left behind). A mutation burst
  // after one selection asks for the same reveal again and again; asking the
  // same question of the same geometry measures (and forces layout) for nothing.
  let revealedKey = null;
  let forceReveal = false;
  const restore = () => {
    if (control) {
      control.classList.remove('hand-info-portal');
      control.style.removeProperty('left');
      control.style.removeProperty('top');
      if (owner?.isConnected) owner.appendChild(control);
      else control.remove();
    }
    owner = control = null;
  };
  let recheck = false;
  const position = (reveal = true) => {
    request = 0;
    const upcast = hand.querySelector('.card:is(.selected,.inspection-selected) > .card-upcast-controls');
    const focused = hand.querySelector('.card.gp-focus');
    // Inspection lights at hold start. Moving that face before release can
    // redirect a touch's trailing click or interfere with a card drag.
    if (reveal && !pointers.size && !awaitingClick) {
      const selectedOwner = hand.querySelector('.card:is(.selected,.inspection-selected)') || upcast?.parentElement;
      const active = revealOwner && (revealOwner === focused || revealOwner === selectedOwner ||
        revealOwner.parentElement === hand && revealOwner.matches?.('.selected,.inspection-selected'))
        ? revealOwner : focused || selectedOwner;
      const ownedControl = active === upcast?.parentElement ? upcast : active?.querySelector?.('.card-upcast-controls');
      if (active) {
        // The key reads attributes only: a layout read here would flush the
        // render's pending style work just to learn that nothing moved. A
        // resize or a fan re-fit forces the reveal (below).
        const key = () => [active.dataset?.instanceId, active === focused, ownedControl === upcast, ownedControl?.hidden,
          active.style?.cssText].join('|');
        const before = key();
        if (forceReveal || before !== revealedKey) {
          revealHandUpcastControl(hand, ownedControl?.getBoundingClientRect().width ? ownedControl : active);
          revealedKey = key();
        }
      } else revealedKey = null;
      forceReveal = false;
    }
    const selected = hand.querySelector('.card.inspection-selected');
    if (selected !== owner) {
      restore();
      if (!selected) return;
      const info = selected.querySelector('.card-info-button');
      if (!info) return;
      owner = selected; control = info; recheck = true;
      control.classList.add('hand-info-portal');
      hand.parentElement.appendChild(control);
    }
    if (!owner || !control) return;
    const anchor = owner.getBoundingClientRect();
    const infoSize = control.getBoundingClientRect().width || 44;
    const hud = [...(hand.closest?.('.combat')?.querySelectorAll('.combatant .combatant-mini-hud, .combatant [data-meter-row="hp"], .combatant [data-res="hp"], .combatant .health-footer, .combatant .nm, .combatant .intent, .combatant .combatant-info') || [])]
      .filter(node => node.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) !== false)
      .map(node => ({ box: node.getBoundingClientRect(), style: getComputedStyle(node) }))
      .filter(({ box, style }) => box.width && box.height && style.visibility !== 'hidden' && style.display !== 'none')
      .map(({ box }) => box);
    const placement = handInfoPosition({ card: anchor, port: hand.getBoundingClientRect(), size: infoSize,
      gap: Math.max(0, inspectControlRisePx() - infoSize), viewportWidth: viewViewportBox().right, obstacles: hud });
    const parent = hand.parentElement;
    const zoom = parent.getBoundingClientRect().width / parent.offsetWidth;
    const local = anchorLocalBox(parent, {
      ...placement,
      width: 0,
      height: 0,
    }, { zoom });
    control.style.left = `${local.left}px`;
    control.style.top = `${local.top}px`;
    // The card is usually still moving on the frame it is selected: once more
    // on the next frame, so the badge follows the settled box.
    if (recheck) { recheck = false; cancelAnimationFrame(request); request = requestAnimationFrame(() => position(false)); }
  };
  // A gesture, key, focus, resize or fan re-fit always re-reveals (the viewer
  // may have panned away since). A DOM mutation burst does not: it re-asks the
  // reveal only when the card it is about has changed (see revealedKey).
  // The selected card lifts and scales on a transition; read its settled box.
  const settleSelected = event => {
    if (!owner || event.target !== owner || !/transform|translate|scale|top|left/.test(event.propertyName || 'transform')) return;
    cancelAnimationFrame(request); request = requestAnimationFrame(() => position(false));
  };
  const lazy = () => { cancelAnimationFrame(request); request = requestAnimationFrame(() => position()); };
  const schedule = () => { forceReveal = true; lazy(); };
  // A browser-owned pan already chose the viewport. Following its scroll must
  // not drag it back to an older pager cursor or selected card. Info still
  // tracks its owner; explicit focus, selection and layout changes reveal.
  const followScroll = () => { cancelAnimationFrame(request); request = requestAnimationFrame(() => position(false)); };
  const press = event => { awaitingClick = false; pointers.add(event.pointerId); };
  const release = event => {
    if (!pointers.delete(event.pointerId)) return;
    awaitingClick = event.type === 'pointerup';
    schedule();
  };
  // Native touch clicks may follow the first release frame. Let their target
  // settle before translating, including a click the card gesture consumes.
  // A new press, keyboard action or blur also releases a suppressed click.
  const settle = () => { awaitingClick = false; schedule(); };
  const blur = () => { pointers.clear(); settle(); };
  const choose = event => { revealOwner = event.target.closest('.card'); schedule(); };
  const observer = new MutationObserver(lazy);
  observer.observe(hand, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  hand.addEventListener('scroll', followScroll);
  hand.addEventListener('transitionend', settleSelected);
  hand.addEventListener('handlayoutchange', schedule);
  hand.addEventListener('pointerdown', press, true);
  hand.addEventListener('gpfocus', choose, true);
  hand.addEventListener('cardinspectionselect', choose, true);
  window.addEventListener('pointerup', release, true);
  window.addEventListener('pointercancel', release, true);
  window.addEventListener('click', settle, true);
  window.addEventListener('keydown', settle, true);
  window.addEventListener('blur', blur);
  window.addEventListener('resize', schedule);
  return () => {
    observer.disconnect(); cancelAnimationFrame(request);
    hand.removeEventListener('scroll', followScroll);
    hand.removeEventListener('transitionend', settleSelected);
    hand.removeEventListener('handlayoutchange', schedule);
    hand.removeEventListener('pointerdown', press, true);
    hand.removeEventListener('gpfocus', choose, true);
    hand.removeEventListener('cardinspectionselect', choose, true);
    window.removeEventListener('pointerup', release, true);
    window.removeEventListener('pointercancel', release, true);
    window.removeEventListener('click', settle, true);
    window.removeEventListener('keydown', settle, true);
    window.removeEventListener('blur', blur);
    window.removeEventListener('resize', schedule);
    restore();
  };
}
