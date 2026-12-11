import { CardMounts, TagCardView } from '../components/cardViews.js';
import { FaceCostProfile } from '../../model/faceCosts.js';
import { cardCutoutUrl } from '../layeredCardArt.js';
import { matchViewMedia } from '../viewViewport.js';
import { anchorLocalBox } from '../fx.js';
import { progressionTip } from '../components/progressionCards.js';
// src/ui/screens/deckEditor.js — the deck editor (SPEC §14.1 UX), mounted over
// whatever opened it: the Armoury or an eligible Rest screen.
//
// THE SCREEN DECIDES NOTHING. Every row, count, refusal and disabled state is
// read off `deckEditorModel` (ui/models/DeckEditorModel.js), and every change
// goes through the session `openDeckEdit` returns, which in turn goes through
// model/deckRules.js. Cancel is the session's `cancel()` — `cancelDeckEdit`
// over the snapshot `beginDeckEdit` took when this screen opened — so the two
// piles, the attack-slot allocation and the mint counter come back exactly.
//
// EVERY DRAG HAS TWO TWINS (SPEC §14.1 UX). A card moves by:
//   · the selected card's explicit Add / Remove action (a row tap inspects),
//   · the row's own ＋ or － button,
//   · a drag, on pointer events so a finger drags as well as a mouse,
//   · the keyboard: + adds the focused tile, − or Delete removes the focused
//     row, `[` / `]` switch panes, the Deck key cycles the filters, the End
//     Turn key picks a row up and ▲/▼ place it, Menu is Done, Esc is Cancel;
//   · the pad, through the same bindings: the D-pad moves the focus cursor,
//     LB/RB switch panes, A activates, X picks up, Y cycles the filters, B
//     cancels and Start confirms (§7.3).
// Reordering (Play in deck order only) is a drag onto another row, the row's
// ▲/▼ buttons, or a pick-up with X / the End Turn key.
//
// It is a `.modal-veil`, so input.js scopes the focus cursor to it and the
// map's own hotkeys stand down while it is open (components/veil.js).

import { el, button } from '../kit/index.js';
import { BindModalDismiss, ModalFooter, ModalHead } from '../components/modalShell.js';
import { OpenConfirmationModal, CloseConfirmationModal } from '../components/confirmationModal.js';
import { markUiComponent, UI_COMPONENTS as UI } from '../components/uiComponents.js';
import { actionLabel, focusElement, matchAction, setInputGate, setTabRing } from '../input.js';
import { DECK_PANES, deckEditorModel, deckEditorView, deckVariantKey, nextFilterPreset, openDeckEdit, rankZeroLabelId } from '../models/DeckEditorModel.js';
import { t, UiFullText } from '../strings.js';
import { renderCard, cardPlainText, cardDetailHtml, scheduleCardFits, CardInspectorFlavor } from '../components/card.js';
import { resolveCard } from '../../model/registries.js';
import { combatCardRange, combatProfileFor } from '../../model/combatCardProfile.js';
import { cardCategorySigilHtml } from '../components/cardTagSymbols.js';
import { sigilHtml } from '../components/combatSigilView.js';
import { cardClassification } from '../../model/cardClassification.js';
import { playingCardModel, playingCardDefinition, CardPresentationSigils } from '../../model/playingCard.js';
import { TriangleSubtype } from '../../model/cardStanceSigils.js';
import { playingCardArt, cardArtFallbacks } from '../cardArtwork.js';
import { cardArtLayersHtml, bindCardComponentFailures } from '../cardArtLayers.js';
import { registerCardArtRefresh } from '../cardArtStyle.js';
import { assetUrl } from '../assetmap.js';
import { markArtPlaceholder } from '../artFallback.js';
import { cardShape, cardShapeCssProperties, cardLevelWidthCss } from '../models/CardSizeModel.js';
import { keywordExplanations } from '../components/tooltipGlossary.js';
import { deckCardAnimationPreview } from '../components/deckCardAnimationPreview.js';
import { deckEditorCollectionRows } from '../models/deckEditorCollectionRows.js';
import { deckEditorCosts, deckEditorResourceGroups } from '../models/deckEditorCosts.js';
import { MarkSelected } from '../selection.js';
import { PatchChildren } from '../keyedPatch.js';

// Standard-mapping pad buttons the editor reads directly while a row is held
// (input.js hands every other press to the focus cursor and the bindings).
const PAD = Object.freeze({ a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, start: 9, up: 12, down: 13 });
// How far (CSS px) a press travels before it is a drag rather than a tap, and
// how long a finger holds still before it may drag (so a swipe still scrolls).
const DRAG_SLOP = 10;
const DRAG_HOLD_MS = 250;

/**
 * mountDeckEditor(host, { registries, run, settings, onDone, onCancel }) →
 * { root, dispatch(input), close() }.
 *
 * `onDone()` runs after a confirmed edit (the host persists and re-mounts what
 * was under the editor); `onCancel()` after the edit has been undone. `dispatch`
 * takes the normalized record input.js's gate sees — `{ family: 'keyboard',
 * key }` or `{ family: 'controller', button }` — and performs exactly what the
 * real key or button does, so a test drives the same path a player does.
 */
// ONE EDITOR AT A TIME. A second door pressed while one stands (a doubled
// Enter, a stray tap) gets the live editor back: a second session would take
// its snapshot mid-edit, and cancelling the stale one would undo a confirm.
let liveEditor = null;

// Text search is off for now (owner, 2026-10-11): the search inputs are not
// rendered unless a mount passes `search: true`. The filter code stays so the
// search comes back by flipping that one option.
// What names a node across redraws: a card tile's key, a deck row's instance, a pane, a list, a fold group.
// The art loader stamps and clears these after a card face is inserted, so a fresh face and a live one differ in them alone.
const PATCH_IGNORED = ['data-art-placeholder'];
// A card's art well refreshes itself (placeholder, outline, then the loaded art), so it is compared by its place only.
const PATCH_OPAQUE = ['data-card-art-refresh'];
const PATCH_CONTAINERS = new Set(['panes', 'pane', 'bar', 'list', 'group']);
function patchKey(node) {
  const has = (name) => node.classList?.contains?.(name);
  if (has('deck-editor-item')) {
    if (node.dataset.key) return `tile:${node.dataset.key}`;
    return node.dataset.instanceId ? `row:${node.dataset.instanceId}` : null;
  }
  if (has('deck-editor-pane')) return `pane:${node.dataset.pane}`;
  if (has('deck-editor-panes')) return 'panes';
  if (has('deck-editor-pane-bar')) return 'bar';
  if (has('deck-editor-list')) return 'list';
  if (has('deck-editor-group')) return `group:${node.children?.[0]?.dataset?.focusKey || ''}`;
  return null;
}

export function mountDeckEditor(host, { registries, run, settings = {}, onDone = null, onCancel = null, onNavigate = null, onOrderChange = null, focusCard = null, backLabel = '', dragHoldMs = DRAG_HOLD_MS, search: searchEnabled = false }) {
  if (liveEditor && liveEditor.root.isConnected && !liveEditor.session.closed) return liveEditor;
  const session = openDeckEdit(registries, run, settings);
  let view = deckEditorView({});
  let pane = 'collection';
  let held = null; // instanceId of the deck row picked up for reordering
  let focusKey = null;
  let pendingRemovalFocus = null;
  let notice = '';
  let model = null;
  let releaseGate = null;
  let selected = null;
  // The card a reward just handed over starts selected (once), so the player sees it first.
  let focusKeyOnce = focusCard ? `card:${deckVariantKey(focusCard)}` : null;
  if (focusKeyOnce) focusKey = `tile:${focusKeyOnce}`; // focus follows, or the first tile's focus would steal the selection
  let inspected = null;
  let query = '';
  let mobileView = 'collection';
  let inspectOrigin = 'collection';
  let filtersOpen = false;
  let deckQuery = '';
  let deckDisplay = 'list';
  const foldedTypes = new Set();
  let success = '';
  let animationPreview = null;
  let animationPaused = false;
  let animationVisible = false;
  let closeConfirmationOpen = false;
  let previewFitObserver = null;


  const root = el('div', { class: 'modal-veil deck-editor-veil' });
  const panel = el('section', {
    class: 'deck-editor deck-editor-reading-desk', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'deck-editor-title',
  });
  root.appendChild(panel);
  panel.style.setProperty('--deck-cost-count', String(deckEditorResourceGroups().length));
  markUiComponent(root, UI.deckEditor);
  host.appendChild(root);

  // ---- rendering ------------------------------------------------------------
  const focusable = (node, key) => {
    node.dataset.focusKey = key;
    node.dataset.focusable = 'true';
    const remember = () => { focusKey = key; pane = node.closest?.('[data-pane]')?.dataset.pane || pane; };
    node.addEventListener('gpfocus', remember);
    node.addEventListener('focus', () => { remember(); focusElement(node); });
    return node;
  };

  const chip = (label, on, onClick, key) => {
    const node = el('button', {
      type: 'button', class: `deck-editor-chip${on ? ' on' : ''}`, 'aria-pressed': on ? 'true' : 'false', text: label,
    });
    node.addEventListener('click', onClick);
    return focusable(node, key);
  };

  function header() {
    const counter = el('p', {
      class: 'deck-editor-counter', role: 'status', 'aria-live': 'polite', 'aria-invalid': model.counter.outOfBounds ? 'true' : 'false',
      dataset: { state: model.counter.outOfBounds ? 'out' : 'ok' }, title: UiFullText('deckEditor.counter', null),
      text: model.counter.text,
    });
    const curve = el('div', { class: 'deck-editor-curve', role: 'img', 'aria-label': UiFullText('deckEditor.curve') });
    for (const bar of model.curve) {
      curve.appendChild(el('span', {
        class: 'deck-editor-curve-bar', dataset: { bucket: bar.bucket, count: bar.count },
        title: UiFullText('deckEditor.curve.bar', { bucket: bar.bucket, count: bar.count }),
        style: { '--share': bar.share.toFixed(3) },
      }, [
        el('span', { class: 'deck-editor-curve-fill', 'aria-hidden': 'true' }),
        el('span', { class: 'deck-editor-curve-label', text: t('deckEditor.curve.bar', { bucket: bar.bucket, count: bar.count }) }),
      ]));
    }
    return el('header', { class: 'deck-editor-head' }, [
      el('div', {}, [
        el('h2', { id: 'deck-editor-title', class: 'deck-editor-title', text: t('deckEditor.readingDesk') }),
      ]),
      el('span', { class: 'deck-editor-class',
        text: `${registries.classes.get(run.class)?.name || run.class}${model.adept ? ` · ${model.adept.label}` : ''}`,
        title: model.adept ? `Unlimited pristine copies of collected ${model.adept.kind} cards.` : null }),
      counter,
      curve,
    ]);
  }

  function tools() {
    const f = model.filters;
    const toggle = (group, id) => () => {
      const list = view.filters[group];
      const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
      view = deckEditorView({ ...view, filters: { ...view.filters, [group]: next } });
      draw();
    };
    const filterChips = [
      ...f.type.map((c) => chip(c.label, c.on, toggle('type', c.id), `filter:type:${c.id}`)),
      ...f.cost.map((c) => chip(c.label, c.on, toggle('cost', c.id), `filter:cost:${c.id}`)),
      ...f.source.map((c) => chip(c.label, c.on, toggle('source', c.id), `filter:source:${c.id}`)),
      chip(f.upgraded.label, f.upgraded.on, () => {
        view = deckEditorView({ ...view, filters: { ...view.filters, upgraded: !view.filters.upgraded } });
        draw();
      }, 'filter:upgraded'),
    ];
    const sortChips = model.sorts.map((s) => chip(s.label, s.on, () => {
      view = deckEditorView({ ...view, sort: s.id });
      // Choosing a sort (Sort restores the default) ends the manual drag order.
      if (run.deckEditorOrder) { delete run.deckEditorOrder; onOrderChange?.(null); }
      draw();
    }, `sort:${s.id}`));
    const details = el('details', { class: 'deck-editor-tools', open: filtersOpen }, [
      // A small icon button (owner, 2026-11-15); the word stays for assistive technology and the tooltip.
      el('summary', { title: t('deckEditor.filters'), 'aria-label': t('deckEditor.filters'), class: 'deck-editor-filter-toggle' }, [
        el('span', { class: 'deck-editor-filter-glyph', 'aria-hidden': 'true', html: '<svg viewBox="0 0 16 16" width="16" height="16" focusable="false"><path d="M1.5 2.5h13L9.5 8.8V14l-3-1.7V8.8z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>' }),
        el('span', { class: 'sr-only', text: t('deckEditor.filters') }),
      ]),
      el('div', { class: 'deck-editor-chips', role: 'group', 'aria-label': t('deckEditor.filters') }, [
        el('span', { class: 'deck-editor-chips-label', text: t('deckEditor.filters') }), ...filterChips,
      ]),
      // Under Play in deck order the deck's order IS the arrangement, so no
      // sort is offered (a sort chip that did nothing to the deck would lie).
      model.ordered ? null : el('div', { class: 'deck-editor-chips', role: 'group', 'aria-label': t('deckEditor.sort') }, [
        el('span', { class: 'deck-editor-chips-label', text: t('deckEditor.sort') }), ...sortChips,
      ]),
    ]);
    details.addEventListener('toggle', () => { filtersOpen = details.open; });
    return details;
  }

  function rulesFor(row) {
    return cardPlainText(registries, row.ref, { rules: run });
  }

  function artwork(row, large = false) {
    const well = el('span', {class:'deck-editor-art', 'aria-hidden':'true'});
    Object.assign(well.style, {position:'relative',overflow:'hidden',display:'block',isolation:'isolate'});
    const paint = () => {
      const art = playingCardArt(row.ref, {large, definition:combatDef(row), registries});
      well.dataset.cardArt=art?.kind||'outline';
      const img = el('img', {src:art?(art.componentArt?cardCutoutUrl(art.path):assetUrl(art.path)):'',alt:'',draggable:'false'});
      Object.assign(img.style, {width:'100%',height:'100%',objectFit:art?.fit||(art?.kind==='outline'?'contain':'cover'),objectPosition:art?.position||'center',filter:art?.filter||''});
      well.classList.toggle('outline', art?.kind==='outline');
      well.replaceChildren(img);
      if(art)well.insertAdjacentHTML('beforeend',cardArtLayersHtml(art));
      const fallbacks=cardArtFallbacks(row.ref,art,{large});
      img.addEventListener('error',()=>{
        markArtPlaceholder(well, paint);
        const next=fallbacks.shift();
        well.querySelectorAll('[data-card-art-layers]').forEach(node=>node.remove());
        if(!next){img.hidden=true;return;}
        well.dataset.cardArt=next.kind;
        well.classList.toggle('outline',next.kind==='outline');
        Object.assign(img.style,{filter:'',objectFit:next.fit||(next.extended?'cover':'contain'),objectPosition:next.position||'center'});
        img.src=assetUrl(next.path);
      });
      bindCardComponentFailures(well, img);
    };
    paint();
    registerCardArtRefresh(well,paint);
    return well;
  }

  const selectionKey = (row, source) => source === 'collection' ? row.key : row.groupKey;
  function select(row, source, open = false) {
    if (source === 'collection' && row.equipmentEligible === false) return;
    // The same card selected again (a click after its focus) changes nothing: the inspector stays as it is.
    const unchanged = !open && selected?.key === selectionKey(row, source) && selected.source === source && inspected === selected && selected.row === row;
    if (unchanged) return;
    selected = { key: selectionKey(row, source), source, row };
    inspected = selected;
    inspectOrigin = source;
    if (open) { mobileView = 'inspect'; }
    panel.dataset.mobileView = mobileView;
    MarkSelected(
      panel.querySelectorAll('.deck-editor-main'),
      node => node.dataset.selectionKey === selected.key && node.dataset.selectionSource === source,
      { className: null },
    );
    const inspector = panel.querySelector('.deck-editor-inspector');
    if (inspector) { inspector.parentNode.insertBefore(inspectPane(), inspector); inspector.remove(); }
    syncPanes();
    syncInert();
    if (open && typeof matchMedia === 'function' && matchViewMedia('(max-width: 1000px)').matches) {
      focusNode(panel.querySelector('[data-focus-key="inspect-back"]'));
    }
  }

  function inspectPane() {
    previewFitObserver?.disconnect();
    previewFitObserver = null;
    animationPreview?.dispose();
    animationPreview = null;
    const section = el('section', { class: 'deck-editor-inspector', 'aria-label': t('deckEditor.inspect') });
    // Back returns to the exact source list on every screen size.
    const back = chip(t('deckEditor.back'), false, () => {
      mobileView = inspectOrigin;
      pane = mobileView;
      focusKey = selected ? (inspectOrigin === 'deck' ? `row:${selected.key}` : `tile:${selected.key}`) : null;
      draw();
    }, 'inspect-back');
    back.classList.add('deck-editor-inspect-back');
    section.appendChild(back);
    if (!inspected && !selected) {
      section.appendChild(el('p', { class: 'deck-editor-empty', text: t('deckEditor.empty.collection') }));
      return section;
    }
    const { row, source } = inspected || selected;
    const def = resolveCard(registries, row.ref);
    // Reaction rules version 2: the face shows the run's projected trait chips and trait line.
    const face = renderCard(registries, row.ref, { inspection: false, level: 'inspect',
      definition: combatDef(row), rules: run });
    for (const [key, value] of Object.entries(cardShapeCssProperties())) face.style.setProperty(key, value);
    face.style.setProperty('--deck-inspect-width', cardLevelWidthCss('inspect'));
    face.querySelector('.card-costs')?.replaceChildren(rowCosts(row));
    const flavor = CardInspectorFlavor(def.flavor);
    if (flavor) face.querySelector('.cd-body')?.appendChild(el('p', { class: 'deck-editor-flavor', text: flavor }));
    // The native face keeps its authored shape. Long readings scroll inside
    // their band instead of stretching the whole card; keyboard users can
    // reach that reading without needing to open a second inspection door.
    face.querySelector('.cd-body')?.setAttribute('tabindex', '0');
    // The source determines the only transfer offered. The session moves one
    // instance, even when this row represents several identical copies.
    const fromDeck = source === 'deck';
    const canTransfer = fromDeck ? !!row.removable : !!row.addable;
    const transfer = focusable(button({
      label: t(fromDeck ? 'reward.configured.addToLibrary' : 'deckEditor.addSelected'),
      weight: 'primary', className: 'deck-editor-primary', disabled: !canTransfer,
      attrs: { 'aria-describedby': 'deck-editor-selected-reason' },
    }), fromDeck ? 'selected-remove' : 'selected-add');
    transfer.addEventListener('click', () => {
      if (!canTransfer) return;
      focusKey = 'inspect-back';
      if (fromDeck) remove(row.instanceId);
      else add(row.key);
    });
    const reasons = !canTransfer ? [fromDeck ? row.lockSentence : row.refusal].filter(Boolean) : [];
    const base = row.countText || (source === 'deck' ? t(`deckEditor.source.${row.source}`) : '');
    // The stance rides the selected-reason line, not the card's reading block
    // (where the oversized card face covered it). It follows a refusal too, so
    // the inspector always names the stance.
    const reasonText = [reasons.length ? reasons.join(' ') : base, stanceName(row)].filter(Boolean).join(' · ');
    const showAnimation = animationVisible && (typeof matchMedia !== 'function' || matchViewMedia('(min-width: 1001px)').matches);
    if (showAnimation) animationPreview = deckCardAnimationPreview({ registries, run, ref: row.ref, paused: animationPaused,
      onPaused: paused => { animationPaused = paused; } });
    const previewToggle = focusable(el('input', { type: 'checkbox', checked: animationVisible,
      'aria-label': t('deckEditor.preview.animation') }), 'preview:animation');
    previewToggle.addEventListener('change', () => {
      animationVisible = previewToggle.checked;
      const current = panel.querySelector('.deck-editor-inspector');
      if (current) { current.parentNode.insertBefore(inspectPane(), current); current.remove(); }
      focusNode(panel.querySelector('[data-focus-key="preview:animation"]'));
    });
    const previewControl = el('label', { class: 'deck-editor-preview-toggle' }, [previewToggle,
      el('span', { text: t('deckEditor.preview.animation') })]);
    const details = el('div', { class: 'deck-editor-rules' });
    details.innerHTML = cardDetailHtml(registries, row.ref, { rules: run, definition: combatDef(row) });
    // Keep the effect description before the longer combat explanations. Tags
    // and glossary prose remain available in one expandable reference below.
    const effectText = details.querySelector('.ctext');
    const meta = details.querySelector('.ti-meta');
    if (effectText && meta?.nextSibling) details.insertBefore(effectText, meta.nextSibling);
    const extraTags = details.querySelector('.inspection-tags');
    const sigilReference = details.querySelector('.inspection-sigils');
    const combatReference = [...details.querySelectorAll('.combat-rule-hint')];
    const glossaryEntries = keywordExplanations(registries, rulesFor(row));
    const glossary = extraTags || sigilReference || combatReference.length || glossaryEntries.length ? el('details', { class: 'deck-editor-glossary' }, [
      el('summary', { text: t('deckEditor.rulesAndKeywords') }),
      ...combatReference,
      ...(sigilReference ? [sigilReference] : []),
      ...(extraTags ? [extraTags] : []),
      ...glossaryEntries.map(entry => el('div', { class: 'deck-editor-keyword' }, [
        el('strong', { text: entry.name }), el('p', { text: entry.explanation }),
      ])),
    ]) : null;
    section.append(
      TagCardView(el('div', { class: 'deck-editor-reading' }, [
        el('div', { class: `deck-editor-preview${showAnimation ? ' animation-mode' : ''}` }, [showAnimation ? animationPreview.root : face, previewControl]),
        details,
        ...(glossary ? [glossary] : []),
      ]), CardMounts.deckEditor),
      el('div', { class: 'deck-editor-selected-actions' }, [
        el('p', { id: 'deck-editor-selected-reason', class: 'deck-editor-selected-reason', text: reasonText }),
        el('div', { class: 'deck-editor-selected-buttons' }, [transfer]),
      ]),
    );
    // Fit the preview against the live reading box, including UI zoom. The
    // main effect text and collapsed reference heading own their height first.
    if (!showAnimation && typeof ResizeObserver === 'function') {
      const reading = section.querySelector('.deck-editor-reading');
      const fitPreview = () => {
        if (!section.isConnected || matchViewMedia('(max-width: 1000px)').matches) return;
        const rootFont = parseFloat(getComputedStyle(document.documentElement).fontSize) || 10;
        const referenceHeight = glossary?.querySelector('summary')?.offsetHeight || 0;
        const available = reading.clientHeight - details.offsetHeight - previewControl.offsetHeight - referenceHeight - 3.5 * rootFont;
        const width = Math.floor(Math.min(30 * rootFont, Math.max(22 * rootFont, available * cardShape().ratio)));
        const fittedWidth = `${width}px`;
        if (face.style.getPropertyValue('--deck-preview-fitted-width') === fittedWidth) return;
        face.style.setProperty('--deck-preview-fitted-width', fittedWidth);
        // This observer runs after the render's fit pass. Refit at the new
        // width so names and rules do not keep the larger preview's font.
        scheduleCardFits([face]);
      };
      previewFitObserver = new ResizeObserver(fitPreview);
      previewFitObserver.observe(reading);
      previewFitObserver.observe(details);
      previewFitObserver.observe(previewControl);
    }
    return section;
  }

  // Under the phone inspector the list stays rendered but is not reachable:
  // inert (out of the tab order and the focus cursor) and hidden from assistive
  // tech. The inspector itself is never inert.
  function syncInert() {
    const phone = typeof matchMedia === 'function' && matchViewMedia('(max-width: 1000px)').matches;
    const hide = mobileView === 'inspect' && phone;
    for (const node of panel.querySelectorAll('[data-pane], .deck-editor-toolbar')) {
      if (hide) { node.setAttribute('inert', ''); node.inert = true; node.setAttribute('aria-hidden', 'true'); }
      else { node.removeAttribute('inert'); node.inert = false; node.removeAttribute('aria-hidden'); }
    }
  }

  function syncPanes() {
    const panes = panel.querySelector('.deck-editor-panes');
    if (panes) panes.dataset.active = pane;
  }

  // Both sources must be reachable even without draw-order editing: a deck
  // copy offers Add to library; a library copy offers Add to deck.
  function navigation() {
    const tabs = DECK_PANES.map(source => chip(t(`deckEditor.pane.${source}`), pane === source, () => {
      pane = source;
      mobileView = source;
      focusKey = `mobile:${source}`;
      draw();
    }, `mobile:${source}`));
    return el('nav', { class: 'deck-editor-mobile-tabs', 'aria-label': t('deckEditor.panes.switch') }, tabs);
  }

  // `grouped` is a deck row standing for several copies; a collection tile's
  // own counts are its meta line, never a badge.
  const typeName = row => row.cardCategory[0].toUpperCase() + row.cardCategory.slice(1);
  function rowCosts(row, lead = []) {
    const pools = FaceCostProfile(registries, resolveCard(registries, row.ref));
    return el('span', { class: 'deck-editor-costs' }, [...lead, ...deckEditorCosts(pools).map(({id, label, value, art}) =>
      el('span', { class: `deck-editor-cost resource-${id}${art ? ' illustrated' : ''}`, title: `${label}: ${value}`,
        'aria-label': `${label}: ${value}` }, [
          ...(art ? [el('img', { class: 'deck-editor-resource-icon', src: assetUrl(art), alt: '', draggable: 'false' })] : []),
          el('small', { text: label }), el('span', { class: 'deck-editor-resource-value', text: String(value) }),
        ]))]);
  }
  // The card's stance (owner, 2026-10-11): its combat maneuver when it has one
  // of the six; otherwise what the card is: Spell, Power, Consumable or Skill.
  // Every card names one.
  const MANEUVER_STANCES = ['attack', 'defense', 'evade', 'counter', 'smash', 'sweep'];
  // The definition combat resolves: under expanded combat (v2) a run's spell
  // reach and targeting come from applyCombatExpansionCard, so the editor shows them.
  // One draw resolves each row's definition once: the cache is keyed by the
  // row's ref (what resolveCard reads) and cleared at the start of draw().
  const combatDefCache = new Map();
  const combatDef = (row) => {
    const key = JSON.stringify(row.ref);
    if (!combatDefCache.has(key)) {
      combatDefCache.set(key, playingCardDefinition(registries, row.ref, { rules: run }));
    }
    return combatDefCache.get(key);
  };
  const stanceKey = row => {
    const identity = cardClassification(combatDef(row));
    return identity.stanceType || identity.cardCategory;
  };
  const stanceName = row => {
    const def = combatDef(row);
    const identity = cardClassification(def);
    const presentation = CardPresentationSigils(def, { registries, rules: run });
    const title = value => value[0].toUpperCase() + value.slice(1);
    const stanceWords = TriangleSubtype(presentation)
      ?? (identity.stanceType && title(identity.stanceType));
    return [presentation.displayLabel || title(identity.cardCategory),
      presentation.displayLabel && identity.cardCategory === 'power' ? t('deckEditor.stance.power') : null,
      stanceWords].filter(Boolean).join(' · ');
  };
  const stanceNode = row => el('span', { class: 'deck-editor-stance',
    dataset: { stance: stanceKey(row) }, text: stanceName(row) });
  // The rank the card face prints (its ability rank, else its rank badge). Rank 0
  // has a name: a spell's is Cantrip, a maneuver's is Basic, except a class special's, which is Weapon art.
  const rankNode = (row) => {
    const def = combatDef(row);
    const card = playingCardModel(registries, row.ref, { definition: def, rules: run });
    // An unranked maneuver or spell (the starter Strike and Defend) is rank 0.
    const ranked = card.abilityRank ?? (card.rankBadge ? Number(String(card.rankBadge).replace(/\D+/g, '')) : null);
    const rank = Number.isInteger(ranked) ? ranked
      : (MANEUVER_STANCES.includes(stanceKey(row)) || stanceKey(row) === 'spell' ? 0 : null);
    if (!Number.isInteger(rank)) return null;
    const spell = combatProfileFor(def).camp === 'spell';
    // A rank 0 reward card no longer wears "Reward" over its image: the REWARD tag beside EQUIPPED says it (owner, 2026-11-18).
    const text = rank > 0 ? t('deckEditor.rank', { rank })
      : t(rankZeroLabelId(row.source, spell));
    // Hidden, not removed: the model still reads the badge, and the REWARD tag is the one the player sees.
    return el('span', { class: 'deck-editor-rank', dataset: { rank }, hidden: rank === 0 && !spell && row.source === 'reward', text });
  };
  // Range: the shared rule (combatCardRange in model/combatCardProfile.js) decides
  // which cards show one; the hand's chip reads the same rule.
  const rangeNode = (row) => {
    const range = combatCardRange(combatDef(row), run.rangePolicy?.maxRange);
    return range ? el('span', { class: 'deck-editor-range', dataset: { range }, text: t(`deckEditor.range.${range}`) }) : null;
  };
  // The same tradition icons as the face, before the resource costs.
  const campNode = (row) => {
    const def = combatDef(row);
    const camp = combatProfileFor(def).camp === 'spell' ? 'magical' : 'physical';
    const presentation = CardPresentationSigils(def, { registries, rules: run });
    const traditions = presentation.traditions || [];
    const label = traditions.length ? traditions.map(value => value[0].toUpperCase() + value.slice(1)).join(' and ') : t(`deckEditor.camp.${camp}`);
    const node = el('span', { class: 'deck-editor-camp', dataset: { camp, traditions: traditions.join(' ') }, role: 'img', title: traditions.length ? label : UiFullText(`deckEditor.camp.${camp}`), 'aria-label': label });
    node.innerHTML = traditions.length ? traditions.map(id => sigilHtml(id, 'tradition')).join('')
      : cardCategorySigilHtml(camp === 'magical' ? 'spell' : 'physical');
    return node;
  };
  const tileCosts = (row) => rowCosts(row, [campNode(row)]);
  // EQUIPPED (green: the card is in the deck), REWARD (a card collected during the run, never a starter) and ART (a weapon
  // art, in red), right-justified above the count. Deck rows are all in the deck, so they carry no EQUIPPED.
  const tagsNode = (row, equipped) => {
    const tags = [
      equipped ? ['equipped', t('deckEditor.tag.equipped')] : null,
      row.rewardTag ? ['reward', t('deckEditor.tag.reward')] : null,
      row.artTag ? ['art', t('deckEditor.tag.art')] : null,
    ].filter(Boolean);
    if (!tags.length) return null;
    return el('span', { class: 'deck-editor-tags' }, tags.map(([kind, text]) => el('span', { class: `deck-editor-tag ${kind}`, dataset: { tag: kind }, text })));
  };
  const cardFace = (row, extra, grouped = false, illustrated = !grouped) => [
    illustrated ? artwork(row) : null,
    el('span', { class: 'deck-editor-grip', 'aria-hidden': 'true', text: '⠿' }),
    tileCosts(row),
    rankNode(row),
    el('span', { class: 'deck-editor-heading' }, [
      el('span', { class: 'deck-editor-name', text: row.name }),
      stanceNode(row),
      rangeNode(row),
    ].filter(Boolean)),
    row.equipmentEligible === false ? el('span', { class: 'deck-editor-meta', text: t('deckEditor.equipmentNotFound') }) : null,
    el('span', { class: 'deck-editor-row-rules', text: rulesFor(row) }),
    tagsNode(row, !grouped && row.inDeck > 0),
    // Unordered, a deck row stands for every copy of its variant (SPEC §14.7).
    el('span', { class: 'deck-editor-count', title: extra, text: t('deckEditor.count', { count: grouped ? row.count : row.inDeck || 0 }) }),
  ].filter(Boolean);

  // The card's entire reading surface opens Inspect on the first activation.
  // The separate stepper buttons retain their own single-copy actions.
  function artOpens(main, row, source) {
    main.addEventListener('click', () => select(row, source, true));
    main.addEventListener('contextmenu', (event) => { event.preventDefault(); select(row, source, true); });
    main.addEventListener('keydown', (event) => {
      if ((event.key === 'i' || event.key === 'I') && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); select(row, source, true); }
    });
  }

  // The stepper's copy count, computed once: in deck, and owned (a basic is
  // unlimited; a kept set-aside tile owns its deck copies plus its sideboard copies).
  // The visible text and the spoken label both read these same numbers.
  function stepperCount(tile) {
    const kept = tile.key.startsWith('kept:');
    const inDeck = tile.inDeck;
    const owned = tile.totalOwned ?? (kept ? tile.inDeck + tile.owned : tile.owned);
    return { inDeck, owned, unlimited: !!tile.unlimited };
  }
  const stepperText = (count) => (count.unlimited ? t('deckEditor.stepperCount.unlimited', { inDeck: count.inDeck })
    : t('deckEditor.stepperCount', { inDeck: count.inDeck, owned: count.owned }));
  const stepperSpoken = (count) => (count.unlimited ? UiFullText('deckEditor.stepperCount.unlimited', { inDeck: count.inDeck })
    : UiFullText('deckEditor.stepperCount', { inDeck: count.inDeck, owned: count.owned }));

  // A search box is built once and reused by every redraw, so the text, the caret and focus stay in the one input
  // the player is typing into (a fresh input would carry its starting value and be swapped in by the patch).
  const searchBoxes = new Map();
  function searchBox(focusKeyName, labelKey, value, onQuery) {
    if (!searchEnabled) return null;
    if (searchBoxes.has(focusKeyName)) return searchBoxes.get(focusKeyName);
    const input = focusable(el('input', { type: 'search', class: 'deck-editor-search', placeholder: t(labelKey), 'aria-label': t(labelKey), value }), focusKeyName);
    input.addEventListener('input', () => {
      onQuery(input.value);
      const caret = input.selectionStart;
      draw();
      input.focus();
      try { input.setSelectionRange(caret, caret); } catch { /* search selection varies by browser */ }
    });
    searchBoxes.set(focusKeyName, input);
    return input;
  }

  function collectionPane() {
    const search = searchBox('search', 'deckEditor.search', query, value => { query = value; });
    const list = el('div', { class: 'deck-editor-list', role: 'list' });
    const rows = model.collection.filter(row => `${row.name} ${rulesFor(row)}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
    for (const tile of rows) {
      const main = focusable(el('button', {
        type: 'button', class: 'deck-editor-main', disabled: tile.equipmentEligible === false, dataset: { action: 'add', key: tile.key, illustrated: 'true' },
        'aria-label': t('deckEditor.inspectNamed', { name: tile.name }),
        'aria-pressed': String(selected?.source === 'collection' && selected.key === tile.key),
      }, cardFace(tile, tile.countText)), `tile:${tile.key}`);
      main.dataset.selectionKey = tile.key;
      main.dataset.selectionSource = 'collection';
      main.addEventListener('focus', () => select(tile, 'collection'));
      main.addEventListener('gpfocus', () => select(tile, 'collection'));
      artOpens(main, tile, 'collection');
      const plus = focusable(el('button', {
        type: 'button', class: 'deck-editor-step', disabled: tile.equipmentEligible === false, dataset: { action: 'add', key: tile.key },
        'aria-label': UiFullText('deckEditor.add', { name: tile.name }), 'aria-disabled': tile.addable ? 'false' : 'true',
        text: t('deckEditor.add', { name: tile.name }),
      }), `tile-add:${tile.key}`);
      plus.addEventListener('click', () => { focusKey = plus.dataset.focusKey; add(tile.key); });
      // The attribute stepper: － takes the tile's last deck copy, the count is
      // how many copies the deck holds, ＋ adds one.
      const minus = focusable(el('button', {
        type: 'button', class: 'deck-editor-step', disabled: !tile.removable, dataset: { action: 'remove', key: tile.key },
        'aria-label': UiFullText('deckEditor.remove', { name: tile.name }), 'aria-disabled': tile.removable ? 'false' : 'true',
        text: t('deckEditor.remove', { name: tile.name }),
      }), `tile-remove:${tile.key}`);
      minus.addEventListener('click', () => { if (tile.removable) { focusKey = minus.dataset.focusKey; remove(tile.removeInstanceId); } });
      list.appendChild(el('div', {
        class: `deck-editor-item deck-editor-tile${tile.addable ? '' : ' spent'}${tile.equipmentEligible === false ? ' equipment-missing' : ''}`, role: 'listitem',
        dataset: { key: tile.key, source: tile.source, unlimited: tile.unlimited ? 'true' : 'false', inDeck: tile.inDeck > 0 ? 'true' : 'false' },
      }, [main, el('div', { class: 'deck-editor-actions' }, [
        minus, (() => {
          const count = stepperCount(tile);
          return el('span', { class: 'deck-editor-stepper-count', text: stepperText(count), title: stepperSpoken(count), 'aria-label': stepperSpoken(count) });
        })(), plus,
      ])]));
    }
    if (!rows.length) list.appendChild(el('p', { class: 'deck-editor-empty', text: t('deckEditor.empty.collection') }));
    return paneSection('collection', '', list, [
      tools(),
      search,
    ]);
  }

  function deckPane() {
    const list = el('div', { class: `deck-editor-list deck-editor-display-${deckDisplay}`, role: 'list' });
    const rows = model.deck.filter(row => `${row.name} ${rulesFor(row)}`.toLocaleLowerCase().includes(deckQuery.trim().toLocaleLowerCase()));
    const groups = new Map();
    for (const row of rows) {
      const main = focusable(el('button', {
        type: 'button', class: 'deck-editor-main', dataset: { action: 'remove', instanceId: row.instanceId, illustrated: String(deckDisplay === 'cards') },
        'aria-label': t('deckEditor.inspectNamed', { name: row.name }),
        'aria-pressed': String(selected?.source === 'deck' && selected.key === row.groupKey),
      }, cardFace(row, row.locked ? row.lockText : t(`deckEditor.source.${row.source}`), true, deckDisplay === 'cards')), `row:${row.groupKey}`);
      main.dataset.selectionKey = row.groupKey;
      main.dataset.selectionSource = 'deck';
      main.addEventListener('focus', () => select(row, 'deck'));
      main.addEventListener('gpfocus', () => select(row, 'deck'));
      artOpens(main, row, 'deck');
      const item = el('div', {
        class: `deck-editor-item deck-editor-row${row.locked ? ' locked' : ''}${held === row.instanceId ? ' held' : ''}`, role: 'listitem',
        dataset: { instanceId: row.instanceId, source: row.source },
      }, [main]);
      const actions = el('div', { class: 'deck-editor-actions' });
      item.appendChild(actions);
      if (model.ordered) {
        for (const [dir, id, can] of [[-1, 'deckEditor.up', row.canUp], [1, 'deckEditor.down', row.canDown]]) {
          const step = focusable(el('button', {
            type: 'button', class: 'deck-editor-step deck-editor-order', dataset: { action: dir < 0 ? 'up' : 'down', instanceId: row.instanceId },
            'aria-label': UiFullText(id, { name: row.name }), 'aria-disabled': can ? 'false' : 'true', text: t(id, { name: row.name }),
          }), `row-${dir < 0 ? 'up' : 'down'}:${row.instanceId}`);
          step.addEventListener('click', () => { if (can) { session.move(row.instanceId, dir); draw(); } });
          actions.appendChild(step);
        }
        const pick = focusable(el('button', {
          type: 'button', class: 'deck-editor-step deck-editor-pick', dataset: { action: 'pick', instanceId: row.instanceId },
          'aria-label': UiFullText('deckEditor.pickUp', { name: row.name }), 'aria-pressed': held === row.instanceId ? 'true' : 'false',
          text: t('deckEditor.pickUp', { name: row.name }),
        }), `row-pick:${row.instanceId}`);
        pick.addEventListener('click', () => togglePick(row.instanceId));
        actions.appendChild(pick);
      }
      const minus = focusable(el('button', {
        type: 'button', class: 'deck-editor-step', dataset: { action: 'remove', instanceId: row.instanceId },
        'aria-label': row.locked ? row.lockSentence : UiFullText('deckEditor.remove', { name: row.name }),
        'aria-disabled': row.removable ? 'false' : 'true', text: t('deckEditor.remove', { name: row.name }),
      }), `row-remove:${row.groupKey}`);
      minus.addEventListener('click', () => remove(row.instanceId));
      actions.appendChild(minus);
      if (model.ordered) list.appendChild(item);
      else {
        if (!groups.has(row.cardCategory)) groups.set(row.cardCategory, []);
        groups.get(row.cardCategory).push({ row, item });
      }
    }
    for (const [type, entries] of groups) {
      const details = el('details', { class: 'deck-editor-group', open: !foldedTypes.has(type) }, [
        focusable(el('summary', { text: `${typeName(entries[0].row)} · ${entries.reduce((sum, entry) => sum + entry.row.count, 0)}` }), `group:${type}`),
        ...entries.map(entry => entry.item),
      ]);
      details.addEventListener('toggle', () => { if (details.open) foldedTypes.delete(type); else foldedTypes.add(type); });
      list.appendChild(details);
    }
    if (!rows.length) list.appendChild(el('p', { class: 'deck-editor-empty', text: t('deckEditor.empty.deck') }));
    const search = searchBox('deck-search', 'deckEditor.searchDeck', deckQuery, value => { deckQuery = value; });
    const section = paneSection('deck', `${t('deckEditor.pane.deck')} · ${model.counter.count}`, list, [
      ...['list', 'cards'].map(id => chip(t(`deckEditor.display.${id}`), deckDisplay === id, () => { deckDisplay = id; draw(); }, `display:${id}`)),
      search,
    ]);
    section.appendChild(el('div', { class: 'deck-editor-dropwell', text: t('deckEditor.dropHere') }));
    return section;
  }

  // The pane's title and its controls share one row (the bar): the title on
  // the left, the chips after it. A search box, when text search is on, wraps
  // onto the bar's own line.
  function paneSection(id, title, list, controls = []) {
    const section = el('section', {
      class: `deck-editor-pane${pane === id ? ' active' : ''}`, dataset: { pane: id }, 'aria-label': title || t('deckEditor.pane.deck'),
    }, [el('div', { class: 'deck-editor-pane-bar' }, [...(title ? [el('h3', { class: 'deck-editor-pane-title', text: title })] : []), ...controls]), list]);
    return section;
  }

  // ---- the drag (pointer events, so a finger drags too) -----------------------
  //
  // HTML5 drag and drop never fires from a finger, so the drag is built on
  // pointer events for every pointer: press a tile or a row's face, move past
  // DRAG_SLOP, and let go over the target. A tile let go over the deck pane is
  // added; a row let go over the collection pane is taken out; under Play in
  // deck order a row let go over another row takes its place. The target is
  // hit-tested at the release point (document.elementFromPoint). A press that
  // never passes the slop is a TAP and keeps the click path untouched; a drag
  // that happened swallows the click that follows it.
  //
  // A finger must HOLD still for `dragHoldMs` before it may drag, so a swipe
  // still scrolls the lists; once armed, the touchmove that follows is
  // prevented so the browser does not claim the gesture as a scroll. A mouse
  // or a pen drags at once.
  let press = null; // { pointerId, x, y, kind, key, armed, dragging, source, timer }
  let swallowClick = false;
  const payloadOf = (target) => {
    const main = target?.closest?.('.deck-editor-main');
    if (!main || !isInside(main, panel)) return null;
    // Any card can be dragged to a new place in its own list (a manual order); moving it to the other pane (add / remove)
    // still needs the card to be addable / removable, as before.
    const orderKey = main.dataset.selectionKey;
    if (main.dataset.action === 'add') return { kind: 'tile', key: main.dataset.key, source: main, orderKey, movable: !!model.collection.find(row => row.key === main.dataset.key)?.addable };
    if (main.dataset.action === 'remove') return { kind: 'row', key: main.dataset.instanceId, source: main, orderKey, movable: !!(model.deck.find(row => row.instanceId === main.dataset.instanceId)?.removable || model.ordered) };
    return null;
  };
  const clearMarks = () => {
    for (const node of panel.querySelectorAll('.drag-source, .drop-target')) node.classList.remove('drag-source', 'drop-target');
  };
  const dropTargetAt = (x, y, kind) => {
    const hit = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(x, y) : null;
    if (!hit || !isInside(hit, panel)) return null;
    const row = hit.closest?.('.deck-editor-row');
    if (kind === 'row' && model.ordered && row) return { kind: 'row', node: row, instanceId: row.dataset.instanceId };
    // Over another card of the same list: the dragged card takes its place (the manual order).
    const item = hit.closest?.('.deck-editor-item');
    if (item && !model.ordered) {
      const sameList = kind === 'tile' ? item.classList.contains('deck-editor-tile') : item.classList.contains('deck-editor-row');
      const targetKey = item.querySelector?.('.deck-editor-main')?.dataset.selectionKey;
      if (sameList && targetKey) return { kind: 'reorder', node: item, targetKey };
    }
    const inspector = hit.closest?.('.deck-editor-inspector');
    if (inspector) return { kind: 'pane', node: inspector, pane: kind === 'tile' ? 'deck' : 'collection' };
    const paneNode = hit.closest?.('[data-pane]');
    if (!paneNode) return null;
    if (kind === 'tile' && paneNode.dataset.pane === 'deck') return { kind: 'pane', node: paneNode, pane: 'deck' };
    if (kind === 'row' && paneNode.dataset.pane === 'collection') return { kind: 'pane', node: paneNode, pane: 'collection' };
    return null;
  };
  const endPress = () => {
    if (press?.timer) clearTimeout(press.timer);
    press = null;
    clearMarks();
    root.classList.remove('deck-editor-dragging');
  };
  panel.addEventListener('pointerdown', (ev) => {
    if (ev.button != null && ev.button !== 0) return;
    const payload = payloadOf(ev.target);
    if (!payload) return;
    const holdMs = ev.pointerType === 'touch' ? dragHoldMs : 0;
    press = { pointerId: ev.pointerId, x: ev.clientX, y: ev.clientY, ...payload, armed: holdMs <= 0, dragging: false, timer: null };
    if (!press.armed) {
      const armed = press;
      press.timer = setTimeout(() => { if (press === armed) armed.armed = true; }, holdMs);
    }
  });
  panel.addEventListener('pointermove', (ev) => {
    if (!press || ev.pointerId !== press.pointerId) return;
    const moved = Math.hypot(ev.clientX - press.x, ev.clientY - press.y);
    if (!press.dragging) {
      if (moved < DRAG_SLOP) return;
      // A finger that moved before the hold armed it is scrolling, not dragging.
      if (!press.armed) { endPress(); return; }
      press.dragging = true;
      root.classList.add('deck-editor-dragging');
      press.source.closest?.('.deck-editor-item')?.classList.add('drag-source');
    }
    ev.preventDefault?.();
    for (const node of panel.querySelectorAll('.drop-target')) node.classList.remove('drop-target');
    dropTargetAt(ev.clientX, ev.clientY, press.kind)?.node.classList.add('drop-target');
  });
  panel.addEventListener('touchmove', (ev) => { if (press?.armed) ev.preventDefault?.(); }, { passive: false });
  panel.addEventListener('pointerup', (ev) => {
    if (!press || ev.pointerId !== press.pointerId) return;
    const done = press;
    endPress();
    if (!done.dragging) return; // a tap: the click that follows does the work
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 0);
    const target = dropTargetAt(ev.clientX, ev.clientY, done.kind);
    if (!target) return;
    if (target.kind === 'reorder') { reorder(done.kind === 'tile' ? 'collection' : 'deck', done.orderKey, target.targetKey); return; }
    if (!done.movable) return;
    if (target.kind === 'row') {
      if (target.instanceId === done.key) return;
      session.moveTo(done.key, run.deck.findIndex((c) => c.instanceId === target.instanceId));
      draw();
    } else if (target.pane === 'deck') add(done.key);
    else remove(done.key);
  });
  panel.addEventListener('pointercancel', (ev) => { if (press && ev.pointerId === press.pointerId) endPress(); });
  // The click a finished drag leaves behind is not a tap.
  panel.addEventListener('click', (ev) => {
    if (!swallowClick) return;
    swallowClick = false;
    ev.stopPropagation?.();
    ev.stopImmediatePropagation?.();
    ev.preventDefault?.();
  }, true);

  // The manual order (owner, 2026-11-18): the dragged card takes the place of the one it was dropped on, in the list as shown.
  // It is kept on the run (run.deckEditorOrder) so it survives closing the editor and a save; Sort clears it.
  function reorder(list, key, targetKey) {
    if (!key || key === targetKey) return;
    const shown = (list === 'collection' ? model.collection : model.deck).map(row => (list === 'collection' ? row.key : row.groupKey));
    const from = shown.indexOf(key);
    const to = shown.indexOf(targetKey);
    if (from < 0 || to < 0) return;
    const next = shown.filter(k => k !== key);
    next.splice(next.indexOf(targetKey) + (from < to ? 1 : 0), 0, key);
    run.deckEditorOrder = { ...(run.deckEditorOrder || {}), [list]: next };
    onOrderChange?.(run.deckEditorOrder);
    draw();
  }

  function footer() {
    const cancel = button({ label: backLabel || t('deckEditor.cancel'), id: 'deck-editor-cancel', className: 'deck-editor-cancel', attrs: { title: UiFullText('deckEditor.cancel') } });
    const done = button({
      label: t('deckEditor.accept'), weight: 'primary', id: 'deck-editor-done', className: 'deck-editor-done',
      disabled: model.done.disabled, attrs: { title: UiFullText('deckEditor.accept'), 'aria-describedby': 'deck-editor-refusal' },
    });
    done.setAttribute('aria-disabled', model.done.disabled ? 'true' : 'false');
    cancel.addEventListener('click', requestClose);
    done.addEventListener('click', doDone);
    focusable(cancel, 'cancel');
    focusable(done, 'done');
    // The refusal is visible text beside Done (FINISH §6), never only a colour.
    const refusal = el('p', {
      id: 'deck-editor-refusal', class: 'deck-editor-refusal', role: 'status', 'aria-live': 'polite',
      text: notice || model.done.refusal, hidden: !(notice || model.done.refusal),
    });
    const keys = el('p', {
      class: 'deck-editor-keys',
      text: held
        ? t('deckEditor.held', { name: model.deck.find((r) => r.instanceId === held)?.name || '' })
        : t('deckEditor.keys', {
          panes: '[ ]', filter: actionLabel('deck'), move: actionLabel('endTurn'), done: actionLabel('menu'), cancel: actionLabel('cancel'),
        }),
    });
    const foot = ModalFooter({ secondary: [cancel], primary: done, className: 'deck-editor-foot', size: 'medium' });
    return el('div', { class: 'deck-editor-footer' }, [refusal,
      el('div', { class: 'deck-editor-feedback', hidden: !success, role: 'status', 'aria-live': 'polite', text: success }), keys, foot]);
  }

  function draw() {
    combatDefCache.clear();
    const rawModel = deckEditorModel({ registries, run, settings, view });
    model = { ...rawModel, collection: deckEditorCollectionRows({ registries, run, collection: rawModel.collection }) };
    const rows = selected?.source === 'deck' ? model.deck : model.collection;
    const current = selected && rows.find(row => selectionKey(row, selected.source) === selected.key);
    if (current) selected = { ...selected, row: current };
    else if (selected?.source === 'deck' && pendingRemovalFocus?.pane === 'deck' && model.deck.length) {
      const idx = Math.max(0, Math.min(pendingRemovalFocus.index, model.deck.length - 1));
      const row = model.deck[idx];
      selected = row ? { row, source: 'deck', key: selectionKey(row, 'deck') } : null;
    } else {
      const row = (focusKeyOnce && model.collection.find(r => r.key === focusKeyOnce)) || model.collection[0] || model.deck[0];
      focusKeyOnce = null;
      const source = model.collection.length ? 'collection' : 'deck';
      selected = row ? { row, source, key: selectionKey(row, source) } : null;
    }
    if (inspected) {
      const inspectedRows = inspected.source === 'deck' ? model.deck : model.collection;
      const currentInspected = inspectedRows.find(row => selectionKey(row, inspected.source) === inspected.key);
      inspected = currentInspected ? { ...inspected, row: currentInspected } : selected;
    }
    panel.dataset.mobileView = mobileView;
    const parts = [];
    if (onNavigate) {
      const head = ModalHead({ tabs: [
        { id: 'character', label: t('progression.tab.character') }, { id: 'armory', label: t('armoury.hub.armory') }, { id: 'deck', label: t('armoury.hub.deck'), selected: true },
      ], showMenuButton: false, onClose: requestClose, onTab: id => {
        if (id === 'deck') return;
        const result = session.confirm();
        if (!result.ok) { notice = result.refusal || model.done.refusal; draw(); return; }
        close(); onNavigate(id);
      } });
      for (const tab of head.querySelectorAll('[data-modal-tab]')) progressionTip(tab,
        tab.dataset.modalTab === 'deck' ? 'Edit your deck' : `Save deck and open ${tab.textContent}`);
      parts.push(head);
    }
    // The toolbar row holds only the phone's Draw order chip; it is left out
    // when there is nothing for it (the filters live on the collection's bar).
    const nav = navigation();
    parts.push(header(), ...(nav ? [el('div', { class: 'deck-editor-toolbar' }, [nav])] : []), el('div', { class: 'deck-editor-panes', dataset: { active: pane } }, [inspectPane(), collectionPane(), deckPane()]), footer());
    // Only what changed is replaced (owner, 2026-11-18): the lists and panes stay, so scroll position, focus and
    // the unchanged cards are not rebuilt by one add, remove or selection.
    // The focus ring is presentation the fresh nodes never carry, so it is lifted
    // for the comparison; otherwise the focused card would be rebuilt every time.
    const focusRing = panel.querySelector('.gp-focus');
    focusRing?.classList.remove('gp-focus');
    PatchChildren(panel, parts, { keyOf: patchKey, isContainer: (key) => PATCH_CONTAINERS.has(key.split(':')[0]), ignoreAttributes: PATCH_IGNORED, opaqueAttributes: PATCH_OPAQUE });
    focusRing?.classList.add('gp-focus');
    syncInert();
    restoreFocus();
  }

  // The first focus key in a pane that is not a text box. Focus never moves
  // INTO a text input by fallback (a phone would open its keyboard): a text box
  // keeps focus only when the focus key itself names it, and the search
  // handlers re-focus it while typing.
  function paneFocusable(name) {
    return [...panel.querySelectorAll(`[data-pane="${name}"] [data-focus-key]`)]
      .find(candidate => !['INPUT', 'TEXTAREA'].includes(candidate.tagName) && !candidate.closest?.('[inert], [data-page-locked]')) || null;
  }

  function restoreFocus() {
    if (!focusKey) return;
    let previous = panel.querySelector(`[data-focus-key="${cssEscape(focusKey)}"]`);
    if (!previous && pendingRemovalFocus?.pane === 'deck' && model.deck.length) {
      const idx = Math.max(0, Math.min(pendingRemovalFocus.index, model.deck.length - 1));
      const targetRow = model.deck[idx];
      if (targetRow) {
        const prefix = pendingRemovalFocus.prefix || 'row-remove:';
        previous = panel.querySelector(`[data-focus-key="${cssEscape(`${prefix}${targetRow.groupKey}`)}"]`)
          || panel.querySelector(`[data-focus-key="${cssEscape(`row:${targetRow.groupKey}`)}"]`);
        if (previous) focusKey = previous.dataset.focusKey;
      }
    }
    pendingRemovalFocus = null;
    let node = previous && previous.closest?.('.deck-editor-group')?.open !== false ? previous : paneFocusable(pane);
    if (node?.closest?.('[inert], [data-page-locked]')) node = panel.querySelector('[data-focus-key="inspect-back"]') || paneFocusable(pane);
    // A pressed ＋ or － whose copy ran out is disabled now: focus moves to its
    // sibling in the same row, never to the search box.
    if (isDisabled(node)) {
      const sibling = siblingOf(node.dataset.focusKey);
      node = sibling && !isDisabled(sibling) ? sibling : paneFocusable(pane);
    }
    if (!node) return;
    focusNode(node);
  }

  const isDisabled = (node) => !!node && (node.disabled === true || node.hasAttribute?.('disabled') === true);
  function siblingOf(key) {
    const other = key?.startsWith('tile-remove:') ? `tile-add:${key.slice('tile-remove:'.length)}`
      : key?.startsWith('tile-add:') ? `tile-remove:${key.slice('tile-add:'.length)}`
        : key === 'selected-add' || key === 'selected-remove' ? 'inspect-back' : null;
    return other ? panel.querySelector(`[data-focus-key="${cssEscape(other)}"]`) : null;
  }

  function focusNode(node) {
    if (typeof node.focus === 'function') node.focus({ preventScroll: false });
    focusKey = node.dataset.focusKey;
    try { focusElement(node); } catch { /* no focus cursor (a fixture) */ }
  }

  // ---- actions --------------------------------------------------------------
  function add(key) {
    const name = model.collection.find(row => row.key === key)?.name || '';
    const tile = model.collection.find(row => row.key === key || row.memberKeys?.includes(key));
    const result = session.add(tile?.addKey || key);
    notice = result.ok ? '' : result.refusal;
    success = result.ok ? t('deckEditor.added', { name }) : '';
    draw();
    return result;
  }

  function remove(instanceId) {
    const deckIndex = model.deck.findIndex((row) => row.instanceId === instanceId || row.instanceIds?.includes(instanceId));
    const name = (deckIndex >= 0 ? model.deck[deckIndex]?.name : '') || '';
    const isDeckFocus = pane === 'deck' || /^(row|row-remove|row-pick|row-up|row-down):/.test(focusKey || '');
    if (isDeckFocus && deckIndex >= 0) {
      const prefixMatch = (focusKey || '').match(/^(row(?:-remove|-pick|-up|-down)?:)/);
      pendingRemovalFocus = { pane: 'deck', index: deckIndex, prefix: prefixMatch ? prefixMatch[1] : 'row-remove:' };
    } else {
      pendingRemovalFocus = null;
    }
    if (held === instanceId) drop();
    const result = session.remove(instanceId);
    if (!result.ok) pendingRemovalFocus = null;
    notice = result.ok ? '' : result.refusal;
    success = result.ok ? t('deckEditor.removed', { name }) : '';
    draw();
    return result;
  }

  function togglePick(instanceId) {
    if (held === instanceId) { drop(); draw(); return; }
    held = instanceId;
    focusKey = `row-pick:${instanceId}`;
    // While a row is held, the arrows and ▲/▼ on the pad move it instead of
    // the focus cursor; A, X (the End Turn key) or Enter drops it.
    releaseGate?.();
    releaseGate = setInputGate((input) => (input.phase === 'down' ? heldInput(input) : input.phase === 'up' && isHeldKey(input)));
    draw();
  }

  function drop() {
    held = null;
    releaseGate?.();
    releaseGate = null;
  }

  function isHeldKey(input) {
    return (input.family === 'keyboard' && ['ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(input.key))
      || (input.family === 'controller' && [PAD.up, PAD.down, PAD.a, PAD.x, PAD.b].includes(input.button));
  }

  /** The held row's inputs. True when consumed (input.js stops there). */
  function heldInput(input) {
    if (!held || closeConfirmationOpen) return false;
    const keyboard = input.family === 'keyboard';
    const up = keyboard ? input.key === 'ArrowUp' : input.button === PAD.up;
    const down = keyboard ? input.key === 'ArrowDown' : input.button === PAD.down;
    if (up || down) {
      session.move(held, up ? -1 : 1);
      draw();
      return true;
    }
    // Cancel is Cancel even mid-move: Esc and B restore the whole edit (the
    // hold included). Only Enter, A and X (the End Turn key) drop the row.
    if (keyboard ? input.key === 'Escape' : input.button === PAD.b) { requestClose(); return true; }
    const dropNow = keyboard
      ? (input.key === 'Enter' || matchAction({ key: input.key }, 'endTurn'))
      : [PAD.a, PAD.x].includes(input.button);
    if (dropNow) { drop(); draw(); return true; }
    return false;
  }

  // Keyboard and controller navigate the same two source views as the tabs.
  function switchPane(step) {
    const at = DECK_PANES.indexOf(pane);
    pane = DECK_PANES[(at + step + DECK_PANES.length) % DECK_PANES.length];
    mobileView = pane;
    const first = [...panel.querySelectorAll(`[data-pane="${pane}"] .deck-editor-main`)]
      .find(node => node.closest?.('.deck-editor-group')?.open !== false)
      || paneFocusable(pane);
    focusKey = first ? first.dataset.focusKey : null;
    draw();
    return true;
  }

  function cycleFilters() {
    view = deckEditorView(nextFilterPreset(model, view));
    draw();
  }

  function focused() {
    return (focusKey && panel.querySelector(`[data-focus-key="${cssEscape(focusKey)}"]`)) || null;
  }

  function activateFocused() {
    const node = focused();
    if (node && typeof node.click === 'function') node.click();
  }

  function doDone() {
    const result = session.confirm();
    if (!result.ok) { notice = ''; draw(); return result; }
    close();
    onDone?.();
    return result;
  }

  function requestClose() {
    if (closeConfirmationOpen) return;
    if (!session.canUndo) { doCancel(); return; }
    closeConfirmationOpen = true;
    OpenConfirmationModal({ title: t('deckEditor.closeUnsaved.title'),
      message: t('deckEditor.closeUnsaved.message'),
      confirmLabel: t('deckEditor.closeUnsaved.discard'), cancelLabel: t('deckEditor.closeUnsaved.keepEditing'),
      tone: 'danger', onConfirm: () => { closeConfirmationOpen = false; doCancel(); },
      onCancel: () => { closeConfirmationOpen = false; },
    });
  }

  function doCancel() {
    if (session.closed) return;
    session.cancel();
    close();
    onCancel?.();
  }

  /**
   * dispatch(input) → true when the editor acted. One door for the keyboard
   * and the pad: the window keydown listener, input.js's gate (held row) and a
   * test all come through here.
   */
  function dispatch(input) {
    if (session.closed || closeConfirmationOpen) return false;
    if (held && heldInput(input)) return true;
    if (input.family === 'controller') {
      switch (input.button) {
        case PAD.a: activateFocused(); return true;
        case PAD.b: requestClose(); return true;
        case PAD.x: { const row = focusedRow(); if (row && model.ordered) togglePick(row); return !!row; }
        case PAD.y: cycleFilters(); return true;
        case PAD.lb: return switchPane(-1);
        case PAD.rb: return switchPane(1);
        case PAD.start: doDone(); return true;
        default: return false;
      }
    }
    const key = input.key || '';
    const probe = { key };
    if (key === 'Escape') { requestClose(); return true; }
    if (focused()?.tagName === 'INPUT') return false;
    // `[` / `]` are the tab ring's (input.js), which switches the pane once;
    // answering them here too switched it twice, i.e. not at all.
    if (matchAction(probe, 'menu')) { doDone(); return true; }
    if (matchAction(probe, 'deck')) { cycleFilters(); return true; }
    if (matchAction(probe, 'endTurn')) { const row = focusedRow(); if (row && model.ordered) togglePick(row); return !!row; }
    if (key === '+' || key === '=') {
      const tileKey = focused()?.dataset.key;
      if (tileKey) { add(tileKey); return true; }
      return false;
    }
    if (key === '-' || key === '_' || key === 'Delete' || key === 'Backspace') {
      const row = focusedRow();
      if (row) { remove(row); return true; }
      const node = focused();
      // The tile's main, its ＋ and its － are one control group: － on any of
      // them removes one copy, so the keyboard gets the same answer everywhere in the row.
      const onTile = /^tile(-add|-remove)?:/.test(node?.dataset.focusKey || '');
      const tile = onTile ? model.collection.find(candidate => candidate.key === node.dataset.key) : null;
      if (tile?.removable) { focusKey = node.dataset.focusKey; remove(tile.removeInstanceId); return true; }
      return false;
    }
    if (key === 'Enter' || key === ' ') {
      if (!focused()) return false;
      activateFocused();
      return true;
    }
    return false;
  }

  function focusedRow() {
    return focused()?.dataset.instanceId || null;
  }

  // ---- wiring ---------------------------------------------------------------
  const onKey = (ev) => {
    if (session.closed) return;
    // Enter and Space on a real focused button are the browser's own click.
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target && ['BUTTON', 'SUMMARY'].includes(ev.target.tagName)) return;
    if (dispatch({ family: 'keyboard', key: ev.key })) {
      ev.preventDefault?.();
      ev.stopPropagation?.();
    }
  };
  addEventListener('keydown', onKey);
  // LB/RB and `[` / `]` switch panes while the editor stands, through the
  // tab ring alone (Law 3: the
  // bumpers ride the open surface's set).
  setTabRing({ prev: () => switchPane(-1), next: () => switchPane(1) });

  // A REAL MODAL. Everything beside the veil is `inert` while it stands, so
  // neither Tab nor a pointer can reach the map's Save & quit (which would
  // persist a half-edited deck) or a second Deck door (which would snapshot
  // the mid-edit state). The shell's dismiss binding adds the Tab wrap and
  // Escape (topmost modal only), and returns focus to the opener on close.
  const madeInert = [];
  for (const sibling of [...(host.children || [])]) {
    if (sibling === root || sibling.hasAttribute?.('inert')) continue;
    sibling.setAttribute('inert', '');
    madeInert.push(sibling);
  }
  const releaseDismiss = BindModalDismiss({ veil: root, panel, close: requestClose });

  function close() {
    if (closeConfirmationOpen) { CloseConfirmationModal({ restoreFocus: false }); closeConfirmationOpen = false; }
    previewFitObserver?.disconnect();
    previewFitObserver = null;
    animationPreview?.dispose();
    animationPreview = null;
    drop();
    removeEventListener('keydown', onKey);
    if (phoneQuery) {
      if (phoneQuery.removeEventListener) phoneQuery.removeEventListener('change', onPhoneChange);
      else phoneQuery.removeListener?.(onPhoneChange);
    }
    setTabRing(null);
    for (const sibling of madeInert.splice(0)) sibling.removeAttribute('inert');
    releaseDismiss({ restoreFocus: true });
    root.remove();
    if (liveEditor && liveEditor.root === root) liveEditor = null;
  }

  // Resizing preserves the source view, including an open inspection's Back
  // destination. Both piles remain reachable on a phone.
  const phoneQuery = typeof matchMedia === 'function' ? matchViewMedia('(max-width: 1000px)') : null;
  const onPhoneChange = (ev) => {
    if (ev?.matches && mobileView !== 'inspect' && mobileView !== pane) {
      mobileView = pane;
      draw();
      return;
    }
    // Rebuild the preview when crossing the phone boundary: a desktop
    // animation becomes the card face on phones and resumes on return.
    draw();
  };
  if (phoneQuery) {
    if (phoneQuery.addEventListener) phoneQuery.addEventListener('change', onPhoneChange);
    else phoneQuery.addListener?.(onPhoneChange);
  }

  draw();
  const first = (focusKey && panel.querySelector(`[data-focus-key="${cssEscape(focusKey)}"]`)) || panel.querySelector('[data-pane="collection"] .deck-editor-main');
  if (first) focusNode(first);

  liveEditor = { root, dispatch, close: () => { if (!session.closed) session.cancel(); close(); }, session };
  return liveEditor;
}

function isInside(node, ancestor) {
  for (let at = node; at; at = at.parentNode) if (at === ancestor) return true;
  return false;
}

function cssEscape(value) {
  return String(value).replace(/["\\]/g, '\\$&');
}
