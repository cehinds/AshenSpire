// tests/checker-cases.test.mjs — each data-driven checker passes its good case and reports its
// planted-bad one. Cases, patches and the expected failing names live in checker-cases.json.

import { SuiteLanes } from './checkers/suites.mjs';
import { RegisterCheckerCaseLane } from './helpers/checker-case-lane.mjs';

RegisterCheckerCaseLane(SuiteLanes.core);
