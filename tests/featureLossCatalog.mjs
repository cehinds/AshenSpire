// A copy of the shipped feature catalog whose status `statusId` loses `loss` stacks at its
// owner's turn start; tests hand it to a context as `featureCatalog`, never mutating the shipped one.
import { featureCatalog } from '../src/content/generated/featureCatalog.js';

const TURN_START_EVENT = 'ownerTurnStart';
const LOSE_STACKS_METHOD = 'loseStacks';

export function CatalogWithTurnStartLoss(statusId, loss)
{
    const catalog = structuredClone(featureCatalog);
    const feature = Object.values(catalog.features).find(entry => entry.statusId === statusId);
    const steps = feature.rules
        .filter(rule => rule.on === TURN_START_EVENT)
        .flatMap(rule => rule.do);
    const step = steps.find(entry => entry.method === LOSE_STACKS_METHOD);
    step.amount = loss;
    return catalog;
}
