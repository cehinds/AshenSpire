// tests/checker-cases-slow.test.mjs — the checker cases whose lane is slow (sim fleets, fights).
// It is listed in runner.lanes.slow, so ci.yml runs it with the other slow files.

import { SuiteLanes } from './checkers/suites.mjs';
import { RegisterCheckerCaseLane } from './helpers/checker-case-lane.mjs';

RegisterCheckerCaseLane(SuiteLanes.slow);
