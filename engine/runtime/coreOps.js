// The core op table: every op coreOps.json declares, by name (engine/runtime/SPEC.md section 8.1).
import { CoreEntityOps } from './coreEntityOps.js';
import { CoreFlowOps } from './coreFlowOps.js';
import { CoreListOps } from './coreListOps.js';
import { CoreValueOps } from './coreValueOps.js';

/**
 * Op name to implementation; each takes (state, params, api) and returns a new state.
 */
export const CoreOps = Object.freeze({
    ...CoreValueOps,
    ...CoreListOps,
    ...CoreEntityOps,
    ...CoreFlowOps,
});
