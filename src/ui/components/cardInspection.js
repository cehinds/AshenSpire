import { CardMounts, TagCardView } from './cardViews.js';
import { logicalViewport } from '../viewViewport.js';
import { OpenModal } from './modalShell.js';
import { attachTooltip, esc, hideTooltip } from './tooltip.js';
import { decorateKeywords } from './tooltipGlossary.js';
import { lightCard, countBeat, spendSelectingBeat, litCard, clearSelection } from './cardSelection.js';
import { cardDoorStackBelowPx, doorReadableMinPx } from '../models/CardSizeModel.js';
import { setAttr } from '../domWrite.js';
import { t } from '../strings.js';

// WHICH CARD IS LIT AND HOW MANY BEATS IT HAS SPENT now live in
// ./cardSelection.js. They were two module-level `let`s here — shared by every
// card on the page, with `.inspection-selected` in the DOM as a second copy of
// the same fact and a `document.querySelectorAll` sweep reconciling them. That
// is why three shipped changes in three days broke the tap accounting: the
// state had no name, no test, and no way to be asked a question.
//
// The behaviour is unchanged. Selection is still page-wide; the sweep is gone
// because a card now hands the store the callback that puts it out.

// THE DOOR'S SHAPE BELONGS TO THE DOOR, NOT TO THE APP SHELL.
//
// Below the inspect card's own width plus the readable measure beside it there
// is no room for two columns, and the door reads top to bottom instead. A media
// query cannot read a custom property, so the comparison happens in JS and the
// stylesheet keys on `data-card-door` — which keeps card.json the one home for
// both numbers rather than having a breakpoint restate one of them.
//
// This lived in `src/main.js` and was WRONG THERE, measured rather than argued.
// Walking the import graph from every module script in every page at the repo
// root, several pages reached this module and only ONE of them boots `main.js`:
//
//   index.html                  -> src/main.js                  door + main
//   tooltip-review-scene.html   -> .../tooltipReviewEntry.js     door, no main
//
// On the pages that do not boot `main.js` the attribute was never written, so
// the door kept two columns at every width — measured on a since-removed card
// gallery page at 390x844, the
// details column was 24.969px. That is not a column, it is a seam. The fix was
// in the app and the defect was in the component.
//
// (An earlier version of this comment named `docs/architecture-handoff/wireframe-gallery.html`
// as a host. It is not one and never was: it has a single CLASSIC script tag
// and no module script at all, and its 86 mentions of this file are embedded
// source-listing TEXT, not imports. The list above is the measured one.)
//
// So the decision sits beside the layout it governs. One listener for this
// module's life rather than one per door: the attribute is on `:root`, one door
// is open at a time, and a per-door listener would be a leak with no reader.
// THE THRESHOLD IS READ, NOT REMEMBERED. It was a module-level `const`
// computed once from the authored config, which was fine while the widths were
// authored-only and wrong the moment they became tunable: turning the inspect
// slider up moved `--card-w-inspect` and left the breakpoint at the old 704, so
// the door would sit beside a card too wide to fit next to it. The effective
// inspect width is whatever has been projected onto `:root`; the authored sum
// is the fallback for a page that projects nothing.
let doorShapeWatched = false;
// PIXELS OR NOTHING. A custom property is UNREGISTERED here, so
// `getPropertyValue` hands back the token exactly as it was written rather than
// a resolved length — and `parseFloat` is happy to read `20rem` as 20 and `50%`
// as 50. That would have silently put the threshold at 404 instead of 704 and
// looked like it was working. Only a bare px length is read; anything else
// falls back to the authored sum rather than being half-understood.
const PX = /^(\d+(?:\.\d+)?)px$/;
function modalCardScale() {
  const raw = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--card-modal-scale'));
  return Number.isFinite(raw) && raw > 0 && raw <= 1 ? raw : 1;
}
function doorStackBelowPx() {
  const projected = getComputedStyle(document.documentElement).getPropertyValue('--card-w-inspect').trim();
  const match = PX.exec(projected);
  const inspect = match ? Number(match[1]) : NaN;
  if (!Number.isFinite(inspect) || inspect <= 0) return cardDoorStackBelowPx();
  // The modal draws the card at a share of the inspect width (--card-modal-scale,
  // kit.css) so card and details fit one screen; the door is two columns when
  // THAT card plus the readable measure fit.
  return inspect * modalCardScale() + doorReadableMinPx();
}
// MEASURE THE DOOR, NOT THE WINDOW. This compared `logicalViewport().width`, and the
// door is not the window: the reading modal is `size: 'lg'`, capped at 76rem,
// so at a 1440px viewport the layout is 748px whatever the screen does. While
// the inspect width was authored-only that gap was merely conservative and I
// wrote it down as an accepted caveat. Making the width TUNABLE turned it into
// the original defect, reachable from the new slider — measured at 1440:
//
//   inspect 320 (authored) -> beside, details 393px   fine
//   inspect 560            -> beside, details 153px   squeezed
//   inspect 800            -> beside, details   0px   gone
//
// So the comparison is against the layout's OWN width. A ResizeObserver is the
// honest instrument: the layout's width is set by the modal and does not depend
// on the columns we choose, so reading it and then changing
// `grid-template-columns` cannot feed back into itself. Before the layout is in
// the DOM there is nothing to measure, so the viewport still answers the first
// call and the observer corrects it on the first frame it has a box.
let doorObserver = null;

// THE GAP IS PART OF WHAT TWO COLUMNS COST. The layout reserves `column-gap: 2%`
// between the card and the details, and the threshold counted only the two
// tracks. Measured with the content box forced to 710px and the authored 320px
// card: 710 > 704, so `beside` — and the details track came out 375.8px, eight
// pixels under the authored 384 minimum. The sum has to include everything the
// two-column layout spends, not just the parts with names.
//
// `column-gap` computes as the authored token, so `2%` arrives as "2%" rather
// than resolved pixels; a percentage gap is a percentage of the content box, so
// it is resolved against the width being judged.
function columnGapPx(layout, widthPx) {
  if (!layout) return 0;
  const raw = getComputedStyle(layout).columnGap.trim();
  if (raw.endsWith('%')) {
    const pct = Number.parseFloat(raw);
    return Number.isFinite(pct) ? (widthPx * pct) / 100 : 0;
  }
  const px = PX.exec(raw);
  return px ? Number(px[1]) : 0;
}

function decideCardDoorShape(widthPx, layout = document.querySelector('.card-inspection-layout')) {
  const stacked = (widthPx - columnGapPx(layout, widthPx)) < doorStackBelowPx();
  const next = stacked ? 'stacked' : 'beside';
  if (document.documentElement.dataset.cardDoor !== next) {
    document.documentElement.dataset.cardDoor = next;
  }
}
function applyCardDoorShape() {
  const slimmest = narrowestDoorWidth();
  if (slimmest) decideCardDoorShape(slimmest.width, slimmest.node);
  else decideCardDoorShape(logicalViewport().width, null);
}
// A DOOR CAN HOLD MORE THAN ONE LAYOUT, AND THE FIRST VERSION OF THIS WATCHED
// THE WRONG ONE. `disconnect()` before `observe()` meant only the most recently
// built layout was measured, while `applyCardDoorShape`'s `querySelector` read
// the FIRST in the document — two different elements. Measured on the weapon
// preview: two `.card-inspection-layout` nodes, both inside the modal; forcing
// the first to a 700px content box left `data-card-door` at `beside`, because
// the observer was watching the second and never saw the change.
//
// So every layout is observed, and the decision is taken from the NARROWEST one
// still connected: if any layout in the door cannot hold two columns, the door
// stacks. Detached nodes are skipped rather than held — a layout from a closed
// door must not vote, and must not be kept alive by being watched.
// THE TRACKS LIVE IN THE CONTENT BOX, SO THAT IS WHAT IS MEASURED. `clientWidth`
// includes the layout's horizontal padding, and the grid columns and the
// percentage gap are resolved inside the padding — so a 720px layout with the
// `1rem` padding kit.css gives it read as 720 against a 704 threshold and sat
// `beside` with about 354px of details. The ResizeObserver hands back a content
// box already; this is the same number for the querySelector path.
function contentWidthOf(node) {
  const cs = getComputedStyle(node);
  const pad = (Number.parseFloat(cs.paddingLeft) || 0) + (Number.parseFloat(cs.paddingRight) || 0);
  return Math.max(0, node.clientWidth - pad);
}
// ONLY THE LAYOUTS THE ATTRIBUTE ACTUALLY GOVERNS GET A VOTE. Every
// `data-card-door` rule in the stylesheet is scoped under
// `.card-inspection-modal`, so an EMBEDDED inspection — the Armoury's detail
// pane, a non-modal host — is not governed by this decision at all. Letting one
// vote meant a narrow pane sitting behind a newly opened modal could force a
// desktop door with ample room into the stacked layout, on the strength of a
// measurement of something the rule never touches. "Narrowest wins" is the
// right rule among the door's OWN layouts and the wrong one across unrelated
// surfaces.
function narrowestDoorWidth() {
  let slimmest = null;
  let width = 0;
  for (const node of document.querySelectorAll('.card-inspection-modal .card-inspection-layout')) {
    if (!node.isConnected) continue;
    const w = contentWidthOf(node);
    if (w <= 0) continue;
    if (slimmest === null || w < width) { slimmest = node; width = w; }
  }
  return slimmest ? { node: slimmest, width } : null;
}

/**
 * Re-decide the door's shape because something OTHER than its box moved.
 *
 * The observer watches the layout's own size, and the modal layout is
 * `width: 100%; height: 100%` — so tuning the inspect width changes the
 * threshold without changing anything the observer can see, and a door standing
 * open kept its old shape until a resize or a reopen. Whoever moves an authored
 * or tuned term calls this; `src/main.js` does it when the card-size settings
 * are applied.
 */
export function refreshCardDoorShape() {
  applyCardDoorShape();
}

// The inspect face already contains the authoritative, rendered values for
// these parts. Attach the shared tooltip machine to those native components so
// mouse, keyboard/gamepad focus, and touch all read the same thing without
// rebuilding card facts or guessing from a card name.
function bindNativeCardTooltips(card) {
  const face = card?.matches?.('.illustrated-card-face')
    ? card
    : card?.querySelector?.('.illustrated-card-face');
  if (!face) return;
  const bind = (target, label, value = target?.textContent) => {
    const text = String(value || '').trim();
    if (!target || !text || target.dataset.tipAttached === 'true') return;
    if (!target.matches('button, a[href], input, select, textarea, [tabindex]')) target.tabIndex = 0;
    attachTooltip(target, () => `<div class="tt-title">${esc(label)}</div>${esc(text)}`, {
      intent: 'above', align: 'center',
    });
  };
  bind(face.querySelector('[data-card-binding="name"]'), 'Card title');
  bind(face.querySelector('[data-card-binding="stamina"]'), 'Stamina cost');
  bind(face.querySelector('[data-card-binding="mana"]'), 'Mana cost');
  const rankedCost = face.querySelector('.card-rank[title]');
  if (rankedCost) bind(rankedCost, 'Cost', rankedCost.title || rankedCost.textContent);
  else bind(face.querySelector('.card-rank'), 'Cost');
  bind(face.querySelector('.card-type-name'), 'Card type');
  bind(face.querySelector('.ic-text[data-card-binding="tags"]'), 'Card tags');
  bind(face.querySelector('.ic-text[data-card-binding="rules"]'), 'Rules');
  // Tag symbols carry their own authored `data-tip` copy and are adopted by
  // the tooltip service; leave that copy and its one-tap behavior intact.
}
// AND A CLOSED DOOR'S LAYOUT IS RELEASED, NOT MERELY IGNORED. Skipping detached
// nodes in `narrowestDoorWidth` stopped them voting but left them observed, and
// an observer holds its targets — so every card you opened kept its whole
// layout subtree alive for the rest of the session. Each pass drops the ones
// that have left the document.
const doorWatched = new Set();
function releaseDetachedLayouts() {
  for (const node of doorWatched) {
    if (!node.isConnected) {
      doorObserver?.unobserve(node);
      doorWatched.delete(node);
    }
  }
}
function observeDoorWidth(layout) {
  if (typeof ResizeObserver !== 'function') return;
  if (!doorObserver) {
    doorObserver = new ResizeObserver(() => {
      releaseDetachedLayouts();
      const slimmest = narrowestDoorWidth();
      if (slimmest) decideCardDoorShape(slimmest.width, slimmest.node);
    });
  }
  releaseDetachedLayouts();
  doorObserver.observe(layout);
  doorWatched.add(layout);
}
function watchCardDoorShape() {
  applyCardDoorShape();
  if (doorShapeWatched) return;
  doorShapeWatched = true;
  window.addEventListener('resize', applyCardDoorShape);
}

/** Read-only composition shared by equipment and playing-card detail surfaces. */
export function cardInspectionLayout(card, details, { chipsWithDetails = false } = {}) {
  // Resolved as the layout is built, so a door opened on any host — the game,
  // the weapon preview, the wireframe gallery — reads the same shape.
  watchCardDoorShape();
  const body = document.createElement('section');
  body.className = 'card-inspection-layout';
  // The first decision is made on the viewport because this node has no box
  // yet; the observer re-decides against the real one as soon as it does.
  observeDoorWidth(body);
  const art = document.createElement('div');
  art.className = 'card-inspection-art';
  TagCardView(art, CardMounts.inspect);
  bindNativeCardTooltips(card);
  art.append(card);
  const tags = details.querySelector('.inspection-tags');
  // The reading modal keeps the chips with the details so a narrow card column
  // does not wrap them into a tall strip; embedded hosts keep them under the card.
  if (tags && !chipsWithDetails) art.append(tags);
  details.classList.add('card-inspection-details');
  decorateKeywords(details);
  body.append(art, details);
  return body;
}

// THE DOOR ASKS; IT DOES NOT DECIDE. This used to build exactly one button,
// label it `Play card`, and take its enabled state from a `getAction` whose
// default — set in card.js, inherited by every surface but combat — was
// "disabled, because you play cards from your combat hand". So the spoils
// screen offered a dead Play on the very card the player had come to take.
//
// It now receives a LIST of `{ id, verb, enabled, reason }` from
// services/cardActions.js and a `commands` map of `{ [id]: fn }` from the
// screen that owns the state. No verb is written in this file. A surface with
// nothing to offer passes an empty list and gets a reading door with no
// footer at all — which is the honest shape for the compendium, and is not
// the same thing as a greyed button apologising about combat.
//
// `actions` may be a function so a door that stands open while the run moves
// re-reads on press rather than acting on what was true when it opened. That
// is the one behaviour the old `getAction()`-on-click had right.
export function openCardInspection({ title, card, details, opener, actions = null, commands = {}, deferLift = false }) {
  hideTooltip();
  document.getSelection()?.removeAllRanges();
  const read = () => {
    const rows = typeof actions === 'function' ? actions() : actions;
    return Array.isArray(rows) ? rows : [];
  };
  const rows = read();
  // The refusal sentence stands in the body, where a reader is already
  // looking, and only when there is one. An enabled act needs no caption:
  // the button says what it does. It leads the body so long card details never push it out of view.
  const blocked = rows.filter((row) => !row.enabled && row.reason);
  let note = null;
  if (blocked.length) {
    note = document.createElement('p');
    note.className = 'card-action-reason';
    note.setAttribute('role', 'status');
    note.textContent = blocked.map((row) => row.reason).join(' ');
    details.prepend(note);
  }
  const buttons = rows.map((row) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'card-inspection-act';
    button.dataset.act = row.id;
    button.textContent = row.verb;
    button.disabled = !row.enabled;
    if (row.reason) button.title = row.reason;
    return button;
  });
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'card-inspection-back';
  back.textContent = t('common.back');
  back.dataset.role = 'exit';
  // Reading and acting share one door; Back always leaves without acting.
  const shell = OpenModal({ title, size: 'lg',
    className: 'card-inspection-modal', opener, deferFocus: true, deferLift,
    primary: buttons[0] || null,
    secondary: [back, ...buttons.slice(1)],
    body: cardInspectionLayout(card, details, { chipsWithDetails: true }) });
  back.addEventListener('click', shell.close);
  let committed = false;
  for (const button of buttons) {
    button.addEventListener('click', () => {
      if (committed || !shell.panel.isConnected) return;
      // Re-read rather than trusting the row this button was drawn from: the
      // door can stand open while the run moves underneath it.
      const current = read().find((row) => row.id === button.dataset.act);
      const commit = commands[button.dataset.act];
      if (!current || !current.enabled || typeof commit !== 'function') {
        button.disabled = true;
        if (current && current.reason) {
          button.title = current.reason;
          if (note) note.textContent = current.reason;
        }
        return;
      }
      button.disabled = true;
      committed = true;
      // The command may move focus (targeting): lift the page lock now, not a frame later, so its target is focusable.
      shell.close({ liftNow: true });
      commit();
    });
  }
  return shell;
}

// Hosts can expose a visible Inspect action (a footer button) without the face
// printing anything. The renderer owns the reading; opening it owns no choice.
const boundInspections = new WeakMap();
// The reading hold. Where the card carries its own hold (armHold publishes its duration as `data-hold-ms`: the
// combat hand's selecting hold follows the player's Hold to confirm setting, 600 ms by default and 1000 ms at
// Long), the read waits that long plus a margin, so the card's hold always completes first and its release is
// never an early-release tap that selects or plays. The slop is the drag's own 12 px start boundary.
const HOLD_INSPECT_MS = 700;
const HOLD_INSPECT_MARGIN_MS = 300;
const HOLD_INSPECT_SLOP_PX = 12;
const HOLD_INSPECT_RETRY_MS = 50;
// A card hold that never reports its end (a host that stopped painting) does not hold the read off for ever.
const HOLD_INSPECT_MAX_WAIT_MS = 2000;
export function HoldInspectDelay(card) {
  const ownHold = Number(card?.dataset?.holdMs) || 0;
  return Math.max(HOLD_INSPECT_MS, ownHold > 0 ? ownHold + HOLD_INSPECT_MARGIN_MS : 0);
}
export function openBoundCardInspection(card, opener = card, { allowDetached = false, ...overrides } = {}) {
  const open = boundInspections.get(card);
  if ((!card?.isConnected && !allowDetached) || !open) return false;
  return open(opener, overrides);
}

/** The card face is the door (right-click, I, a read-only tap); action/hold/drag handlers stay on hosts. */
export function bindCardInspection(card, { title, open, readOnly = false, touchSelectionSafe = false, actionOwnsTouch = false, infoBadge = false, identity: givenIdentity = null }) {
  boundInspections.set(card, open);
  card.style.userSelect = 'none';
  card.classList.add('card-inspection-target');
  if (!card.hasAttribute('tabindex')) card.tabIndex = 0;
  // Keyboard focus selects the card.
  card.addEventListener('focusin', () => {
    if (card.matches(':focus-visible')) select();
  });
  card.addEventListener('keydown', event => {
    if (event.key === 'Tab' && event.target === card) select();
  });
  let touch = false;
  // THE COMBAT HAND ALONE KEEPS AN (i) BADGE (owner, 2026-11-04: "I meant for the (i)
  // over cards to show up when selecting a card so that I don't accidentally inspect
  // when I didn't want to"). It is built only for a card that asks (`infoBadge`), it is
  // visible only while that card is selected (kit.css), and on touch it is the ONLY
  // way in: a long press selects (the hold) and never inspects. handInspectionOverlay.js
  // lifts it above the fan so a neighbouring card cannot cover it.
  let info = null;
  if (infoBadge) {
    info = document.createElement('button');
    info.type = 'button';
    info.className = 'card-info-button';
    info.textContent = 'i';
    info.setAttribute('aria-label', `Information about ${title}`);
    for (const type of ['pointerdown', 'pointerup', 'touchstart', 'touchend']) {
      info.addEventListener(type, event => event.stopImmediatePropagation());
    }
    // Only the button's own activation keys stay here; arrows, Escape, card
    // numbers and End Turn still reach combat's window-level key handler.
    for (const type of ['keydown', 'keyup']) {
      info.addEventListener(type, event => {
        if (event.key === 'Enter' || event.key === ' ') event.stopImmediatePropagation();
      });
    }
  }
  // A CALLER MAY NAME THE CARD'S LOGICAL IDENTITY. Selection is page-wide and
  // keyed by identity, so two faces of the SAME item are one lit card — which
  // is right on a screen (a picker rebuilt under you keeps your choice) and
  // wrong in the component catalogue, where three faces of one item exist
  // precisely to be compared side by side. Without this, selecting any of them
  // promoted all three to `focus` and destroyed the comparison they are there
  // to show. Defaults to the DOM's own answer, so every screen is unchanged.
  const identity = givenIdentity || card.dataset.instanceId || card.dataset.item || card.dataset.cardId || title;
  // HOW THIS CARD PUTS ITSELF OUT. The store calls this on the card that was
  // lit before, so nothing traverses the document looking for it. A pending
  // reveal is cancelled with it: otherwise it lands after the card has lost
  // selection, showing an information button on a card nobody chose.
  const douse = () => {
    card.classList.remove('inspection-selected', 'selected');
    // Keep combat.css's `.hand[data-has-selection]` (the old `.hand:has(.selected)`) true to the DOM.
    const hand = card.closest('.hand');
    if (hand && hand.getAttribute('data-has-selection') === 'true' && !hand.querySelector('.selected')) hand.setAttribute('data-has-selection', 'false');
    setAttr(card, 'aria-pressed', 'false');
    card.removeAttribute('aria-current');
    // HOW A FACE LEARNS IT MUST SAY LESS AGAIN. A card's presentation level
    // (src/model/cardFields.js) is `focus` while it is lit and its floor when
    // it is not, so the two cards whose level changed on any selection are
    // exactly the one newly lit and the one the store has just doused — and
    // the store hands us that second one by calling this. The event is fired
    // ON THE CARD ITSELF, so the face that repaints is that card and no other:
    // dev deliberately deleted the `document.querySelectorAll` sweep this
    // would otherwise grow back (see the header of cardSelection.js), and a
    // sweep is also how a card removed from the DOM kept being reconciled.
    card.dispatchEvent(new CustomEvent('cardinspectiondouse'));
  };
  const select = () => {
    lightCard(identity, douse);
    card.classList.add('inspection-selected');
    setAttr(card, 'aria-pressed', 'true');
    setAttr(card, 'aria-current', 'true');
    card.dispatchEvent(new CustomEvent('cardinspectionselect', { bubbles: true }));
  };
  // A HOLD THAT BECOMES A DRAG TAKES ITS LIGHT BACK. A combat card's hold
  // lights this card from pointer-down (combat.js dispatches 'cardholdstart'
  // at once, so the fill is visible from the first frame). A press that then
  // crosses the drag slop was never a selection: the light the hold lent is
  // put out again, and a card lit before the press keeps it, as a drag has
  // never undone a choice already made.
  let litByHold = false;
  card.addEventListener('cardholdstart', () => { litByHold = litCard() !== identity; select(); });
  card.addEventListener('carddragstart', () => { if (litByHold && litCard() === identity) clearSelection(); litByHold = false; });
  card.addEventListener('pointerup', () => { litByHold = false; });
  card.addEventListener('pointercancel', () => { litByHold = false; });
  card.addEventListener('cardinspectionrequest', () => { select(); });
  // THE CARD IS ITS OWN DOOR; ONLY THE COMBAT HAND HAS AN (i) BADGE (owner, 2026-11-03: "inspect
  // is still on the cards" ... "remove the (i) entirely"). Reading is something
  // you do TO a selected card, so it spends the selecting beat rather than
  // resetting it: the next tap on the face is still the action's (the old
  // button did the same, and a reset swallowed that tap as a fresh selection).
  // Right-click and the I key on a focused card open the reading on every
  // surface; a read-only face opens on a plain click or tap; the combat hand
  // also has its press-and-hold (holdconfirm.js armInspect).
  const read = (opener = card) => {
    spendSelectingBeat(identity, douse);
    select(); open(opener);
  };
  if (info) {
    info.addEventListener('click', event => {
      event.preventDefault(); event.stopImmediatePropagation();
      read(info);
    });
  }
  card.setAttribute('aria-keyshortcuts', 'I');
  card.addEventListener('contextmenu', event => {
    if (event.target?.closest?.('input, textarea, select')) return;
    event.preventDefault();
    // A touch long-press raises this event too. Where armInspect owns the press its hold is the
    // reading; a card with the (i) badge (the combat hand) is read through the badge alone, so a
    // long press there selects and never inspects by accident.
    // The press-and-hold below is the reading there, so the browser's own long-press menu is refused too.
    if ((event.pointerType === 'touch' || (info && touch)) && (card.dataset.inspect || info)) { event.preventDefault(); if (info) event.stopPropagation(); return; }
    event.stopPropagation(); read();
  });
  card.addEventListener('keydown', event => {
    if (event.target !== card || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key !== 'i' && event.key !== 'I') return;
    event.preventDefault(); event.stopPropagation(); read();
  });
  // A REBUILT CARD ADOPTS THE SELECTION IT ALREADY HELD.
  //
  // Selection is keyed by LOGICAL identity precisely so it survives a host
  // re-render — that is the store's stated contract, and it is what lets a
  // screen repaint its grid without losing the player's choice. But the store
  // also holds the previous card's `douse`, closed over a node that the
  // rebuild has just detached. So the replacement read as lit (its level
  // resolved to `focus`) while carrying none of the selected classes, and
  // lighting a different card only doused the detached ghost — leaving the
  // replacement stuck in the focused presentation with no way out.
  //
  // Re-registering here is the fix that keeps the contract rather than
  // trading it away: clearing the selection before a rebuild would fix the
  // stuck card by discarding the very thing identity-keying exists to
  // preserve. `lightCard` replaces the douse for an already-lit id and keeps
  // its beats, so the count a player has spent survives the repaint too.
  //
  // THE STORE HOLDS ONE DOUSE PER IDENTITY, and this makes that visible rather
  // than causing it. Where several LIVE cards share one identity — the creation
  // screen's left and right hand pickers offer the same pieces, and a shop's
  // faces can fall through to `title` — every one of them lights here, and only
  // the last to bind owns the douse, so the others keep the glow until they are
  // rebuilt. That is the pre-existing shape of a page-wide store keyed by
  // identity, unchanged by this block and reproducible without it; scoping
  // selection per grid is the fix for it and is its own question.
  if (litCard() === identity) {
    lightCard(identity, douse);
    card.classList.add('inspection-selected');
    setAttr(card, 'aria-pressed', 'true');
    setAttr(card, 'aria-current', 'true');
  }
  if (info) card.append(info);
  card.addEventListener('pointerdown', event => { touch = event.pointerType === 'touch'; });
  // PRESS AND HOLD READS THE CARD (owner, 2026-11-20: "inspect should work after pressing and holding the
  // target"). A still press past HOLD_INSPECT_MS opens the same door as the (i), right-click and I; moving past
  // the 12 px drag slop, a drag starting, or letting go first abandons it, so taps and drags are untouched. The
  // combat hand's own hold selects first (its Hold to confirm duration) and this one reads after it. Where armInspect owns
  // the press (a hand with the zoom hold) its zoomed copy is the reading and this stands aside. The click that
  // follows a completed read is swallowed once, so a read never becomes a select or a play.
  let hold = null;
  let swallowClick = false;
  const endHold = () => { if (hold) { clearTimeout(hold.timer); hold = null; } };
  const fireHold = () => {
    if (!hold) return;
    // The card's own hold is still filling (a settle, or a slow dial): read once it has completed.
    if (card.dataset.hold === 'holding' && performance.now() - hold.at < HOLD_INSPECT_MAX_WAIT_MS) { hold.timer = setTimeout(fireHold, HOLD_INSPECT_RETRY_MS); return; }
    hold = null;
    if (!card.isConnected || ['pending', 'open'].includes(card.dataset.inspect)) return;
    swallowClick = true;
    read();
  };
  card.addEventListener('pointerdown', event => {
    endHold();
    swallowClick = false;
    if (event.button !== 0 || event.target?.closest?.('.card-info-button, input, textarea, select')) return;
    const { clientX: x, clientY: y } = event;
    hold = { x, y, at: performance.now(), timer: setTimeout(fireHold, HoldInspectDelay(card)) };
  });
  card.addEventListener('pointermove', event => {
    if (hold && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > HOLD_INSPECT_SLOP_PX) endHold();
  });
  for (const type of ['pointerup', 'pointercancel', 'carddragstart', 'pointerleave', 'lostpointercapture']) card.addEventListener(type, endHold);
  // Only the pointer's own trailing click is swallowed. The press that read usually ends on the modal, so no click
  // may follow at all; the flag then waits for this card's next pointerdown (which clears it), and a controller's
  // synthetic click (detail 0) is never the one eaten.
  card.addEventListener('click', event => {
    if (!swallowClick || !(event.detail > 0)) return;
    swallowClick = false;
    event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  card.addEventListener('click', event => {
    if (event.target === info) return;
    select();
    // A read-only face has no act to protect: a click or a tap reads it.
    if (readOnly) { event.preventDefault(); event.stopPropagation(); open(card); return; }
    if (touch) {
      const touchTaps = countBeat(identity, douse);
      // TWO TAPS, AND THE SECOND ONE IS THE ACTION'S (Constantine, 2026-09-12):
      // THE FIRST TAP SELECTS AND NOTHING ELSE; every tap after it on the SAME
      // card reaches the host's own handler. A press-and-hold is unaffected: it
      // never came through `click` at all.
      //
      // `actionOwnsTouch` survives for the surfaces with no selecting beat to
      // spend (a card in the combat hand, the reward chooser whose click only
      // selects); `touchSelectionSafe` still lets a card whose act needs a
      // target keep its first tap.
      if (!actionOwnsTouch && touchTaps === 1 && !touchSelectionSafe) {
        // The selecting tap cannot reach buy, equip, burn or play handlers.
        event.preventDefault(); event.stopImmediatePropagation();
      }
    }
  });
  if (readOnly) {
    card.tabIndex = 0;
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', `${title}. Click, tap or press Enter to inspect.`);
    card.addEventListener('keydown', event => {
      if (event.target !== card || !['Enter', ' '].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation(); select(); open(card);
    });
  }
  return info;
}
