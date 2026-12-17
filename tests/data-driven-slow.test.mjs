// tests/data-driven-slow.test.mjs — runs the tests/registry.json suites whose lane is slow.
// It is listed in runner.lanes.slow, so ci.yml runs it with the other slow files.

import { SuiteLanes } from './checkers/suites.mjs';
import { RegisterSuiteLane } from './helpers/data-driven-lane.mjs';

RegisterSuiteLane(SuiteLanes.slow);
