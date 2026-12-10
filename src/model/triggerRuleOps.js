// src/model/triggerRuleOps.js — the opcodes of the game's effect grammar a rule's do may run as
// a raw effect. Kept apart so the vocabulary and the rule forms can both read it.
import { triggerRuleShapeConfig } from '../content/generated/triggerRuleShapeConfig.js';
import { COMBAT_OPCODES } from './schemas.js';

const { refusedOps: { ops: REFUSED_OPS } } = triggerRuleShapeConfig;

export const RULE_EFFECT_OPS = Object.freeze(
    COMBAT_OPCODES.filter(op => !REFUSED_OPS.includes(op)),
);
