// tests/data-driven.test.mjs — runs the tests/registry.json suites whose lane is discovered.
// One node:test test per checked item; an off suite or item shows as skipped with its reason.

import { SuiteLanes } from './checkers/suites.mjs';
import { RegisterSuiteLane } from './helpers/data-driven-lane.mjs';

RegisterSuiteLane(SuiteLanes.discovered);
