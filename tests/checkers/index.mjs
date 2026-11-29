// tests/checkers/index.mjs — the checker names a `suites` entry in tests/registry.json may use.
// Each checker exports Check({ configs, criteria, root }) and returns [{ name, ok, detail }].

import { Check as cardLimitsRespected } from './cardLimitsRespected.mjs';
import { Check as contentFilesValid } from './contentFilesValid.mjs';
import { Check as enemiesMatchJson } from './enemiesMatchJson.mjs';
import { Check as settingsDefaultsMatchJson } from './settingsDefaultsMatchJson.mjs';
import { Check as statusesMatchJson } from './statusesMatchJson.mjs';
import { Check as textKeysResolve } from './textKeysResolve.mjs';
import { Check as toolsIndexed } from './toolsIndexed.mjs';

export const Checkers = Object.freeze({
  cardLimitsRespected,
  contentFilesValid,
  enemiesMatchJson,
  settingsDefaultsMatchJson,
  statusesMatchJson,
  textKeysResolve,
  toolsIndexed,
});
