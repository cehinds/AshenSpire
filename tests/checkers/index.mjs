// tests/checkers/index.mjs — the checker names a `suites` entry in tests/registry.json may use.
// Each checker exports Check({ configs, criteria, root }) and returns [{ name, ok, detail }].

import { Check as cardLimitsRespected } from './cardLimitsRespected.mjs';
import { Check as cardsMatchJson } from './cardsMatchJson.mjs';
import { Check as contentFilesValid } from './contentFilesValid.mjs';
import { Check as enemiesMatchJson } from './enemiesMatchJson.mjs';
import { Check as fightsFinish } from './fightsFinish.mjs';
import { Check as generatedFilesCurrent } from './generatedFilesCurrent.mjs';
import { Check as literalRatchet } from './literalRatchet.mjs';
import { Check as mapsRespectRoutes } from './mapsRespectRoutes.mjs';
import { Check as rewardsRespectPools } from './rewardsRespectPools.mjs';
import { Check as settingsDefaultsMatchJson } from './settingsDefaultsMatchJson.mjs';
import { Check as startingDecksMatchJson } from './startingDecksMatchJson.mjs';
import { Check as statusesMatchJson } from './statusesMatchJson.mjs';
import { Check as studioCostsMatchFight } from './studioCostsMatchFight.mjs';
import { Check as testsNameNoCards } from './testsNameNoCards.mjs';
import { Check as textKeysResolve } from './textKeysResolve.mjs';
import { Check as toolsIndexed } from './toolsIndexed.mjs';

export const Checkers = Object.freeze({
  cardLimitsRespected,
  cardsMatchJson,
  contentFilesValid,
  enemiesMatchJson,
  fightsFinish,
  generatedFilesCurrent,
  literalRatchet,
  mapsRespectRoutes,
  rewardsRespectPools,
  settingsDefaultsMatchJson,
  startingDecksMatchJson,
  statusesMatchJson,
  studioCostsMatchFight,
  testsNameNoCards,
  textKeysResolve,
  toolsIndexed,
});
