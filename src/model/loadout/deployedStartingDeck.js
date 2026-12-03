// src/model/loadout/deployedStartingDeck.js — a starting deck deployed from Score Studio.
// A stock build deploys nothing, so the composed starting deck is used unchanged.

import { studioDeploy } from '../../content/generated/studioDeploy.js';

const warnedCardIds = new Set();

function targetKey(deployment, classPart)
{
  const { kind, deployMode } = deployment.startingTarget;
  return [kind, classPart, deployMode].join(deployment.targetKey.separator);
}

/** The deployed Studio card ids for a class, its own list before the every-class list. */
export function DeployedStartingCardIds(classId, deployment = studioDeploy)
{
  const byTarget = deployment.byTarget || {};
  const classKey = targetKey(deployment, classId);
  const anyClassKey = targetKey(deployment, deployment.targetKey.classlessToken);
  const target = byTarget[classKey] || byTarget[anyClassKey];
  return target
    ? [...target.entries]
    : [];
}

function gameCardIdFor(registries, studioId, deployment)
{
  if (registries.cards.has(studioId))
  {
    return studioId;
  }
  const prefix = deployment.coreCardPrefix;
  const bareId = studioId.startsWith(prefix)
    ? studioId.slice(prefix.length)
    : null;
  return bareId !== null && registries.cards.has(bareId)
    ? bareId
    : null;
}

function warnDropped(studioId)
{
  if (warnedCardIds.has(studioId))
  {
    return;
  }
  warnedCardIds.add(studioId);
  console.warn(`Studio deploy: card '${studioId}' is not in this game, so it was skipped.`);
}

/**
 * The deployed starting deck as card ids this game knows, [] when none applies.
 * Ids the game cannot resolve are dropped with one warning each, never thrown.
 */
export function ResolveDeployedStartingCardIds(registries, classId, deployment = studioDeploy)
{
  const resolved = [];
  for (const studioId of DeployedStartingCardIds(classId, deployment))
  {
    const gameId = gameCardIdFor(registries, studioId, deployment);
    if (gameId === null)
    {
      warnDropped(studioId);
      continue;
    }
    resolved.push(gameId);
  }
  return resolved;
}
