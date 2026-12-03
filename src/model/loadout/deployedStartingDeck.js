// src/model/loadout/deployedStartingDeck.js — a starting deck deployed from Score Studio.
// A stock build deploys nothing, so the composed starting deck is used unchanged.

import { studioDeploy } from '../../content/generated/studioDeploy.js';

function targetKey(deployment, classPart) {
  const { kind, deployMode } = deployment.startingTarget;
  return [kind, classPart, deployMode].join(deployment.targetKey.separator);
}

/** The deployed card ids for a class, the class's own list before the every-class list. */
export function deployedStartingCardIds(classId, deployment = studioDeploy) {
  const classKey = targetKey(deployment, classId);
  const anyClassKey = targetKey(deployment, deployment.targetKey.classlessToken);
  const target = deployment.byTarget[classKey] || deployment.byTarget[anyClassKey];
  return target ? [...target.entries] : [];
}
