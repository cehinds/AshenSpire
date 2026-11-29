// tests/checkers/index.mjs — the checker names a `suites` entry in tests/registry.json may use.
// Each checker exports Check({ configs, criteria, root }) and returns [{ name, ok, detail }].

import { Check as balanceBands } from './balanceBands.mjs';
import { Check as cardLimitsRespected } from './cardLimitsRespected.mjs';
import { Check as cardsMatchJson } from './cardsMatchJson.mjs';
import { Check as contentFilesValid } from './contentFilesValid.mjs';
import { Check as fightsFinish } from './fightsFinish.mjs';
import { Check as generatedFilesCurrent } from './generatedFilesCurrent.mjs';
import { Check as mapsRespectRoutes } from './mapsRespectRoutes.mjs';
import { Check as rewardsRespectPools } from './rewardsRespectPools.mjs';
import { Check as startingDecksMatchJson } from './startingDecksMatchJson.mjs';
import { Check as toolsIndexed } from './toolsIndexed.mjs';

export const Checkers = Object.freeze({
  balanceBands,
  cardLimitsRespected,
  cardsMatchJson,
  contentFilesValid,
  fightsFinish,
  generatedFilesCurrent,
  mapsRespectRoutes,
  rewardsRespectPools,
  startingDecksMatchJson,
  toolsIndexed,
});
