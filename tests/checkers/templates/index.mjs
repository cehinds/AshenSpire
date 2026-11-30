// tests/checkers/templates/index.mjs — the template names a suite's `template` or part may use.
// Each exports Run({ configs, criteria, root, probes }) and returns [{ name, ok, detail }].

import { Run as commandSucceeds } from './commandSucceeds.mjs';
import { Run as everyHas } from './everyHas.mjs';
import { Run as itemsObeyRule } from './itemsObeyRule.mjs';
import { Run as runEndsWithin } from './runEndsWithin.mjs';
import { Run as valuesMatch } from './valuesMatch.mjs';

export const Templates = Object.freeze({
    commandSucceeds,
    everyHas,
    itemsObeyRule,
    runEndsWithin,
    valuesMatch,
});
