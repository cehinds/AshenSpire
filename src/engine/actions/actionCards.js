// src/engine/actions/actionCards.js — the cards module's pile ops: draw, discard, moves.

import { moveCards } from '../cardZones.js';
import { orderedReturn } from '../../model/deckRules.js';
import { EvalNum as evalNum } from './actionTargets.js';
import { CardEntersPlace, CardPlaces } from '../../model/cardPlaces.js';
import { DrawStopsAtHandMax, ReshuffleOnEmpty } from '../../model/profileHandRules.js';


// ---------------------------------------------------------------------------
// Card pile operations
// ---------------------------------------------------------------------------

/**
 * drawCards(ctx, n) — draw with reshuffle (stream 'shuffle') when the draw
 * pile empties; cards past the hand limit overflow to discard (SPEC §4.1(3)).
 */
function drawCards(ctx, n) {
  for (let i = 0; i < n; i++) {
    if (DrawStopsAtHandMax(ctx) && ctx.piles.hand.length >= ctx.handMax) return;
    if (ctx.piles.draw.length === 0) {
      if (!ReshuffleOnEmpty(ctx)) return;
      if (ctx.piles.discard.length === 0) return;
      // Play in deck order (SPEC §14.1) returns the discard in deck order and
      // rolls nothing; the `shuffleDiscardIntoDraw` effect still shuffles.
      if (ctx.orderedDraw) returnDiscardInOrder(ctx);
      else reshuffleDiscardIntoDraw(ctx);
    }
    const card = ctx.piles.draw.shift();
    if (!CardEntersPlace(ctx.registries, card.cardId, CardPlaces.hand)) {
      ctx.piles.exhaust.push(card);
      i--;
      continue;
    }
    if (ctx.piles.hand.length >= ctx.handMax) {
      ctx.piles.discard.push(card);
      ctx.emit('cardDiscarded', { cardInstanceId: card.instanceId, cardId: card.cardId, reason: 'handFull' });
    } else {
      ctx.piles.hand.push(card);
      ctx.emit('cardDrawn', { cardInstanceId: card.instanceId, cardId: card.cardId });
    }
  }
}

/**
 * discardFromHand(ctx, n) — the discard op's body, one home for both callers:
 * the 'discard' effect below and the ?shotHand pose (main.js), which needs to
 * reach a small hand through the same door a played-down hand goes through —
 * same splice, same pile, same event. Non-random takes from the right end,
 * exactly as the op always has.
 */
function discardFromHand(ctx, n, { random = false } = {}) {
  for (let i = 0; i < n && ctx.piles.hand.length > 0; i++) {
    const idx = random ? Math.floor(ctx.rng.float('misc') * ctx.piles.hand.length) : ctx.piles.hand.length - 1;
    const card = ctx.piles.hand.splice(idx, 1)[0];
    ctx.piles.discard.push(card);
    ctx.emit('cardDiscarded', { cardInstanceId: card.instanceId, cardId: card.cardId, reason: random ? 'random' : 'effect', explicit: true, sourceId: ctx.player?.id, ...(ctx.playerKey ? { sourcePlayerId: ctx.playerKey, playerId: ctx.playerKey } : {}) });
  }
}

function returnDiscardInOrder(ctx) {
  ctx.piles.draw.push(...orderedReturn(ctx.piles.discard, ctx.orderedDraw.order));
  ctx.piles.discard.length = 0;
  ctx.emit('deckShuffled', { size: ctx.piles.draw.length, ordered: true });
}

function reshuffleDiscardIntoDraw(ctx) {
  ctx.piles.draw.push(...ctx.piles.discard);
  ctx.piles.discard.length = 0;
  ctx.piles.draw = ctx.rng.shuffle('shuffle', ctx.piles.draw);
  ctx.emit('deckShuffled', { size: ctx.piles.draw.length });
}

function modifyOrMoveCards(ctx, action, eff) {
      const resolved=eff.changes?.hideTurns && typeof eff.changes.hideTurns==='object' ? {...action,effect:{...eff,changes:{...eff.changes,hideTurns:Math.min(10,Math.max(1,evalNum(ctx,action,eff.changes.hideTurns,1)))}}} : action;
      inOwnerSeat(ctx, action, (seated) => moveCards(seated, resolved, evalNum(seated, action, eff.amount, 1)));
      return;
}

// Runs a pile-touching handler in the seat that owns the action: a trigger a seat's card queued
// acts on that seat's piles even while another seat is the active one.
function inOwnerSeat(ctx, action, run) {
  return ctx.runForSeat ? ctx.runForSeat(action.owner || action.source, run) : run(ctx);
}

export const DrawCards = drawCards;
export const DiscardFromHand = discardFromHand;
export const ReturnDiscardInOrder = returnDiscardInOrder;
export const ReshuffleDiscardIntoDraw = reshuffleDiscardIntoDraw;
export const ModifyOrMoveCards = modifyOrMoveCards;
export const InOwnerSeat = inOwnerSeat;
