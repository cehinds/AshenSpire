// Gains and losses for a status that keeps a stack pool (parts.pool, such as Ward HP): the pool
// moves in points and the stacks follow it, rounded up to whole stacks. Headless.
import { featureCatalog } from '../content/generated/featureCatalog.js';
import {
  FixCoreStackPoolOn,
  FixCoreStackPoolPerStack,
  FixCoreStackPoolPoints,
} from '../model/fixCoreMechanics.js';
import { StackPoolPart } from '../model/features/stackPool.js';

const GAIN_SOURCE = 'status';
const DEFAULT_LOSS_SOURCE = 'removed';
const DEPLETED_REASON = 'depleted';
const NO_POINTS = 0;

function seatOf(ctx, entity)
{
  const seated = ctx?.playerIdForEntity && entity?.kind === 'player';
  return seated
    ? { targetPlayerId: ctx.playerIdForEntity(entity) }
    : {};
}

function emitPoolChange(ctx, target, pool, change)
{
  ctx.emit?.(pool.changedEvent, {
    targetId: target.id,
    value: change.value,
    delta: change.delta,
    stacks: change.stacks,
    source: change.source,
    ...seatOf(ctx, target),
  });
}

function lossSource(opts)
{
  return opts.reason || DEFAULT_LOSS_SOURCE;
}

function loseWholePool(ctx, target, statusId, request)
{
  const { opts, pool, pointsBefore, access } = request;
  const result = access.removeRaw(ctx, target, statusId, opts);
  delete target[pool.field];
  if (pointsBefore > NO_POINTS)
  {
    emitPoolChange(ctx, target, pool, {
      value: NO_POINTS,
      delta: -pointsBefore,
      stacks: NO_POINTS,
      source: lossSource(opts),
    });
  }
  return result;
}

function keepPartOfPool(ctx, target, statusId, request, pointsAfter)
{
  const { opts, pool, perStack, stacksBefore, access } = request;
  target[pool.field] = pointsAfter;
  const newStacks = Math.ceil(pointsAfter / perStack);
  const stackLoss = Math.max(NO_POINTS, stacksBefore - newStacks);
  let result;
  if (stackLoss > NO_POINTS)
  {
    result = access.removeRaw(ctx, target, statusId, { ...opts, amount: stackLoss });
  }
  if (target.statuses?.[statusId])
  {
    target.statuses[statusId].stacks = newStacks;
  }
  return result;
}

function losePoolAmount(ctx, target, statusId, request)
{
  const { opts, pool, perStack, pointsBefore, access } = request;
  const pointsAfter = perStack > NO_POINTS
    ? Math.max(NO_POINTS, pointsBefore - opts.amount * perStack)
    : NO_POINTS;
  let result;
  if (pointsAfter === NO_POINTS)
  {
    delete target[pool.field];
    result = access.removeRaw(ctx, target, statusId, { ...opts, amount: undefined });
  }
  else
  {
    result = keepPartOfPool(ctx, target, statusId, request, pointsAfter);
  }
  if (pointsAfter !== pointsBefore)
  {
    emitPoolChange(ctx, target, pool, {
      value: pointsAfter,
      delta: pointsAfter - pointsBefore,
      stacks: access.stacksOf(target, statusId),
      source: lossSource(opts),
    });
  }
  return result;
}

// True when `statusId` keeps a pool that this fight switches on.
export function StackPoolActive(ctx, statusId, catalog = featureCatalog)
{
  return FixCoreStackPoolOn(ctx, statusId, catalog);
}

// The pool points `target` holds for `statusId`, or 0 when it keeps no active pool.
export function StackPoolPointsOf(ctx, target, statusId, catalog = featureCatalog)
{
  return FixCoreStackPoolPoints(ctx, target, statusId, catalog);
}

// After stacks were applied: each added stack adds its points, and the stacks follow the pool.
// `gain` holds stacksBefore, stacksAfter and pointsBefore.
export function GainStackPool(ctx, target, statusId, gain, catalog = featureCatalog)
{
  if (!StackPoolActive(ctx, statusId, catalog))
  {
    return;
  }
  const pool = StackPoolPart(statusId, catalog);
  const perStack = FixCoreStackPoolPerStack(ctx, statusId, catalog);
  const added = Math.max(NO_POINTS, gain.stacksAfter - gain.stacksBefore);
  const instance = target?.statuses?.[statusId];
  if (!(perStack > NO_POINTS && added > NO_POINTS && instance))
  {
    return;
  }
  target[pool.field] = gain.pointsBefore + added * perStack;
  instance.stacks = Math.ceil(target[pool.field] / perStack);
  emitPoolChange(ctx, target, pool, {
    value: target[pool.field],
    delta: added * perStack,
    stacks: instance.stacks,
    source: GAIN_SOURCE,
  });
}

// Removes stacks of a pooled status by points: `opts.amount` stacks' worth, or all of it.
// `access` gives the status store's stacksOf and removeRaw.
export function LoseStackPool(ctx, target, statusId, opts, access, catalog = featureCatalog)
{
  const pool = StackPoolPart(statusId, catalog);
  const request = {
    opts,
    pool,
    access,
    stacksBefore: access.stacksOf(target, statusId),
    pointsBefore: StackPoolPointsOf(ctx, target, statusId, catalog),
    perStack: FixCoreStackPoolPerStack(ctx, statusId, catalog),
  };
  if (opts.reason === DEPLETED_REASON)
  {
    delete target[pool.field];
    return access.removeRaw(ctx, target, statusId, opts);
  }
  if (opts.amount === undefined)
  {
    return loseWholePool(ctx, target, statusId, request);
  }
  return losePoolAmount(ctx, target, statusId, request);
}
