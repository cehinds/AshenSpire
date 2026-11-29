// tests/checkers/index.mjs — the checker names a `suites` entry in tests/registry.json may use.
// Each checker exports Check({ configs, criteria, root }) and returns [{ name, ok, detail }].

import { Check as balanceBands } from './balanceBands.mjs';
import { Check as cardLimitsRespected } from './cardLimitsRespected.mjs';
import { Check as contentFilesValid } from './contentFilesValid.mjs';
import { Check as fightsFinish } from './fightsFinish.mjs';

export const Checkers = Object.freeze({
  balanceBands,
  cardLimitsRespected,
  contentFilesValid,
  fightsFinish,
});
